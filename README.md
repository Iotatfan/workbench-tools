# Workbench

React + TypeScript frontend for the shared Workbench catalog. Visitors can browse and use existing tools anonymously. Approved GitHub contributors can sign in, submit tools, and edit their own submissions. The backend checks hosting-source approval. The frontend includes login, callback, session inspection, CSRF, and logout integration. It contains no secrets, sample catalog, or approval administration UI.

Contributor login is available by entering `/login` directly (for example, `https://workbench.example.com/login`). Public catalog pages do not link to it and show no sign-in, checking, or session-retry controls. Hiding the entry point changes discoverability; the backend still requires an approved session and CSRF for every submission.

## Run

Use Node.js 22.12+ within the Node 22 release line, or Node.js 24+. The installed Node 23 runtime passed the checks here but is outside Vitest's supported engine range.

```sh
npm install
cp .env.example .env.local
# Set VITE_API_BASE_URL to the public API origin.
npm run dev
```

On Windows PowerShell with scripts disabled, use `npm.cmd`. Only the public API base URL is built into the frontend. An empty value uses the frontend origin and requires your own API reverse proxy; Cloudflare's SPA fallback does not proxy API requests.

Authentication requires HTTPS frontend/API hosts under the same parent site, for example `https://workbench.example.com` and `https://api.example.com`. The backend uses a Secure, HttpOnly, SameSite=Lax session cookie. Plain HTTP Vite can exercise public browsing and mocked auth, but cannot verify production cookie/OAuth behavior. Use same-site HTTPS hosts and an HTTPS proxy for live local auth; separate IP hosts and unrelated `*.pages.dev` / `*.up.railway.app` hosts are not the authenticated configuration.

```sh
npm test
npm run build
npm run preview
npm run format
npm run format:check
```

`format` applies the checked-in Prettier configuration to TypeScript and TSX files under `src` and to `vite.config.ts`. `format:check` verifies those files without modifying them.

## Deploy to Cloudflare Workers

Deploy the backend first. Configure same-parent-site custom HTTPS domains for the Cloudflare frontend and Railway API. The tracked `wrangler.jsonc` deploys this frontend as the existing `workbench-tools` Worker using static assets from `dist` and native single-page-application routing. No Worker script or application server is required. Direct `/login` and `/auth/callback` navigation/refresh serves the React application. `_headers` supplies basic response headers. Deploy no secrets to this frontend.

For Workers Builds, select this frontend repository as the project root, set build command `npm run build`, deploy command `npx wrangler deploy`, and set `VITE_API_BASE_URL` to the public API origin as a **build-time** environment variable. If the connected repository contains both services, set the build root to `workbench-site`. The Wrangler name must match the existing Worker, `workbench-tools`.

For local validation or deployment:

```sh
npm run deploy:check
npm run deploy
```

`deploy:check` builds and validates the deployment locally without publishing. `deploy` publishes to Cloudflare and requires Wrangler authentication or a properly scoped deployment token. Do not put credentials in source files. The React API base URL is compiled by Vite; configuring it only as a Worker runtime variable will not change the built frontend.

The old `public/_redirects` catch-all (`/* /index.html 200`) was removed because Workers rejected it with API error 100324 (infinite redirect loop). Use `assets.not_found_handling: "single-page-application"` instead, as documented by [Cloudflare](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/). Do not reintroduce that rule. A rebuild clears the obsolete file from `dist` before deployment.

Fix verification on 2026-11-10: `npm run deploy:check` passed with Wrangler 4.160.0. The rebuilt output contains no `_redirects`, and a local Wrangler preview returned HTTP 200 with the React document and no redirects for `/`, `/login`, and `/auth/callback`. The existing Worker must be redeployed with these source changes; a production deployment was not performed during verification.

If using **Cloudflare Pages** instead, set build command `npm run build` and output directory `dist`; Pages provides its default SPA fallback when no top-level `404.html` exists. Do not use the Workers deploy command or add the rejected catch-all rewrite to a Workers deployment.

On the backend, set `WORKBENCH_FRONTEND_ORIGIN` to the exact HTTPS frontend origin without a trailing slash. Register the GitHub OAuth app with the exact backend callback `https://api.example.com/api/workbench/v1/auth/github/callback`, and configure its client ID, client secret, and callback URL server-side. This differs from the frontend's fixed `/auth/callback` landing page. The backend owns OAuth state, PKCE, browser binding, provider exchange, and contributor checks. Operators provision approved contributors and hosting sources separately. No migrations, OAuth registration, or approval writes are performed by the frontend.

