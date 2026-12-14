# Riseup Project Notes

## See Also
- `@TODO.md` — Feature backlog

## Chrome Extension
Located in `extension/` directory. The extension injects cashflow prediction graphs into the Riseup dashboard.

### Riseup SPA Architecture
- Riseup is a client-side SPA that renders into `#app`
- Initial HTML is empty: `<div id="app"></div>`
- Content loads asynchronously after ~2-10 seconds
- Main structure: `#app > .responsive-page > .page-and-header`
- Feed containers use classes like: `expandable-type-transactions`, `transactions-list`

### Extension Files
- `extension/content.js` — Main injection logic
- `extension/manifest.json` — Extension manifest (v3)
- `extension/forecast.html` — Forecast page and the token onboarding (also the options page)
- `docs/riseup-token.md` — How to create the RiseUp personal access token and where the extension stores it

### Building/Testing
1. Load unpacked extension from `chrome://extensions`
2. Enable "Developer mode"
3. Click "Load unpacked" and select the `extension` folder