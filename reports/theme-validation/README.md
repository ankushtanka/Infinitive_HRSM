# Organisation theme validation — 21 December 2026

Implemented locally. No live deployment, credentials, organisation settings, or operational data were changed during validation.

| Check | Result |
| --- | --- |
| TypeScript check | Passed |
| ESLint | Passed; existing React hook dependency warnings remain |
| Final production build | Passed, all 95 static pages generated |
| Offline theme/API tests | 8 passed |
| Colour contrast sweep | 4,096 custom colours checked for primary/hover/pressed text, links, and navigation |
| Chrome production-build smoke checks | 18 passed; no browser runtime or console errors |
| Desktop/mobile review | Inspected at 1440 × 1000 and 390 × 844 |
| Existing page diff review | 96 workspace files verified to contain only colour utility substitutions; feature integration files reviewed separately |
| Whitespace/diff checks | Passed |

Browser checks cover the Settings entry, defaults, organisation name, private preview, cancel, save/reload, invalid HEX, pale colours, responsive layout, reset, failed saves, cross-tab refresh, body portal styles, employee/manager/super-admin workspaces, HR restrictions, account/organisation changes, service failure/retry, logout redirect and auth clearing, logout-modal colours, the saved sign-in button colour, and account recovery screens. See [machine-readable results](browser-results.json).

Screenshots use fictional company and employee data:

- [Saved blue workspace](saved-blue-workspace.png)
- [Private violet preview](desktop-preview.png)
- [Mobile appearance controls](mobile-preview.png)

The build emitted filesystem cache snapshot warnings in this OneDrive workspace but completed successfully. Existing hook warnings are unrelated to the theme implementation.

The browser uses fixture API responses; API tests use a mocked database. A real staging save/reload test with two organisations remains the appropriate release check. Live database behaviour and every business workflow have not been exercised by these tests. Public login branding, email/document branding, favicon changes, dark mode, and secondary accent colours are outside this release.

Implementation and rollback details: [organisation theme guide](../../docs/ORGANIZATION_THEMES.md).