Backend CORS must allow that exact frontend origin with credentials, GET, POST, PUT, and the Content-Type and X-CSRF-Token headers. Expose Retry-After for the frontend to use the supplied cooldown. Without that header, the frontend uses a 60-second fallback. Browsers supply Origin automatically. Catalog reads omit credentials. Session inspection, creation, editing, and logout include them. Empty backend OAuth configuration disables sign-in and writes while retaining public reads. Verify proxy settings, cookies, CORS/preflights, approvals, and OAuth against the live backend before release.

## Behavior and boundaries

- Public GET `/api/workbench/v1/tools` and protected POST on that route implement the catalog. GitHub login uses top-level navigation to `/api/workbench/v1/auth/github`; the backend handles its own `/auth/github/callback`. The frontend handles the fixed `/auth/callback`, reads approved state through `/api/workbench/v1/auth/session`, and signs out through `/api/workbench/v1/auth/logout`. No policy, whitelist, or admin API is called.
- The card shows Edit when its `createdByContributorId` matches the approved session's `user.id`. It opens a prefilled dialog that sends the name, description, HTTPS URL, and category to `PUT /api/workbench/v1/tools/{id}` with the session and CSRF token. The backend verifies ownership and hosting approval. Creation and editing share a rate-limit cooldown. Successful edits keep the tool's ID and existing favorite and recent entries. A changed URL requires a fresh launch.
- Public catalog pages show Shared catalog and, only for approved sessions, Add tool/account/sign-out controls. Anonymous, checking, and unavailable sessions show no auth controls or auth-only banners, including in an empty catalog. Background session checks on startup/focus and the check before Add tool remain independent of catalog loading. Unapproved, expired, or unavailable authentication cannot prevent anonymous tool use. An eight-hour session expires server-side; creation rechecks contributor/source approval there.
- Direct `/login` provides GitHub sign-in, session status/retry (including cooldowns), and Browse tools; it redirects an already approved session to `/`. Authentication feedback stays on `/login`, `/auth/callback`, or an affected submission dialog. Catalog/network errors remain visible separately. No public navigation links to `/login` are added.
- Current user and CSRF are held only in React memory. Creation/logout send credentials and the session-bound X-CSRF-Token; no GitHub token, session cookie value, or admin JWT is read/stored by React. GitHub numeric IDs remain strings. Fixed callback error messages never render arbitrary query text, and callback queries are removed from history. Logout accepts 204 without trying to parse JSON; ambiguous logout gates submission pending an explicit session recheck.
- Inputs remain in the open dialog on errors, including expired/revoked contributors and source rejection. A CSRF failure rechecks the session once, requires an explicit retry, and blocks repeated failure instead of looping. An expired draft explains that contributors must enter `/login` manually and copy their inputs first because navigation discards the in-memory draft; it displays no inline login link. POSTs are never replayed automatically after a timeout, session refresh, or login. Timeouts may occur after a save; an explicit retry can resolve as a duplicate.
- Requests have a 15-second timeout. Per-operation 429 cooldowns honor Retry-After (or fall back to 60 seconds), preserve state, and prevent repeated requests. Catalog/session reads coalesce. Startup, focus, manual refresh, successful creation, and launch recheck the catalog; redundant focus refreshes within five seconds of a successful read are suppressed. Manual refresh and launch still require a fresh response, subject to cooldown. Failed refreshes retain the last in-memory catalog and block new launches and external links. Existing frames remain until a successful refresh removes the tool. A changed URL closes its active viewer and requires another explicit launch.
- Favorites, 30 unique recents, grid/list, sorting, and launch modes use a versioned localStorage document. Invalid or unsupported state is preserved; writes stop and a visible warning announces memory-only operation. Storage events synchronize tabs with last-write-wins behavior. Missing tools retain their preferences.
- External launch is a normal user-activated link shown after the launch refresh. No delayed popup is used. Third-party metadata renders as React text. The iframe permits scripts and original-origin storage, without forms, downloads, popups, or top navigation. Workbench must use a separate origin from tools. Switching tools or returning to the catalog can discard unsaved tool state.
- Embedding may be blocked by the tool or browser. The visible external fallback is always available after a successful catalog check. Iframe load is never treated as proof of successful rendering. Approval covers the initial URL only; it cannot establish redirect destinations or recall external tabs.

## Verification

Tests cover approved/signed-out/unavailable/revoked sessions, credentialed creation and logout, CSRF refresh without replay, callback sanitation/direct navigation, string GitHub IDs, operation cooldowns, ambiguous timeouts, draft preservation, public access during auth failure, local preference isolation, and catalog refresh/revocation. URL validation tests mirror all backend fixtures from `internal/workbench/sources/testdata/url_rules.json` in `src/features/workbench/validation/url_rules.json`. Refresh that copy if the backend's canonicalization contract changes.

