# Releasing Riseup Cashflow

The extension in `extension/` is the product. `extension/manifest.json` is the only version. The Chrome package, the Safari build, and the git tag all use that version. A release tag looks like `v1.6` when the manifest says `"version": "1.6"`.

This repository is public. Do not commit tokens, certificates, `.p8` keys, provisioning profiles, or real RiseUp or bank data. Screenshots for the stores should come from a demo account or be redacted.

## What the pipeline does

On every pull request, GitHub Actions checks the manifest and scripts, builds `dist/riseup-cashflow-<version>-chrome.zip`, and compiles the Safari wrapper for macOS and the iOS Simulator. The store steps are not part of pull-request CI.

A push of a `v*` tag, or a manual run of the Release workflow, builds the same zip, attaches it to a GitHub Release, and then:

- uploads and submits it to the Chrome Web Store when the Chrome secrets exist
- archives the macOS and iOS apps and uploads them to App Store Connect when the Apple secrets exist

If a secret is missing, that store step prints a notice and exits successfully. The GitHub Release and the unsigned Safari build still run. A secret that is present but rejected by Google or Apple fails the job.

The first version of each store listing has to be created by hand. The APIs used here update an item that already exists. They do not open a new Chrome Web Store item or a new App Store Connect app.

## Build locally

Node.js 20 or newer:

```bash
node scripts/build.mjs
```

That writes:

- `dist/chrome/` and `dist/riseup-cashflow-<version>-chrome.zip` for Chrome. The zip has `manifest.json` at its root.
- `dist/safari/` for the Safari wrapper. The Xcode project copies this directory into the extension bundle on every build. It does not keep its own copy of the JavaScript.
- `safari/Version.xcconfig`, which sets the Apple marketing version and build number from the manifest.

The package allowlist is `PACKAGE_FILES` in `scripts/build.mjs`. These stay out of the zip:

- `graph.py`, `graph.js`, and `test.html` (local experiments at the repo root)
- `extension/chartjs-adapter-date-fns.bundle.min.js` (vendored, but the forecast page does not load it; the chart uses category labels)

Chart.js 4.4.1 is bundled. Its MIT notice is `extension/THIRD_PARTY_NOTICES.txt`.

To try Chrome, open `chrome://extensions`, turn on Developer mode, and load the `extension/` folder. Loading `dist/chrome/` is the store package.

To try Safari, run the build, then open `safari/RiseupCashflow.xcodeproj` on a Mac with Xcode. Run the RiseupCashflow-macOS scheme, then enable the extension in Safari Settings. The iOS scheme is RiseupCashflow-iOS. The background worker needs Safari 16.4 or later (macOS 13.3, iOS 16.4).

Check the project without packaging:

```bash
node --test scripts/pipeline.test.mjs
```

## Cut a release

1. Change only `version` in `extension/manifest.json`. Use one to four numeric components, each from 0 to 99, with no leading zeros. `1.6`, `1.6.1`, and `1.7` are valid. The Apple build number is derived from those components, and it increases when the manifest version increases.
2. Merge the change to `master`.
3. Tag the merge commit and push the tag:

```bash
git checkout master
git pull
git tag v1.6
git push origin v1.6
```

The tag must be exactly `v` plus the manifest version. `v1.6.0` does not match a manifest version of `1.6`.

You can also run the Release workflow by hand from the Actions tab. Leave "Upload to the stores" checked to publish when the secrets exist. Uncheck it to refresh the GitHub Release without calling the stores. A manual run creates or updates the GitHub Release `v<version>` on the current commit. If that tag already points at a different commit, the workflow stops and asks for a version bump. It does not move an existing tag.

The GitHub Release contains the zip and a SHA-256 file. Store review is separate: the Chrome submission waits for Google, and the Apple upload appears in TestFlight after processing. Neither workflow submits the App Store review for you.

## One-time Chrome Web Store setup

Google's guide is [Use the Chrome Web Store API](https://developer.chrome.com/docs/webstore/using-api). The workflow uses API v2. The steps below match that guide.

