import UniformTypeIdentifiers
import WebKit

/// Serves the game from the app's own Game folder.
final class GameFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "tomtom"
    static let home = URL(string: "tomtom://game/")!
    private static let folder = Bundle.main.resourceURL!.appending(path: "Game").standardizedFileURL
    private static let types = ["wasm": "application/wasm", "glb": "model/gltf-binary", "js": "text/javascript", "woff2": "font/woff2"]

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        let url = task.request.url!
        let file = Self.folder.appending(path: url.path.isEmpty || url.path == "/" ? "index.html" : url.path).standardizedFileURL
        guard file.path.hasPrefix(Self.folder.path + "/"), let data = try? Data(contentsOf: file, options: .mappedIfSafe) else {
            task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!)
            task.didFinish()
            return
        }
        // Packed files are unpacked when the app is built, and keep the names that the game asks for.
        let name = file.pathExtension == "br" ? file.deletingPathExtension() : file
        let type = Self.types[name.pathExtension] ?? UTType(filenameExtension: name.pathExtension)?.preferredMIMEType
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: [
            "Content-Type": type ?? "application/octet-stream", "Content-Length": String(data.count), "Cache-Control": "no-store",
        ])!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {}
}