Verification on 2026-11-10: formatting checks, the production build, and all 106 automated tests across nine test files pass. Headless Chrome with a local mocked API verified signed-in and signed-out headers at 320, 390, 700, 701, 768, 1024, 1150, 1151, and 1440px without overflow or overlap. The hidden-login browser pass covered direct `/login` access and refresh, approved-session redirect, session recovery on the login page, keyboard focus, callback failures, logout, expired-draft retention without login links, and absence of auth controls/banners on public pages. Earlier mocked browser coverage also exercised independent source rejection, credentialed creation, duplicates, a second anonymous browser seeing shared additions with independent preferences, contributor revocation, and account-menu dismissal.

The dark-theme browser pass additionally compared desktop/mobile captures to the supplied reference at widths up to 1919px and checked grid/list, native dark controls, account popovers, dialog validation, keyboard focus, disabled viewer reload, external fallback, notices, login/callback, and empty states. Rendered enabled text checks exceeded 4.5:1; field/control boundaries measured at least 3.73:1. Palette placeholders measure 4.58:1 and the focus ring exceeds 3:1 on the dark surfaces. Decorative dividers intentionally remain subtle. Mocked tests explicitly use an empty `VITE_API_BASE_URL` so a developer's `.env` cannot change their expected request URLs; the production API configuration is unchanged.

Live GitHub redirects, PKCE/state validation, actual Secure/SameSite cookie delivery, exact-origin CORS, production session expiry/revocation, real distributed limits, and database persistence are not verified by the mock tests. Verify those with configured same-site HTTPS hosts, a registered OAuth app, and real approved source/contributor rows. Cross-browser clipboard/storage and blocked embedding also remain live compatibility checks. Forms/downloads are intentionally blocked pending compatibility review. No live API credentials or production deployment were supplied or changed.

## Interface changes

- The viewer's Preferred launch section and Embedded/External selector have been removed. The toolbar retains Back to tools, reload, and Open externally. Existing saved launch preferences remain compatible; tools without a saved preference open embedded.
- Workbench permanently uses the reference dark palette: charcoal page/header `#181b1a`, olive cards/inputs `#202113`, active navigation `#282d1a`, dividers `#3b4037`, warm text `#ece9df`, muted text/icons `#aaa48f`, green primary buttons `#233f32` with `#4c9873` borders, and `#80be9a` keyboard focus. Shared CSS variables theme the catalog, account menu, dialogs, hidden `/login`, callbacks, empty states, notices, and viewer shell. There is no theme toggle or new browser preference.
- Dark native inputs/selects and the browser theme-color match the palette. Form and search inputs indicate focus at the field border. Success, warning, and error notices retain distinct tones. Embedded tools keep their own document colors.
- Compact grid and list cards use the full card surface to open a tool. The favorite control and the owner's Edit action operate independently. Cards show metadata without decorative category or launch icons.
- JSX files use readable multiline formatting. The upper-left logo and wordmark and lower-left green promotional panel have been removed.
- TypeScript and TSX formatting uses the checked-in Prettier configuration: single quotes, an 80-column target, and one JSX attribute per line. Control-flow blocks use explicit braces and blank lines separate logical sections in API, session, validation, and preference code.
- The sidebar and breadcrumbs have been removed. A full-width header contains YOUR WORKSPACE on the left, All tools / Favorites / Recents navigation in the middle, and Shared catalog followed by authentication/submission actions on the right. Icons, collection counts, selected states, and navigation behavior are preserved.
- Above 1150px, equal-width outer columns center navigation within the header. Between 701px and 1150px, compact spacing centers navigation between the workspace label and actions without crowding them.
- At 700px and below, the header uses two groups: the workspace label and centered navigation above, with Shared catalog and auth/submission actions together on the row below. A compact account menu keeps approved contributor controls readable on narrow screens.
- The header remains available in both catalog and tool-viewer screens. Add tool opens the existing submission dialog from the header; the separate main-content action area and its spacing have been removed.
- Login is now a direct-URL-only `/login` page. Signed-out catalog views and empty states contain no authentication or creation prompts. Approved contributor controls remain in the header, and all authentication/approval enforcement is unchanged.
- Main content uses the former sidebar space while retaining its 1550px maximum width. Typography, spacing, responsive layout, visible keyboard focus, API behavior, types, and browser preferences are preserved across the palette update. Obsolete sidebar and breadcrumb styles have been removed, and the stylesheet is formatted for readability.
