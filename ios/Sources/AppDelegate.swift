import AVFoundation
import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        // Play sound even with the ringer switch on silent, and keep it in the background.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)

        let window = UIWindow(frame: UIScreen.main.bounds)
        window.backgroundColor = UIColor(named: "Background")
        window.rootViewController = WebViewController()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}
