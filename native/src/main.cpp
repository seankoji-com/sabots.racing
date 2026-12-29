// sabots.racing for Windows: one window holding the system's WebView2 runtime, which plays the same
// build as the website from the `content` folder beside the program. Nothing is fetched from the
// network. F11 or Alt+Enter switches full screen.
//
//   SabotsRacing.exe            play
//   SabotsRacing.exe --smoke    load the game, wait until it is drawing, then exit 0 (1 failed, 2 no WebView2)

#include <windows.h>
#include <shellapi.h>
#include <shlobj.h>
#include <WebView2.h>

#include <cstdio>
#include <string>

namespace {

// A .example name never resolves, so the runtime answers it from the folder without a DNS wait.
// It is the game's storage origin: changing it loses players' saved stars and times.
constexpr wchar_t kHost[] = L"tomtom.example";
constexpr wchar_t kOrigin[] = L"https://tomtom.example/";
constexpr wchar_t kSite[] = L"https://sabots.racing/";
constexpr wchar_t kTitle[] = L"sabots.racing";
constexpr UINT_PTR kSmokeTimer = 1;
constexpr ULONGLONG kSmokeLimitMs = 90000;

HWND window = nullptr;
ICoreWebView2Controller* controller = nullptr;
ICoreWebView2* webview = nullptr;
std::wstring folder;
bool smoke = false;
ULONGLONG started = 0;
int exitCode = 0;
bool done = false; // quitting: the first reason wins, and late callbacks do nothing
bool fullscreen = false;
WINDOWPLACEMENT restored = {sizeof(WINDOWPLACEMENT)};

void finish(int code) {
    if (done) return;
    done = true;
    exitCode = code;
    PostQuitMessage(code);
}

void fail(const wchar_t* message, HRESULT result, int code = 1) {
    if (done) return;
    wchar_t text[512];
    swprintf(text, 512, L"%ls (0x%08lX)", message, static_cast<unsigned long>(result));
    fwprintf(stderr, L"%ls\n", text);
    done = true; // before the box, which keeps dispatching messages
    exitCode = code;
    if (!smoke) MessageBoxW(window, text, kTitle, MB_OK | MB_ICONERROR);
    PostQuitMessage(code);
}

// A COM callback that answers only for IUnknown and its own interface.
template <class Interface, class... Args>
class Handler final : public Interface {
public:
    using Function = HRESULT (*)(Args...);
    Handler(REFIID id, Function function) : id_(id), function_(function) {}
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id, void** out) override {
        if (!IsEqualIID(id, IID_IUnknown) && !IsEqualIID(id, id_)) {
            *out = nullptr;
            return E_NOINTERFACE;
        }
        *out = static_cast<Interface*>(this);
        AddRef();
        return S_OK;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&references_); }
    ULONG STDMETHODCALLTYPE Release() override {
        const ULONG left = InterlockedDecrement(&references_);
        if (!left) delete this;
        return left;
    }
    HRESULT STDMETHODCALLTYPE Invoke(Args... args) override { return function_(args...); }

private:
    LONG references_ = 1;
    const IID id_;
    const Function function_;
};

// Controller-only players never click, so sound must not wait for one. This has to be an
// environment option: the runtime ignores the environment variable in some processes.
#ifdef TOMTOM_DEBUG_PORT
// A test build only: a script drives the game through this port. Never ship it.
constexpr wchar_t kBrowserArguments[] = L"--autoplay-policy=no-user-gesture-required --mute-audio --remote-debugging-port=9333";
#else
constexpr wchar_t kBrowserArguments[] = L"--autoplay-policy=no-user-gesture-required";
#endif
// The oldest runtime these options ask for: the one that matches the pinned SDK.
constexpr wchar_t kRuntimeVersion[] = L"158.0.4370.26";

HRESULT copyOut(const wchar_t* text, LPWSTR* out) {
    const size_t bytes = (wcslen(text) + 1) * sizeof(wchar_t);
    *out = static_cast<LPWSTR>(CoTaskMemAlloc(bytes));
    if (!*out) return E_OUTOFMEMORY;
    memcpy(*out, text, bytes);
    return S_OK;
}

