import Foundation
import SafariServices

final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        // The forecast does not use native messaging. Finish the request so a
        // stray message cannot leave the extension process waiting.
        context.completeRequest(returningItems: [], completionHandler: nil)
    }
}
