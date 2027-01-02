import UIKit
import WebKit

/// Full-screen shell around the hosted web app. The interface is loaded from the
/// website, so design and feature updates arrive without reinstalling the app.
final class WebViewController: UIViewController {
    private static let home = URL(string: "https://gyuv.github.io/Popcorn-Time/")!

    private var webView: WKWebView!
    private let offlineView = UIStackView()
    private var downloads: [ObjectIdentifier: URL] = [:]

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "Background")

        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.allowsPictureInPictureMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.preferences.isElementFullscreenEnabled = true
        // Report "installed app" so the site hides its Add to Home Screen prompts.
        config.userContentController.addUserScript(
            WKUserScript(
                source: "Object.defineProperty(navigator,'standalone',{get:()=>true});",
                injectionTime: .atDocumentStart,
                forMainFrameOnly: true
            )
        )

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.allowsBackForwardNavigationGestures = false
        // The page handles the notch and home indicator with safe-area insets.
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        view.addSubview(webView)

        buildOfflineView()
        loadHome()
    }

    @objc private func loadHome() {
        offlineView.isHidden = true
        webView.isHidden = false
        webView.load(URLRequest(url: Self.home))
    }

    private func showOffline() {
        webView.isHidden = true
        offlineView.isHidden = false
    }

    private func buildOfflineView() {
        let title = UILabel()
        title.text = "Can't reach Popcorn-Time"
        title.font = .systemFont(ofSize: 22, weight: .bold)
        title.textColor = .white

        let detail = UILabel()
        detail.text = "Check your internet connection, then try again."
        detail.font = .systemFont(ofSize: 15)
        detail.textColor = .lightGray
        detail.numberOfLines = 0
        detail.textAlignment = .center

        var style = UIButton.Configuration.filled()
        style.title = "Try again"
        style.cornerStyle = .capsule
        style.baseBackgroundColor = UIColor(red: 1, green: 0.75, blue: 0.28, alpha: 1)
        style.baseForegroundColor = .black
        let retry = UIButton(configuration: style)
        retry.addTarget(self, action: #selector(loadHome), for: .touchUpInside)

        offlineView.axis = .vertical
        offlineView.alignment = .center
        offlineView.spacing = 14
        [title, detail, retry].forEach(offlineView.addArrangedSubview)
        offlineView.isHidden = true
        offlineView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(offlineView)
        NSLayoutConstraint.activate([
            offlineView.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            offlineView.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 32),
            offlineView.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -32),
        ])
    }
}

// MARK: - Navigation

extension WebViewController: WKNavigationDelegate {
    func webView(
        _ webView: WKWebView,
        decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        if action.shouldPerformDownload {
            decisionHandler(.download)
            return
        }
        // Players run inside frames and load freely. The app's own page may only
        // move within the site, so an ad in a player can't take over the app.
        if let target = action.targetFrame, target.isMainFrame, let url = action.request.url {
            let isApp = url.scheme == "https" && url.host == Self.home.host
            guard isApp || url.scheme == "about" || url.scheme == "blob" else {
                if action.navigationType == .linkActivated, action.sourceFrame.isMainFrame {
                    openExternally(url)
                }
                decisionHandler(.cancel)
                return
            }
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(
        _ webView: WKWebView,
        didFailProvisionalNavigation navigation: WKNavigation!,
        withError error: Error
    ) {
        if (error as NSError).code != NSURLErrorCancelled { showOffline() }
    }

    /// iOS can end the page's process under memory pressure, leaving a blank screen.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        loadHome()
    }

    private func openExternally(_ url: URL) {
        guard ["http", "https", "mailto"].contains(url.scheme ?? "") else { return }
        UIApplication.shared.open(url)
    }
}

// MARK: - Pop-ups and dialogs

extension WebViewController: WKUIDelegate {
    /// Links the app opens go to Safari. Pop-ups from embedded players are dropped.
    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for action: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if action.sourceFrame.isMainFrame, let url = action.request.url {
            openExternally(url)
        }
        return nil
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        guard frame.isMainFrame, presentedViewController == nil else { return completionHandler() }
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        guard frame.isMainFrame, presentedViewController == nil else { return completionHandler(false) }
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }
}

// MARK: - File saving (Settings → Backup)

extension WebViewController: WKDownloadDelegate {
    func download(
        _ download: WKDownload,
        decideDestinationUsing response: URLResponse,
        suggestedFilename: String,
        completionHandler: @escaping (URL?) -> Void
    ) {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appendingPathComponent(suggestedFilename)
        downloads[ObjectIdentifier(download)] = file
        completionHandler(file)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        let share = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        // iPad shows the share sheet as a popover and needs an anchor.
        share.popoverPresentationController?.sourceView = view
        share.popoverPresentationController?.sourceRect = CGRect(
            x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        present(share, animated: true)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeValue(forKey: ObjectIdentifier(download))
    }
}