// MinGW lacks the SDK's WRL helper, so this is the options interface by hand. It lives as long
// as the program, so it is not reference counted.
class Options final : public ICoreWebView2EnvironmentOptions {
public:
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id, void** out) override {
        if (!IsEqualIID(id, IID_IUnknown) && !IsEqualIID(id, IID_ICoreWebView2EnvironmentOptions)) {
            *out = nullptr;
            return E_NOINTERFACE;
        }
        *out = static_cast<ICoreWebView2EnvironmentOptions*>(this);
        return S_OK;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return 1; }
    ULONG STDMETHODCALLTYPE Release() override { return 1; }
    HRESULT STDMETHODCALLTYPE get_AdditionalBrowserArguments(LPWSTR* value) override { return copyOut(kBrowserArguments, value); }
    HRESULT STDMETHODCALLTYPE put_AdditionalBrowserArguments(LPCWSTR) override { return E_NOTIMPL; }
    HRESULT STDMETHODCALLTYPE get_Language(LPWSTR* value) override { return copyOut(L"", value); }
    HRESULT STDMETHODCALLTYPE put_Language(LPCWSTR) override { return E_NOTIMPL; }
    HRESULT STDMETHODCALLTYPE get_TargetCompatibleBrowserVersion(LPWSTR* value) override { return copyOut(kRuntimeVersion, value); }
    HRESULT STDMETHODCALLTYPE put_TargetCompatibleBrowserVersion(LPCWSTR) override { return E_NOTIMPL; }
    HRESULT STDMETHODCALLTYPE get_AllowSingleSignOnUsingOSPrimaryAccount(BOOL* allow) override {
        *allow = FALSE;
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE put_AllowSingleSignOnUsingOSPrimaryAccount(BOOL) override { return E_NOTIMPL; }
};
Options options;

// The loader takes its own reference, so ours is dropped once the call returns.
template <class T>
struct Owned {
    T* value;
    ~Owned() { value->Release(); }
};

bool ours(const wchar_t* uri) { return wcsncmp(uri, kOrigin, wcslen(kOrigin)) == 0; }

void openOutside(const wchar_t* uri) {
    if (wcsncmp(uri, L"https://", 8) == 0 || wcsncmp(uri, L"http://", 7) == 0)
        ShellExecuteW(window, L"open", uri, nullptr, nullptr, SW_SHOWNORMAL);
}

void toggleFullscreen() {
    const DWORD style = GetWindowLongW(window, GWL_STYLE);
    fullscreen = !fullscreen;
    if (fullscreen) {
        MONITORINFO monitor = {sizeof(monitor)};
        GetWindowPlacement(window, &restored);
        GetMonitorInfoW(MonitorFromWindow(window, MONITOR_DEFAULTTOPRIMARY), &monitor);
        SetWindowLongW(window, GWL_STYLE, style & ~WS_OVERLAPPEDWINDOW);
        const RECT& r = monitor.rcMonitor;
        SetWindowPos(window, HWND_TOP, r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_FRAMECHANGED);
    } else {
        SetWindowLongW(window, GWL_STYLE, style | WS_OVERLAPPEDWINDOW);
        SetWindowPlacement(window, &restored);
        SetWindowPos(window, nullptr, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_FRAMECHANGED);
    }
}

void fit() {
    if (!controller) return;
    RECT bounds;
    GetClientRect(window, &bounds);
    controller->put_Bounds(bounds);
}

void focusGame() {
    // The Gamepad API reports nothing to a page without focus.
    if (controller) controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
}

HRESULT onSmokeAnswer(HRESULT result, LPCWSTR json) {
    if (SUCCEEDED(result) && json && wcscmp(json, L"true") == 0) {
        wprintf(L"sabots.racing is drawing.\n");
        finish(0);
    }
    return S_OK;
}

