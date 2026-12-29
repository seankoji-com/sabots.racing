// sabots.racing for the Mac: the website's own build, carried inside the app and shown in a web view, so it plays offline.
import SwiftUI
import WebKit

private let site = URL(string: "https://sabots.racing/")!

@main
struct SabotsRacingApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate

    var body: some Scene {
        Window("sabots.racing", id: "game") {
            GameView()
                .frame(minWidth: 800, minHeight: 500)
        }
        .defaultSize(width: 1280, height: 800)
        .commands {
            CommandGroup(replacing: .help) {
                Link("sabots.racing Support", destination: site.appending(path: "support.html"))
                Link("Privacy Policy", destination: site.appending(path: "privacy.html"))
                Link("Credits", destination: site.appending(path: "credits.html"))
            }
        }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

/// The game has a use for keys that a web view would otherwise answer with an alert sound.
final class GameWebView: WKWebView {
    override func noResponder(for eventSelector: Selector) {
        if eventSelector != #selector(keyDown(with:)) { super.noResponder(for: eventSelector) }
    }

    /// Escape pauses the race. It doesn't leave full screen as well.
    override func cancelOperation(_ sender: Any?) {}
}

struct GameView: NSViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeNSView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.setURLSchemeHandler(GameFiles(), forURLScheme: GameFiles.scheme)
        configuration.mediaTypesRequiringUserActionForPlayback = []
        let view = GameWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        view.underPageBackgroundColor = NSColor(red: 8 / 255, green: 126 / 255, blue: 175 / 255, alpha: 1)
        view.load(URLRequest(url: GameFiles.home))
        DispatchQueue.main.async { view.window?.makeFirstResponder(view) }
        return view
    }

    func updateNSView(_ view: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        /// The game stays in the window. Links open in the browser, with the app's own pages read from the website.
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
            guard let url = action.request.url else { return .cancel }
            if url.scheme == GameFiles.scheme, action.targetFrame != nil, ["", "/", "/index.html"].contains(url.path) { return .allow }
            if action.navigationType == .linkActivated { open(url) }
            return .cancel
        }

        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                     for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = action.request.url { open(url) }
            return nil
        }

        /// macOS can stop the page's process to save memory. Best times and progress are already saved.
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.load(URLRequest(url: GameFiles.home)) }

        private func open(_ url: URL) {
            let address = url.scheme == GameFiles.scheme ? site.appending(path: url.path) : url
            if address.scheme == "https" { NSWorkspace.shared.open(address) }
        }
    }
}
