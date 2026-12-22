# Organisation appearance and branding

Open **Settings → Appearance & Branding** in the admin or super-admin workspace.

- Five presets: Warm Orange (the existing default), Ocean Blue, Emerald, Violet, Slate.
- Custom brand colour using a colour picker or six-digit HEX field.
- Private sample preview, cancel, and reset. Reset only takes effect organisation-wide after saving.
- Saved colours apply to admin, manager, employee, and super-admin workspace navigation, shared actions, dashboard charts, and body-mounted dialogs.
- Existing organisation names and uploaded logos appear in workspace sidebars. Manage uploads through the existing Organisation Settings screen.
- Administrators and super administrators can save their own organisation's theme. HR can preview; other signed-in roles can read the saved branding.

## Storage and compatibility

`GET /api/v1/settings/branding` returns minimal branding information for the organisation from the authenticated session. It does not create records or expose company contact details. Responses are private and uncached.

`PATCH /api/v1/settings/branding` accepts only:

```json
{ "version": 1, "preset": "custom", "primaryColor": "#2563EB" }
```

The endpoint validates values and roles, ignores organisation IDs in query strings, rejects extra body fields, and records an audit event. It updates only the top-level `branding`, `brandingUpdatedAt`, and `brandingUpdatedBy` fields of `organization_settings`. Existing company details and operational settings are preserved. No migration is required. Missing or invalid branding falls back to the original orange palette. Concurrent saves use the existing application's last-save-wins convention.

`src/lib/organizationTheme.ts` owns the schema, presets, palette generation, and text contrast. The Tailwind orange/HRMS colour keys now read runtime CSS variables with the original colours as fallback. Existing fixed orange utility values in workspace components were mechanically converted to these keys. Status colours such as emerald, amber, and rose stay independent.

The provider applies saved variables at the document root, including body portals. Cached colours are scoped to the signed-in account and organisation. Public routes and account changes remove the prior theme. A new session briefly waits for branding; if it is unavailable, workspace access continues with the default. Reads have a ten-second timeout. Other tabs refresh on changes/focus; visible workspaces refresh within a minute. A draft preview is never stored as the organisation's theme.

## Validation

- `npm run test:theme`: offline schema, colour contrast, API permissions, organisation isolation, read-only defaults, preservation of company data, and failure tests. Includes 4,096 custom colours.
- `npm run lint` and `npx tsc --noEmit --incremental false`.
- `npm run build`.
- `npm run test:theme:browser` after building: real Chrome against a local production server, with API requests intercepted and fixture responses. Node 22+ and Chrome are required; set `CHROME_PATH` if Chrome is installed elsewhere. Ports 3117 and 9227 must be free. The script uses a temporary browser profile and overrides database configuration to an unreachable local address. No live account is required. Checks include logging out into the branded sign-in screen. Screenshots and results are written under `reports/theme-validation`.

The browser fixtures verify UI behaviour; the offline API tests mock the database. Neither is a production database end-to-end test. Before releasing, perform a save/reload check with two organisations in the normal staging environment and review representative workflows there.

## Release scope

This release provides light workspace themes and existing logo integration. Public login branding, browser metadata/favicon, email templates, generated documents, dark mode, accent-colour selection, and extracting colours from logos are separate work. No live deployment or live organisation settings are changed by the implementation or its tests.

Rollback: revert the application change. Stored branding fields are additive and are ignored by the prior application. Alternatively, an administrator can select **Reset to default**, then save.