void probe() {
    if (GetTickCount64() - started > kSmokeLimitMs) {
        fwprintf(stderr, L"The game did not start drawing in time.\n");
        finish(1);
        return;
    }
    if (!webview) return;
    auto* handler = new Handler<ICoreWebView2ExecuteScriptCompletedHandler, HRESULT, LPCWSTR>(
        IID_ICoreWebView2ExecuteScriptCompletedHandler, onSmokeAnswer);
    webview->ExecuteScript(L"!!window.__tomtom && window.__tomtom.frames() > 1", handler);
    handler->Release();
}

HRESULT onNavigationStarting(ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs* args) {
    LPWSTR uri = nullptr;
    if (SUCCEEDED(args->get_Uri(&uri)) && uri) {
        if (!ours(uri)) {
            args->put_Cancel(TRUE);
            openOutside(uri);
        }
        CoTaskMemFree(uri);
    }
    return S_OK;
}

// The page opens no window of its own here: that one would have none of these rules. Links open
// in the player's browser, and the game's own pages (credits) open on the website, as the iPad app does.
HRESULT onNewWindow(ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* args) {
    LPWSTR uri = nullptr;
    if (SUCCEEDED(args->get_Uri(&uri)) && uri) {
        args->put_Handled(TRUE);
        openOutside(ours(uri) ? (std::wstring(kSite) + (uri + wcslen(kOrigin))).c_str() : uri);
        CoTaskMemFree(uri);
    }
    return S_OK;
}

HRESULT onKey(ICoreWebView2Controller*, ICoreWebView2AcceleratorKeyPressedEventArgs* args) {
    COREWEBVIEW2_KEY_EVENT_KIND kind;
    UINT key = 0;
    COREWEBVIEW2_PHYSICAL_KEY_STATUS status = {};
    args->get_KeyEventKind(&kind);
    args->get_VirtualKey(&key);
    args->get_PhysicalKeyStatus(&status);
    const bool down = kind == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN || kind == COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN;
    if (down && !status.WasKeyDown && (key == VK_F11 || (key == VK_RETURN && status.IsMenuKeyDown))) {
        args->put_Handled(TRUE);
        toggleFullscreen();
    }
    return S_OK;
}

HRESULT onProcessFailed(ICoreWebView2* view, ICoreWebView2ProcessFailedEventArgs* args) {
    COREWEBVIEW2_PROCESS_FAILED_KIND kind;
    args->get_ProcessFailedKind(&kind);
    if (kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED)
        fail(L"The game's display process stopped. Please start sabots.racing again.", E_FAIL);
    else if (kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED)
        view->Reload();
    return S_OK;
}

// The interface is declared in WebView2.h but MinGW has no __uuidof for it.
const IID kWebView3 = {0xA0D6DF20, 0x3B92, 0x416D, {0xAA, 0x0C, 0x43, 0x7A, 0x9C, 0x72, 0x78, 0x57}};
const IID kSettings3 = {0xFDB5AB74, 0xAF33, 0x4854, {0x84, 0xF0, 0x0A, 0x63, 0x1D, 0xEB, 0x5E, 0xBA}};

void configure() {
    ICoreWebView2Settings* settings = nullptr;
    if (FAILED(webview->get_Settings(&settings))) return;
    settings->put_AreDefaultContextMenusEnabled(FALSE);
    settings->put_AreDevToolsEnabled(FALSE);
    settings->put_IsStatusBarEnabled(FALSE);
    settings->put_IsZoomControlEnabled(FALSE);
    ICoreWebView2Settings3* extra = nullptr;
    if (SUCCEEDED(settings->QueryInterface(kSettings3, reinterpret_cast<void**>(&extra)))) {
        extra->put_AreBrowserAcceleratorKeysEnabled(FALSE); // F5 or Ctrl+R must not restart a race
        extra->Release();
    }
    settings->Release();
}

