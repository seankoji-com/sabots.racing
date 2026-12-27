import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        // Built with the iOS 27 SDK, iPadOS 27 can resize the window even with UIRequiresFullScreen
        // and landscape-only orientations. This asks for one big enough to race in. It is only a
        // preference, so the page must still work at other shapes (docs/ipad.md).
        windowScene.sizeRestrictions?.minimumSize = CGSize(width: 1050, height: 700)

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = GameViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

/// Makes a swipe from any edge need a second swipe, so steering near the bezel doesn't
/// leave the race. Capacitor hides the status bar (UIStatusBarHidden in Info.plist) and
/// the home indicator (SystemBars "hidden" in capacitor.config.json).
class GameViewController: CAPBridgeViewController {
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }
}