1. Turn on 2-step verification on the Google account that will own the item.
2. Register as a Chrome Web Store developer. There is a one-time registration fee. Use the same account for the store and for the OAuth consent below.
3. In Google Cloud Console, create a project and enable the Chrome Web Store API.
4. Configure the OAuth consent screen as External. The scope used later is `https://www.googleapis.com/auth/chromewebstore`. Add your account as a test user while you are experimenting. Before you rely on CI, publish the consent screen to Production. A refresh token from a consent screen that stays in Testing stops working after about 7 days.
5. Create an OAuth client ID of type Web application. Add this authorized redirect URI: `https://developers.google.com/oauthplayground`.
6. Open the [OAuth 2.0 Playground](https://developers.google.com/oauthplayground). In the settings gear, choose "Use your own OAuth credentials" and enter the client id and secret. In the scope field enter `https://www.googleapis.com/auth/chromewebstore`. Authorize with the Google account that owns the store item, then exchange the authorization code for tokens. Copy the refresh token. Treat it like a password.
7. Build the zip with `node scripts/build.mjs`. In the [Developer Dashboard](https://chrome.google.com/webstore/devconsole), create a new item and upload the zip yourself. Fill in the store listing and the privacy tab, then publish that first version once from the dashboard. The API cannot create the item, and it cannot publish until the listing and privacy forms are complete and a version has been published with the current visibility at least once.
8. Copy the extension id from the package page or from `chrome://extensions`. It is 32 characters, using only the letters `a` through `p`. Copy the publisher id from the account settings in the dashboard.

Add these repository secrets (Settings → Secrets and variables → Actions). The names have to match.

| Secret | Value |
| --- | --- |
| `CWS_EXTENSION_ID` | The 32-character extension id |
| `CWS_PUBLISHER_ID` | The publisher id from the dashboard |
| `CWS_CLIENT_ID` | The OAuth client id |
| `CWS_CLIENT_SECRET` | The OAuth client secret |
| `CWS_REFRESH_TOKEN` | The refresh token from the playground |

The upload calls `POST https://chromewebstore.googleapis.com/upload/v2/publishers/<publisher>/items/<extension>:upload` with the zip, polls `fetchStatus` until `uploadState` is `SUCCEEDED`, then calls `:publish` with `publishType` `DEFAULT_PUBLISH`. That submits the new version for review. It is published to the current audience after Google approves it.

## One-time Apple setup

Safari extensions ship inside a Mac or iOS app. This repo commits that wrapper at `safari/RiseupCashflow.xcodeproj`. A build copies `dist/safari/` into the extension bundle, so the JavaScript cannot drift from the Chrome package. `xcrun safari-web-extension-converter` was not run here because the authoring environment has no macOS toolchain. The project is the usual converter layout: a containing app, a `com.apple.Safari.web-extension` appex, and `SafariWebExtensionHandler`. The macOS CI job is what compiles it.

Enroll in the Apple Developer Program. Then create two App Store Connect records:

| Platform | Bundle id | Xcode target |
| --- | --- | --- |
| macOS | `com.ilouzl.riseup-cashflow` | RiseupCashflow-macOS |
| macOS extension | `com.ilouzl.riseup-cashflow.extension` | RiseupCashflowExtension-macOS |
| iOS | `com.ilouzl.riseup-cashflow.ios` | RiseupCashflow-iOS |
| iOS extension | `com.ilouzl.riseup-cashflow.ios.extension` | RiseupCashflowExtension-iOS |

The extension ids are separate App IDs with the Safari extension capability. With the API key below, Xcode can register them during the first archive (`-allowProvisioningUpdates`). If it cannot, create the four identifiers in Certificates, Identifiers & Profiles and point the two apps at the two app bundle ids.

Create an App Store Connect API key under Users and Access → Integrations. A Team key with the App Manager role can upload builds. Download the `.p8` once. You need the Key ID, the Issuer ID, and the file contents.

Create an Apple Distribution certificate and export it as a `.p12` with a password. For the Mac App Store package, also create a Mac Installer Distribution certificate and export that as a second `.p12`. iOS TestFlight needs only the Apple Distribution certificate. The Mac upload is skipped, with a notice, until the installer certificate secret exists.

Encode a `.p12` without putting it in the shell history of a shared machine if you can avoid it:

```bash
base64 -i distribution.p12 | pbcopy
```

Add these repository secrets:

| Secret | Value |
| --- | --- |
| `APPLE_TEAM_ID` | The 10-character Team ID |
| `ASC_API_KEY_ID` | The App Store Connect API key id |
| `ASC_API_ISSUER_ID` | The issuer id |
| `ASC_API_KEY_P8` | The full `.p8` file, including the BEGIN and END lines. A base64 encoding of that file also works. |
| `APPLE_CERTIFICATE_P12_BASE64` | Base64 of the Apple Distribution `.p12` |
| `APPLE_CERTIFICATE_PASSWORD` | Password for that `.p12` |
| `APPLE_MAC_INSTALLER_CERTIFICATE_P12_BASE64` | Base64 of the Mac Installer Distribution `.p12`. Required for the macOS upload only. |
| `APPLE_MAC_INSTALLER_CERTIFICATE_PASSWORD` | Password for the installer `.p12`. If you omit it, the distribution password is used. |

The upload imports the certificates into a temporary keychain, archives with automatic signing, exports an `.ipa` and a `.pkg`, and uploads them with `xcrun altool` (or `iTMSTransporter` if `altool` is gone). The keychain and the `.p8` are deleted at the end of the job. Nothing is printed except the certificate names `security find-identity` already shows.

After processing, the builds show up in TestFlight. Submitting them for App Store review is a separate button in App Store Connect.

The signing and upload commands have not been executed in the environment that wrote them. The macOS runner is the first place they run, and only after these secrets exist. Until then the workflow compiles both apps with an ad-hoc signature and skips the upload.

## Store review

The extension reads financial data. Reviewers will ask about that. It is an unofficial companion: the listing, the privacy policy, and the review notes should not say it is a RiseUp product.

Use this privacy policy URL after this file is on `master`:

`https://github.com/ilouzl/riseup-balance-predict/blob/master/docs/privacy-policy.md`

You can replace it later with any stable public page that says the same things. Both stores ask for a privacy policy when an item handles financial data.

Suggested Chrome listing text:

- Single purpose: show a predicted balance chart for the user's own RiseUp accounts.
- `storage`: keep the RiseUp personal access token in extension storage on this device.
- `tabs`: find a forecast tab that is already open and focus it, instead of opening another one. The extension does not read other tabs.
- Host permission for `*://*.riseup.co.il/*` and `*://input.riseup.co.il/*`: show the forecast button on the RiseUp site, and call RiseUp's API with the token the user pasted to read balances and scheduled charges for the chart.
- Remote code: none. Chart.js is packaged in the zip. The extension does not load scripts from the network.

Chrome's data disclosure treats data sent to a third party as collected. The token and the financial response are sent to RiseUp, at the user's request, and are not sent to the extension author. Declare authentication information and financial information on that basis. They are not sold, not used to determine creditworthiness, and not transferred except to RiseUp to draw the chart. There is no advertising and no analytics.

The `tabs` permission is broader than the code needs for `tabs.create` alone. It is there so `tabs.query` can see the extension page's URL and reuse that tab. Say that in the permission justification.

Apple:

- The Mac and iOS apps are the required containers for a Safari web extension. Their screens explain how to turn the extension on. The feature is the extension. Reviewers sometimes reject a container that looks empty, so the review notes should say that and point at the extension.
- A reviewer cannot see the chart without a RiseUp account and a personal access token. A demo account that is not tied to a real bank is the safe way to show it. Do not put that token in the repository, the logs, or the review notes if the notes are public. App Review notes are visible to Apple, not to the public, but they are still a poor place for a long-lived credential.
- Minimum system: macOS 13.3 and iOS 16.4. Older Safari cannot load this Manifest V3 service worker. The Safari package sets `strict_min_version` to 16.4. The Chrome package does not include that key.
- The Mac extension is sandboxed and has the network client entitlement so the forecast page can call `input.riseup.co.il`. The container app is sandboxed and does not get the token.
- The category is Utilities. The app does not move money.
- `ITSAppUsesNonExemptEncryption` is false. The app uses ordinary HTTPS.
- iOS has no `windows` API. The extension still opens the forecast tab. Focusing a separate window is skipped there.
- App Privacy: the developer does not collect data. The privacy manifest in the app says the same thing. Access to balances happens on device and in the user's request to RiseUp.

The cross-browser shim is `extension/ext-api.js`. Chrome and Safari both expose `chrome.*`. Safari also exposes `browser.*`, sometimes only as a promise. The owned scripts call `ext.invoke` so either form works, and each API is called once.

## If the Safari project has to be regenerated

On a Mac, from a directory that already contains `dist/safari` from `node scripts/build.mjs`:

```bash
xcrun safari-web-extension-converter dist/safari \
  --project-location /tmp/riseup-safari \
  --app-name "Riseup Cashflow" \
  --bundle-identifier com.ilouzl.riseup-cashflow \
  --swift \
  --no-open \
  --no-prompt \
  --force
```

The converter copies the web files into the new project. The committed project does not. Keep the "Copy web extension resources" build phase, which runs `safari/scripts/copy-web-resources.sh`, or the Xcode project will ship a stale copy.