HRESULT onController(HRESULT result, ICoreWebView2Controller* created) {
    if (done) {
        if (created) created->Close();
        return S_OK;
    }
    if (FAILED(result) || !created) {
        fail(L"sabots.racing could not open its game view.", result);
        return S_OK;
    }
    controller = created;
    controller->AddRef();
    if (FAILED(controller->get_CoreWebView2(&webview))) {
        fail(L"sabots.racing could not open its game view.", E_FAIL);
        return S_OK;
    }
    configure();

    ICoreWebView2_3* mapping = nullptr;
    result = webview->QueryInterface(kWebView3, reinterpret_cast<void**>(&mapping));
    if (SUCCEEDED(result)) {
        result = mapping->SetVirtualHostNameToFolderMapping(kHost, (folder + L"content").c_str(),
                                                            COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_DENY_CORS);
        mapping->Release();
    }
    if (FAILED(result)) {
        fail(L"sabots.racing needs a newer Microsoft Edge WebView2 Runtime.", result, 2);
        return S_OK;
    }

    EventRegistrationToken token;
    auto* navigation = new Handler<ICoreWebView2NavigationStartingEventHandler, ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs*>(
        IID_ICoreWebView2NavigationStartingEventHandler, onNavigationStarting);
    webview->add_NavigationStarting(navigation, &token);
    navigation->Release();
    auto* popup = new Handler<ICoreWebView2NewWindowRequestedEventHandler, ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs*>(
        IID_ICoreWebView2NewWindowRequestedEventHandler, onNewWindow);
    webview->add_NewWindowRequested(popup, &token);
    popup->Release();
    auto* failure = new Handler<ICoreWebView2ProcessFailedEventHandler, ICoreWebView2*, ICoreWebView2ProcessFailedEventArgs*>(
        IID_ICoreWebView2ProcessFailedEventHandler, onProcessFailed);
    webview->add_ProcessFailed(failure, &token);
    failure->Release();
    auto* keys = new Handler<ICoreWebView2AcceleratorKeyPressedEventHandler, ICoreWebView2Controller*, ICoreWebView2AcceleratorKeyPressedEventArgs*>(
        IID_ICoreWebView2AcceleratorKeyPressedEventHandler, onKey);
    controller->add_AcceleratorKeyPressed(keys, &token);
    keys->Release();

    fit();
    controller->put_IsVisible(TRUE);
    result = webview->Navigate((std::wstring(kOrigin) + L"index.html").c_str());
    if (FAILED(result)) fail(L"sabots.racing could not load the game.", result);
    focusGame();
    return S_OK;
}

// Exit code 2 means the runtime is not there; anything else is an ordinary failure.
int startFailure(HRESULT result) { return result == HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND) ? 2 : 1; }

HRESULT onEnvironment(HRESULT result, ICoreWebView2Environment* environment) {
    if (done) return S_OK;
    if (FAILED(result) || !environment) {
        fail(L"sabots.racing could not start the Microsoft Edge WebView2 Runtime.", result, startFailure(result));
        return S_OK;
    }
    Owned<Handler<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, HRESULT, ICoreWebView2Controller*>> handler{
        new Handler<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, HRESULT, ICoreWebView2Controller*>(
            IID_ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, onController)};
    result = environment->CreateCoreWebView2Controller(window, handler.value);
    if (FAILED(result)) fail(L"sabots.racing could not open its game view.", result);
    return S_OK;
}

// Saves live under the player's profile: an installed package folder is read only.
std::wstring userData() {
    PWSTR local = nullptr;
    std::wstring path;
    if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &local))) path = std::wstring(local) + L"\\TomTom";
    CoTaskMemFree(local);
    return path;
}

void start() {
    using Create = HRESULT(STDAPICALLTYPE*)(PCWSTR, PCWSTR, ICoreWebView2EnvironmentOptions*,
                                            ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler*);
    HMODULE loader = LoadLibraryW((folder + L"WebView2Loader.dll").c_str());
    auto create = loader ? reinterpret_cast<Create>(reinterpret_cast<void*>(
                               GetProcAddress(loader, "CreateCoreWebView2EnvironmentWithOptions")))
                         : nullptr;
    if (!create) {
        fail(L"WebView2Loader.dll is missing. Unzip the whole sabots.racing folder and try again.", E_FAIL);
        return;
    }
    Owned<Handler<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler, HRESULT, ICoreWebView2Environment*>> handler{
        new Handler<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler, HRESULT, ICoreWebView2Environment*>(
            IID_ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler, onEnvironment)};
    const std::wstring data = userData();
    const HRESULT result = create(nullptr, data.empty() ? nullptr : data.c_str(), &options, handler.value);
    if (FAILED(result))
        fail(L"sabots.racing needs the Microsoft Edge WebView2 Runtime: "
             L"https://developer.microsoft.com/microsoft-edge/webview2/", result, startFailure(result));
}

LRESULT CALLBACK procedure(HWND target, UINT message, WPARAM wparam, LPARAM lparam) {
    switch (message) {
    case WM_SIZE:
        // A hidden view tells the page, which pauses the race while the window is minimised.
        if (controller) controller->put_IsVisible(wparam != SIZE_MINIMIZED);
        fit();
        return 0;
    case WM_MOVE:
        if (controller) controller->NotifyParentWindowPositionChanged();
        return 0;
    case WM_ACTIVATE:
        if (LOWORD(wparam) != WA_INACTIVE) focusGame();
        return 0;
    case WM_SETFOCUS:
        focusGame();
        return 0;
    case WM_DPICHANGED: {
        const RECT* r = reinterpret_cast<const RECT*>(lparam);
        SetWindowPos(target, nullptr, r->left, r->top, r->right - r->left, r->bottom - r->top, SWP_NOZORDER | SWP_NOACTIVATE);
        return 0;
    }
    case WM_TIMER:
        if (wparam == kSmokeTimer) probe();
        return 0;
    case WM_DESTROY:
        window = nullptr;
        finish(smoke ? 1 : 0); // closed before the smoke check saw the game draw: a failure
        return 0;
    default:
        return DefWindowProcW(target, message, wparam, lparam);
    }
}

} // namespace

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR commandLine, int show) {
    smoke = wcsstr(commandLine, L"--smoke") != nullptr;
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    if (FAILED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED))) return 1;

    std::wstring path(32767, L'\0');
    path.resize(GetModuleFileNameW(nullptr, path.data(), static_cast<DWORD>(path.size())));
    folder = path.substr(0, path.find_last_of(L'\\') + 1);

    WNDCLASSEXW type = {sizeof(type)};
    type.lpfnWndProc = procedure;
    type.hInstance = instance;
    type.hCursor = LoadCursorW(nullptr, reinterpret_cast<LPCWSTR>(IDC_ARROW));
    type.hIcon = LoadIconW(instance, MAKEINTRESOURCEW(1));
    type.hbrBackground = CreateSolidBrush(RGB(8, 126, 175)); // the page's own background
    type.lpszClassName = L"SabotsRacing";
    RegisterClassExW(&type);

    // A 1280x720 picture at the display's scale, shrunk to fit a small screen.
    const UINT dpi = GetDpiForSystem();
    RECT size = {0, 0, MulDiv(1280, dpi, 96), MulDiv(720, dpi, 96)};
    AdjustWindowRectExForDpi(&size, WS_OVERLAPPEDWINDOW, FALSE, 0, dpi);
    RECT work;
    SystemParametersInfoW(SPI_GETWORKAREA, 0, &work, 0);
    const LONG width = size.right - size.left < work.right - work.left ? size.right - size.left : work.right - work.left;
    const LONG height = size.bottom - size.top < work.bottom - work.top ? size.bottom - size.top : work.bottom - work.top;
    window = CreateWindowExW(0, type.lpszClassName, kTitle, WS_OVERLAPPEDWINDOW,
                             work.left + (work.right - work.left - width) / 2, work.top + (work.bottom - work.top - height) / 2,
                             width, height, nullptr, nullptr, instance, nullptr);
    if (!window) return 1;
    ShowWindow(window, show);

    started = GetTickCount64();
    if (smoke) SetTimer(window, kSmokeTimer, 500, nullptr);
    start();

    MSG message;
    while (GetMessageW(&message, nullptr, 0, 0) > 0) {
        TranslateMessage(&message);
        DispatchMessageW(&message);
    }
    if (controller) controller->Close();
    if (webview) webview->Release();
    if (controller) controller->Release();
    CoUninitialize();
    return exitCode;
}
