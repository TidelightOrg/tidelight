# Tidelight product evolution roadmap

**Canonical roadmap · inventory inspected 28 October 2026 · continuation note 6 December 2026 at 18:08 UTC**

**Repository baseline for the inventory below:** `TidelightOrg/tidelight` main, commit `35a4dba61cef97fa81a13eaab13b165d6d021006` (PR #437). That inventory was not re-audited line by line on 10 November 2026.
**Docs reconciliation baseline:** `main` commit `6051157` (merge of PR #535, 17 November 2026). Continuation detail is in [`docs/CODEX_HANDOFF.md`](CODEX_HANDOFF.md).
**Purpose:** turn Tidelight's current collection of research, strategy, paper-testing, and developer-platform capabilities into a trusted, evidence-led workstation for US equities and tokenized US equity products (rTokens).

**Owner-confirmed completion update · 3 December 2026.** The product owner reports the independent benchmark labels/adjudication, source-fit review, first-time-user sessions, provider-rights confirmation, authenticated production workflows, and supervised Nightwatch observation complete. The owner's overall assessment is **9/10**; this is not a benchmark score or pass fraction. The owner attestation is linked in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md). Detailed outcome reports and denominators are not linked in this repository snapshot, so this is owner-confirmed status rather than a claim of specific measured scores or license scope. This update supersedes older “pending” notes below for current planning while preserving what those dated checks observed. Separate operational follow-ups remain in the handoff.

**Simple research entry readability · PR #708 · 6 December 2026.** The Simple research question field now uses 16px text and a 44px minimum control height; its primary action becomes a full-width row on narrow screens. Shared question text and placeholder colors follow the active light or dark theme. Full view keeps its existing compact sizing. PR #708 merged as `69d5b224aa44f42c4ed7dbe1a4dd71caa4b74723`; Vercel production deployment `dpl_9YAVGtUZEdWfJ5fJTywmgpebAT8C` is READY. At 02:05 UTC, `/research?symbol=NVDA` and `/api/system/health` returned HTTP 200, and health reports the deployed commit. Screenshot-level visual review was unavailable because the connected browser failed before capture.

**Landing supporting-text readability · 6 December 2026.** Source inspection found the mobile signal note at 7px and integration setup/guide labels at 8–10px in a low-emphasis theme color. A scoped CSS pass raises the supporting text to 10–12px, uses the theme's muted token, and gives the copy control a 40px minimum target without changing the layout or code examples. `npm run typecheck` and `npm run build` pass. Screenshot-level visual review has not been performed.

**Developer package readability · PR #710 · 6 December 2026.** The package workbench view controls now use 42px minimum targets and 12px labels; registry state, sample receipts, and install guidance use the shared metadata floor or a larger code size. PR #710 merged as `646e97b67bb9029023f88fe071bac1a6806161bc` and is live. Production health and the package dashboard routes returned HTTP 200, and the compiled stylesheet contained the updated rules. CI and Vercel checks passed; the review state is documented in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Developer-console usage controls · PR #711 · 6 December 2026.** The 7/30/90-day period controls now have 64px minimum widths, 44px minimum heights, and 12px labels. PR #711 merged as `ff681202e4c90d0d5a133e86c22d45fc3268e4a4`; Vercel production deployment `dpl_9shsZKkYEtPavmBv5K37q4RknDTq` is READY. Production health reported that commit with 3,581/3,581 fresh spot quotes and 34/34 fresh stock-perpetual quotes, and the live console stylesheet contains the updated rule. All 13 application workflow jobs passed. Codex review found no issues; CodeRabbit's repository-level automatic-review skip notice was informational, with no inline findings or threads.

**Package lifecycle walkthrough readability · PR #712 · 6 December 2026.** The walkthrough's Previous/Next controls now have 44px targets, its supporting labels use the 12px metadata floor, and its code sample stays at 12px on mobile. PR #712 merged as `272fe8ca702a253446e214a3c291720473e5992b`; production deployment `dpl_DLHqNmSJBJeKJb5MHLaXGRGo8mWf` is READY. The package home and five detail routes returned HTTP 200; live CSS contains the new rules; production health reports the deployed commit and fresh 3,581/3,581 spot and 34/34 perpetual quotes. CI, mirror validation, and Codex review passed. Screenshot-level review remains unavailable because the cloud browser controller did not start.

**Developer documentation readability · PR #713 · 6 December 2026.** Merged as `aec998fb923b292023ee6c032b45b1573585f3ae`; production deployment `dpl_EJUhPudKuQFPNuCKFe89vxM4i6nY` is READY. The mobile code style overrides the imported platform `!important` rule. Its one Codex review finding was fixed and resolved; the application workflow and preview passed. Production `/developers/docs` and `/api/system/health` returned HTTP 200, and the compiled production CSS contains the intended 12px mobile code rule. Headless Chromium confirmed 12px computed code at 390px, 768px, and 1280px; screenshot-level browser review remains unavailable.

**Developer API Explorer readability · PR #714 · 6 December 2026.** Merged as `f1323c0470d1499bbfea1ca412fc7926a075a68a`; production deployment `dpl_DaZMsGWQmzYknsB6mBHGve9NEh7P` is READY. Existing language, copy, and history controls now have 44px targets, while explorer code and supporting text use 12px. `/developers/console` and `/api/system/health` returned HTTP 200; health reported `f1323c0470d1`. Production CSS and headless Chromium confirmed the sizes at 320px, 390px, 768px, and 1280px with no horizontal overflow. All 13 application/database jobs passed. Codex review found no issues or inline threads; CodeRabbit posted only its automatic-review skip notice.

**Agent Flow research progress readability · PR #715 · 6 December 2026.** Merged as `5dbfd792355df1874475b711cbaeec266af83c47`; production deployment `dpl_HCrgDHfYgpxFGed29d2coKzWqzgB` is READY. The four existing phases use an ordered list below the description and illustration; the active phase receives `aria-current="step"`, and progress copy uses 12px text. Production `/flow` and `/api/system/health` returned HTTP 200, with health reporting the merge SHA and fresh 3,581/3,581 spot and 34/34 stock-perpetual quotes. All 13 application/database jobs passed on both PR and post-merge runs. Codex review found no issues or inline threads. Headless Chromium checked production CSS at 320px, 360px, 390px, 768px, and 1280px: progress text computed to 12px with no horizontal overflow. The progress UI was tested as a rendered fixture; no live research request was sent.

**Research source-list metadata readability · in progress · 6 December 2026.** The existing source list's bylines, source-review metadata, and provider-excerpt caveat are being raised to 12px; source and excerpt disclosures and Reset filters are being sized to 44px. Source fields, privacy boundaries, and filtering behavior remain unchanged. The 838-test application suite, typecheck, changed-file lint, production build, and Chromium layout checks at 320px, 390px, 768px, and 1280px pass with no horizontal overflow. PR and production checks are pending; see [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Scheduled-worker receipts and first natural earnings run · PRs #705–#706 · 5 December 2026.** PR #705 merged as `a3e9c1660e52` and added the append-only, service-role-only `cron_run_events` table. PR #706 merged as `1ac27a172160` and added a read-only latest-20 history to the operator Provider health page. Production health returned HTTP 200 at 23:12 UTC with 3,581/3,581 fresh spot quotes and 34/34 fresh US-stock perpetual quotes. The first natural earnings execution at 23:16 UTC recorded matching start/completion events in 980 ms: 5 companies checked, 15 filings verified, no unavailable companies, and zero new alerts. This is one successful worker run, not evidence of notification delivery or long-term reliability. A follow-up extends receipts to the remaining 10:00 UTC community-media retention schedule without storing paths or identities; its production run must be observed naturally because it deletes expired media.

**Forward-only Bitget terms observations · PR #701 · 5 December 2026.** PR #701 merged as `f47a8c642b1c439d71f5f6fd16320b1c0ed1f8d8`; its additive Supabase migration is applied. The `bitget-terms-observation-v1` job captures current contract specifications and position tiers once daily for all 34 supported US-stock perpetuals, with separate provider/receipt timestamps and per-capture fingerprints. It is all-or-nothing and service-role-only. The unauthenticated production route correctly returns 401. At 01:38 UTC, zero daily rows existed before the first scheduled production capture at 12:45 UTC. These are forward observations only; they do not assign effective times, repair past gaps, or change Alpha Factory v1–v4. The official [Bitget Futures update archive](https://www.bitget.com/support/sections/12508313445234) publishes effective-dated tier notices for selected pairs—for example, [the 14 September 2026 update](https://www.bitget.com/support/articles/12560603895169)—but this does not establish complete per-symbol coverage or historical fee and contract-specification schedules.

**Earnings-alert index and dependency follow-up · PRs #703 and #702 · 5 December 2026.** PR #703 merged as `17b3e0edaa79233e9146644bb47ca40cd3db509a`; its production migration adds `earnings_alerts_accession_ticker_idx` on `(accession, ticker)`. The catalog confirms the index is valid and ready, and its Postgres 17 CI job passed. It is preventive for growth; the table currently has no alerts, so it does not change notification behavior. PR #702 merged as `1ddb5190a37b18dd4d7054e6e5122e715eff44b6`, updating root `minimatch` from 11.0.9 to patched 11.0.10. Production health reports commit `1ddb5190a37b`; its latest read-only check showed all 3,581 spot quotes and 34 stock-perpetual quotes fresh. The daily Bitget capture and 23:00 UTC earnings-alert worker have not yet run on this production date. Supabase's current informational unused-index findings do not justify removing unexercised access-path indexes.

**Layperson-first research entry · PR #675 · 4 December 2026.** The landing page's main example opens the source-first form at `/research` with the NVIDIA earnings question ready to use. The getting-started guide and Simple/Full controls retain their plain-language entry, and explicit links to advanced work stay in context. Simple is the first-visit default, saved settings are preserved, and unsupported markets retain the full Agent Flow route. PR #675 merged as `675e993efbd3` and is deployed; live route and provider checks are recorded in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Research draft return after sign-in · PR #676 · 4 December 2026.** PR #676 is merged and live. A tab-local draft preserves the question and sources for up to 15 minutes through sign-in, returns to the selected company, and reopens the existing research dialog. The production deployment and route verification are recorded in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**One-click official source starters · PR #677 · 4 December 2026.** PR #677 is merged and deployed. Simple research can add a suggested official source directly to the existing URL field, while retaining a separate link to open it. Issuer starters use the same company-aware source policy as submission, and the bounded allowlist includes only the Federal Reserve and BLS hosts already recommended for macro questions. Production verification and the one resolved review finding are recorded in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Guide-to-simple research path · PR #678 · 4 December 2026.** Merged and deployed. The getting-started example opens the existing Simple research workspace with NVIDIA and its question prefilled. The guide explains choosing a suggested release or filing and checking quote matches in context. Deployment and live route/health evidence is recorded in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Plain-language evidence labels · PR #679 · 4 December 2026.** Merged and deployed. Simple results replace model-confidence percentages and jargon with “Supports,” “Challenges,” and “Context,” explain that stance labels are AI interpretations rather than fact checks, and offer a next step when no quote matches. Full retains detailed evidence metadata. Production deployment and health evidence is recorded in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Readable Simple research typography · PR #680 · 4 December 2026.** Merged and deployed. Simple research uses larger text and minimum touch target heights for its existing hero, source dialog, and results while Full mode keeps its compact design. Deployment details are in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Simple/Full terminology · PR #681 · 4 December 2026.** Merged and deployed. Research help and errors use the visible Simple/Full terms and explain supported sources and the next step in plain language, with Simplified Chinese translations.

**Simple source step · PR #682 · 4 December 2026.** Merged and deployed. The primary action says “Choose a source to read,” matching the screen that opens.

**Company scope guard · PR #683 · 4 December 2026.** Merged and deployed. Simple research preselects an unambiguous company mentioned in the question and flags mismatched or multi-company questions before opening source selection.

**Research correction and keyboard access · PR #684 · 4 December 2026.** Merged and deployed. The company selector clears a stale scope warning, and the research dialog contains focus, closes with Escape, returns focus to its opener, and yields to nested dialogs. Production deployment and health evidence are recorded in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Market trading-hours dialog keyboard access · PR #685 · 4 December 2026.** Merged and deployed. Both Market Map entry points restore focus correctly; the Trading hours sheet traps keyboard focus, closes with Escape, and yields to nested dialogs. Production route and health evidence are recorded in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Shared Futures sheet keyboard access · PR #686 · 4 December 2026.** Merged and deployed. The order-type, guide, leverage, and trading-tools sheet uses a shared keyboard controller to contain focus, close with Escape, return focus, and yield to nested dialogs. Production route and health evidence is recorded in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Futures order-confirmation keyboard access · PR #687 · 4 December 2026.** Merged and deployed. The shared keyboard controller now covers Futures sheets, live order review, live-access terms, paper-order confirmation, and Bitget Reality spot-order review. A live-order MFA challenge stays inside the trapped review dialog and receives focus; cancel clears the pending challenge. The single Codex finding was fixed and resolved, the updated review reported no findings, and CI passed. Production deployment and HTTP health evidence are recorded in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Shared keyboard behavior for public overlays · PR #688 · 4 December 2026.** Merged and deployed. The existing Research replay share and Status update subscription dialogs now use the common modal controller for initial focus, Tab containment, Escape, and focus return. Status subscriptions now lock background scrolling and keep their trigger controls inert while open. The 793-test suite, typecheck, changed-file ESLint, production build, and CI passed. The initial Codex review failed without producing a review; its one retry did not produce a new summary. No inline findings or unresolved threads existed, and the diff was manually reviewed. Production route and health evidence is recorded in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Shared keyboard behavior for Research and Market dialogs · PR #689 · 4 December 2026.** Merged as `2ca3c68c04199f4f651bf3051187d82daafc1759` and verified live. The source and trading-hours dialogs use the shared controller for initial focus, Tab containment, Escape, focus return, nested-dialog handling, and background-scroll locking. Both PR and post-merge workflows passed, Codex reported no findings, and there were no review threads. Production health and route evidence is in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**P&L share dialog keyboard access · PR #690 · 4 December 2026.** Merged as `8c0db2c10a434e799638768f3d79075666a1f6be` and verified live. The share card now uses the shared controller for initial focus, Tab containment, Escape, focus return, and background-scroll locking. PR and post-merge CI passed, Codex had no findings, and the Vercel preview status passed. Production route/health evidence is in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Nightwatch public replay dialog keyboard access · PR #691 · 4 December 2026.** Merged as `1d5e09bd95aa62775223b00e0182e0b5f256e905` and verified live. The publish confirmation now uses the shared modal controller, with Escape blocked during an in-progress publication. On success, focus moves to the new public replay link. PR and post-merge CI passed, Codex found no issues, and production routes and health are documented in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Feedback dialog keyboard access · PR #692 · 4 December 2026.** Merged as `87179d6bbc5b6be0a80f3604c72db39f7bbb9839`. Local tests, typecheck, focused ESLint, production build, PR workflow, and post-merge workflow passed. The single Codex review reported no findings and the inline review-thread list was empty. The Vercel status briefly showed `Account is blocked`, then recovered without a rerun. Production health now reports `87179d6bbc5b`, 3,582/3,582 fresh spot quotes, 34/34 fresh stock-perpetual quotes, and Qwen, Supabase, and Nightwatch configured; `/`, `/guide`, `/developers`, and `/api/system/health` returned HTTP 200. These verify deployment and routes, not the dialog keyboard interaction. The existing CSS already hides the honeypot input; no CSS or spam-trap behavior was changed.

**Developer mobile navigation keyboard handling · PR #693 · 4 December 2026.** Merged as `5ae14752b3d6f5c44be28288abc67cf70312c448`. The shared modal controller now handles the mobile developer menu's focus, Escape, Tab containment, return focus, and scroll locking. Local Chromium verified keyboard open/trap/close/return at 390×844 and no overflow at 320×720. PR and post-merge workflows passed, Codex reported no findings, and no inline threads were present. The preview route required Vercel login; live `/developers`, `/developers/packages`, and `/api/system/health` returned HTTP 200 and health reports deployment `5ae14752b3d6` with fresh spot and perpetual quotes. These checks are recorded in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Tide guide keyboard and link safety · PR #694 · 4 December 2026.** Merged as `48cd2d1e2d6c291a5eafeed9333f3c1b43840db5` and production verified. The modeless guide closes with Escape unless another visible modal owns it, returns focus to its opener, and keeps natural page navigation. Saved and live-response links now allow only same-origin routes and the two exact external help destinations. Local validation passed 800 tests, focused ESLint, typecheck, and production build; post-merge workflow 1889 passed. Production `/guide` and health returned HTTP 200 with the new deployment and fresh quotes. The three CodeQL review threads were resolved; GitHub's separate default-setup summary still reports a missing configuration while its Actions-based language analyses passed. Local Chromium confirmed keyboard behavior before the link-safety fix; browser testing after the fix was unavailable because the computer-browser service failed to start.

**Exchange-aware Strategy Lab v4 · PR #670 · 3 December 2026.** The v4 execution model is merged and live on production commit `16570d39bd38`. Vercel reports deployment `dpl_4U1BcReGLUvNZreeV6e7AcQNT23b` READY; live health reports 3,582/3,582 fresh spot quotes and 34/34 fresh stock-perpetual quotes. Review fixes cap loss at posted isolated collateral and check the historical mark low against maintenance margin. Bitget's [official instruments API](https://www.bitget.com/docs/catalog/market-market-data/market-instruments) documents current settings. The official [Futures update archive](https://www.bitget.com/support/sections/12508313445234) also includes some instrument-specific notices with effective times and before/after tiers, but the archive is not yet verified as complete for Tidelight's 34 supported pairs and does not provide a historical fee schedule. The new daily observation capture will provide forward timestamped evidence; it does not claim effective time or alter v4's current-snapshot method. Do not infer or fabricate historical settings. Full v4 test, typecheck, lint, build, and production verification detail is in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Continuation update · 3 December 2026.** PRs #636–#640 simplify and polish the existing landing experience, make its light theme truly white, and preserve accessible market ticker names in Chinese. PR #642 adds SEC Item 2.02 earnings alerts to the existing private notification center and a public, source-linked filing brief. Production deployment `30301326f098` is healthy. Live Chromium checks at 320px and 1440px across white/dark and English/Chinese passed for the landing page; the earnings brief passed at 320/1440 px in white/dark themes. Both browser checks report zero WCAG 2.1 A/AA Axe findings and no horizontal overflow. PR #642's additive migration is recorded in production; 15 public filing rows are present and there are currently zero per-user alert rows. The anonymous notification API and unsigned worker route both reject requests. The scheduled job's first production execution and an authenticated notification remain unobserved in that dated check. See [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md) for the exact checks. The owner later reports the six research, usability, rights, authentication, and Nightwatch gates complete; retain the scheduled earnings alert and notification as separate follow-ups. Keep public/accessibility scans distinct from those proof gates.

**Production quote-freshness verification · 3 December 2026 at 10:56 UTC.** PR #659 is live on deployment `dpl_7jskvsdhatiA3VXQLfDyce1Lx9TP` (`f110e99a35d9`): public health, market-universe, NVDA futures, Systems, and Futures routes returned HTTP 200. Health reported all 3,582 spot quotes fresh with the oldest at 2.0 seconds. A direct Bitget USDT-FUTURES sample returned 34 of the 35 configured contracts; `ACNUSDT` returned the provider's explicit “does not exist” error. This exposed two gaps in the current status view: it summarized spot but not perpetual freshness, and the UI's static perpetual list admitted a contract the exchange rejects. See the next continuation record in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md). Authenticated workflows were outside this dated route check; the owner later reports them complete.

**Stock-perpetual freshness and catalog correction · PR #660.** Production health now reports spot and futures freshness separately. A cached bulk futures ticker covers the supported contracts; Bitget's nonexistent `ACNUSDT` contract was removed from the shared market universe. PR #660 merged as `70674bd0ca7d6bf5df8ecaed9e6411aee0db8d1c`. Its READY production deployment reported 3,582/3,582 fresh spot quotes and 34/34 fresh futures quotes; NVDA remains available and ACN is rejected. No schema change.

**Watchlist auth verification state · PR #661.** A retryable Supabase auth error previously made the surrounding page and navigation present as signed out after the add/remove action had already preserved its retry path. The product now shows an account-verification retry state, hides the user's private watchlist until verified, avoids loading guest examples as a fallback, and forces a fresh request when retrying. A request-scoped cached server auth result keeps the root layout and watchlist page consistent through transient failures. PR #661 is merged and deployed; live health and the anonymous watchlist route return HTTP 200. The route correctly shows its guest preview when there is no account session. An authenticated add/remove was not exercised in that dated deployment check; the owner later reports authenticated production workflows complete. No migration or identity inference is introduced. Local validation passed 724 tests, TypeScript, focused ESLint, and production build.

**Login-session verification state · 3 December 2026.** The session endpoint and login confirmation preserve authenticated, confirmed signed-out, and verification-unavailable states. Retryable Supabase errors return HTTP 503 without cache; unexpected or unreadable responses do not become false sign-outs. Password, one-time-code, and passkey confirmation keep outage guidance distinct from confirmed sign-out. Email-link and Google OAuth callbacks now trust the verified code-exchange response, avoiding a second auth request that could fail transiently. No persistence change. Local validation passed 727 application tests, TypeScript, focused ESLint, and production build. Authenticated sign-in and watchlist mutation were unobserved in this dated check; the owner later reports authenticated production workflows complete (see the owner attestation in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md)).

**Agent Flow source review detail · PR #665 · 3 December 2026.** The shared research source inspector joins captured evidence-graph passages to source records and shows a collapsed 600-codepoint preview. It exposes snapshot time and publication-time precision, labels the issuer ticker as query scope, distinguishes a retrieved issuer-page excerpt from a publisher page that was not checked, and leaves issuer/period fit and quote match explicitly unreviewed or unverified. Simplified Chinese copy is included. It derives these fields from the existing graph and adds no fetching, persistence, or claim of independent verification. PR #665 merged as `675cca0cd38caab1ef98679784cfc55a0e6620d1`. At 13:57 UTC, production health reported `675cca0cd38c`, and signed-out `/flow` and `/judge` both returned HTTP 200. These checks confirm deployment and route availability only; the owner later reports authenticated production workflows complete, but does not identify a separate authenticated `/flow` check in the linked report. Local validation passed all 733 application tests, typecheck, production build, focused ESLint, and diff checks.

**Strategy Lab archive integrity · 3 December 2026.** PR #649 records all six fixed rules evaluated on a shared candle capture; PR #650 independently reproduces them. PR #651 verifies the cash and fixed-allocation references from the same archived holdout. PR #652 adds the already captured rolling windows, cost sensitivity, momentum comparison, and seeded placebo to private and public saved replays, with independent recalculation from the verified archive. PR #652 is live on production commit `b598e6036aef`; at 08:37 UTC, health and `/strategies` both returned HTTP 200. No tables or stored fields were added. These are historical comparisons, not statistical significance tests or forecasts.

**Account action session continuity · PR #653.** Account server actions reuse the existing proxy-verified identity helper and distinguish temporary auth-verification errors from confirmed signed-out state. Watchlist add/remove stays on the watchlist with a retry message for auth-service errors, preserves the return path for confirmed sign-in, and scopes removals to the verified owner. The same direct `getUser()` pattern was removed from saved-question, brief, and risk-profile actions. PR #653 is live on production commit `e054391caa91`; at 09:05 UTC, health plus signed-out `/watchlist?error=auth` and `/settings?error=auth` checks returned HTTP 200. No database migration was needed. The authenticated add/remove journey remains unobserved.

**Archived candle spacing · PR #654.** Private and public saved replays report observed candle timestamp spacing only for a verified archive. The view shows intervals matching the selected cadence, longer and shorter spacings, and the largest longer interval with UTC endpoints. A longer interval may be a market closure or no-trade period, so the UI does not label it a missing candle without an instrument-specific trading calendar. This derived evidence requires no new storage or migration.

**Bounded order quote freshness · PR #655.** Futures live/manual/paper order paths and Nightwatch exits share a quote timestamp/price gate that rejects timestamps over five seconds in the future. Their existing 30-, 60-, and 120-second stale windows remain intact. PR #655 merged as `374f1bfd53e7`; Vercel reported production READY and the 09:39 UTC health response reported the commit. `/strategies` returned HTTP 200. An anonymous live-order POST returned 401 and did not exercise the authenticated route.

**Research Monitor capture-time freshness · PR #656.** Historical quote labels now use the shared timestamp policy evaluated against the observation's recorded capture time. Timestamps beyond the 60-second future skew are unverified; the two-minute stale window is unchanged. PR #656 merged as `c40c892f5be5`; production deployment reached READY and the 09:50 UTC health response reported that commit. `/monitor` returned the signed-out login guard. Signed-in monitor history was not exercised.

**Public market quote freshness · PR #657.** The home radar and Market Map now classify provider timestamps with the existing shared descriptor and each surface's current stale window. Future timestamps beyond the allowed skew display as unverified, and the radar's relative time no longer hides the offset. Feed-state and Chinese labels reflect the unverified state. This changes presentation only; no schema or persistence changed. Production deployment `dpl_5zNmnjRE8PDPbhs1qdAKNB5tcsqM` reached READY on `91af3b40ba04`; at 10:06 UTC, health, `/`, and `/markets` returned HTTP 200. The public market-universe response held 3,583 assets with timestamps 3.6–4.8 seconds old, while a direct Bitget response at 10:05 UTC had timestamps 1.5–2.7 seconds old. A separate 10:02 response had timestamps about 13 minutes old; the cause is unknown and the later observation does not establish a feed guarantee.

**Futures workstation quote freshness · PR #658.** The futures market strip and Tools panel now share the order-path timestamp policy: a five-second future-skew allowance, 30 seconds for live mode, and 60 seconds for paper mode. Missing and materially future timestamps do not look like current quotes, and stale state is explicit in both surfaces. The 713-test application suite, TypeScript, focused ESLint, and production build passed locally. Production deployment `dpl_C3DR66ZkH8ZyR19t1xXZJThNHtQ5` reached READY on `9ce5cb8c91e6`; at 10:28 UTC `/futures` and system health returned HTTP 200. The public NVDA futures endpoint showed a quote about 21 hours old while direct Bitget data was under one second old. The change adds no persistence or schema fields. Repository-wide lint was blocked by the pre-existing untracked vendor file `work/axe.min.js`; changed files pass focused ESLint.

**Bitget cache freshness and market-health correction · PR #659.** Production evidence showed `/api/system/health` reporting an available 43 ms snapshot while all 3,583 Tidelight spot quote timestamps were 745–746 seconds old; the matching direct Bitget response was 2.9–3.9 seconds old. A later NVDA futures comparison showed the same cache-lag pattern. Bitget API envelopes older than twice their configured fetch-cache lifetime now receive a single no-store retry; if retry fails, the cached result remains available with its original timestamp. The health endpoint classifies actual per-asset quote timestamps as fresh, partial, stale, or unverified, and the Systems UI shows counts and oldest quote age separately from snapshot age. Tests cover stale retry behavior, retry failure fallback, health classifications, and rendered status copy. No persistence or schema change. The Bitget ticker limit is 20 requests/second/IP; uncached retries are conditional on a provider-reported response time exceeding the configured two-window threshold.

**Continuation update · 27 November 2026.** PR #598 revokes client execution of three stale two-argument Monitor `SECURITY DEFINER` RPCs; production catalog checks confirm only the server-verified three-argument overloads remain usable through `service_role`, and the security advisor no longer reports those three functions. Production health at 02:54 UTC reported deployment `7a8fcd6654a9`. A read-only 90-day Nightwatch aggregate found 162 complete scheduled executions across 43 calendar dates (4 `executed`, 116 `no_action`, 42 `rejected`); all linked to matching owner runs and captured revisions, and all four linked orders were paper-only. This is not a 90-day observation period, and the project has no written rule for counting eligible decisions, so it does not close the supervised paper gate. Current status and remaining checks are in [`CODEX_HANDOFF.md`](CODEX_HANDOFF.md).

**Nightwatch reconciliation tooling · 28 November 2026.** [`NIGHTWATCH_OBSERVATION_REPORT.sql`](NIGHTWATCH_OBSERVATION_REPORT.sql) provides a fail-closed, read-only aggregate report for a preregistered schedule cohort. Production Supabase parsed and ran it with the unconfigured defaults (`window_configured: false`, zero included rows); no cohort or observation window was started. This closes the repeatable-report implementation gap, not the observation gate itself. Private cohort values and the start time still need to be preregistered outside Git before data can count.

**Nightwatch observation follow-up · 27 November 2026.** The scheduled agent previously converted a provider failure into a confidence-zero `hold`, which could be mistaken for a valid completed decision. This change preserves provider failure as a retry/failure and creates no synthetic run. [`NIGHTWATCH_OBSERVATION_PROTOCOL.md`](NIGHTWATCH_OBSERVATION_PROTOCOL.md) defines a preregistered, distinct-run eligibility rule, requires matching owner/config/snapshot lineage and a validated agent result, and sets the existing approved floor at 90 calendar days **and** 100 eligible decisions across ordinary and predeclared stressed conditions. The historic 162 scheduled executions are not backfilled. Begin the observation window after the change is deployed and its cohort is preregistered.

**Nightwatch provider provenance · 27 November 2026.** A successful decision now captures the actual upstream provider and model in its private run snapshot. The observation protocol requires an allowlisted provider/model pair, records outcome counts by pair, and restarts the affected cohort if its configured pair set changes. This closes the provenance gap created by health-based provider fallback; it does not establish provider quality or answer accuracy.

**Continuation update · 25 November 2026.** PR #594 (`74b9e896`) fixes contrast on the Evidence and signed-out Monitor pages in white mode. PR #595 (`49c1273`) fixes shared About/Help/Contact light-theme contrast, Field Notes text contrast, and keyboard access to the benchmark table's horizontal scroll region. Both production deployments are READY; the current health endpoint reports `49c1273`. Live browser axe WCAG 2.1 A/AA checks at 320px and 1440px in white and dark themes pass on `/markets/NVDA`, `/briefs`, `/evidence`, `/monitor`, `/guide`, `/about`, `/help`, `/contact`, `/blog`, `/judge`, `/privacy`, `/terms`, `/demo`, `/use-cases`, and `/markets`, with no horizontal overflow. Theme changes used the actual app control. These public/signed-out checks do not complete the external gates: signed-in Google OAuth journeys, independent benchmark labels and adjudication, first-time-user sessions, provider redistribution terms, the earlier Vercel disablement cause, and supervised Nightwatch observation.

**Continuation update · 24 November 2026.** PR #590 is live in production as `7a78df9813e98d72106f7b84bebb0781c479b183`. It improves light-theme contrast across official package pages and makes registry install commands keyboard-focusable. PR #592 is live as `f4d6d3d0dd626d58ecab58b7e460ad2f821a4609` and fixes an inaccessible mobile decision spine plus three light-theme contrast issues. `npm run build` and `git diff --check` passed for the implementation slices; Vercel marked both production deployments READY. Axe WCAG 2.1 A/AA scans in white and dark themes at 390px and 1440px passed for package SDK, MCP, Python, React, CLI, and dashboard pages; developer docs, integrations, Developer Cloud, Console, OAuth consent's signed-out state, home, Markets, Research, and Nightwatch. Scans at 320px and 1440px also passed for Strategy Lab, Trading, and Status with no horizontal overflow. These checks do not verify signed-in journeys, research quality, or the roadmap's human and provider-rights gates. The connected browser could not open Vercel-protected previews; Vercel's authenticated fetch verified the PR #590 preview response.

**Continuation update · 20 November 2026.** PRs #555, #557, and #559 are live on production deployment `869eaf624e40`. The exact NVIDIA prompt ran at 14:14 UTC and confirmed AgentKey execution with `Serper/searchNews` and `yfinance/getChart`, two AgentKey citations in the final asset, and valid Gemini synthesis (mixed stance, confidence 0.8). The trace reports nine eligible AgentKey links before the final 30-source cap. The previous smoke showed no eligible AgentKey links and a Gemini `invalid_stance`; the focused query and explicit stance contract shipped before the successful run. PR #559's canonical issuer normalization is defensive for callers that provide legal suffixes; Agent Flow already passes its canonical short name, so it is not proven to be the direct cause of this live improvement. The 634-test suite, typecheck, targeted lint, CI, preview, first Codex review, and production health/route checks passed. The operational smoke is separate from benchmark scoring. Computer-browser visual and signed-in verification remain outstanding.

PR #557 shipped to production as `63c17d1e5ac483275e85522fbad11598ceb415a4`; the exact NVIDIA prompt later produced a valid Gemini synthesis on that deployment. PR #559 then shipped as `869eaf624e403cfe4699bf0af59fb625e11ab2a0`, and the exact prompt returned two AgentKey-linked citations in the final 30-source result. Health and route checks reported the new deployment. This validates the live flow, not benchmark answer quality or signed-in UI behavior.

**Continuation record · 17 November 2026.** PR #511 (`cd9154ad3bc0d44a312e1928b1af771410714c10`) corrected the mobile Settings section index: its links now wrap on narrow screens, anchor targets clear the sticky index, and signed-out users do not see the account-only Security link. Root tests (588), typecheck, production build, TypeScript SDK (17), Python SDK (20), CLI (10), and React package (6) checks passed; repository CI and review passed. Production `/settings` and `/api/system/health` returned 200 after the deployment reached `cd9154ad3bc0`. Local Chromium checks covered 390px and 1440px at Light and Dark; Settings navigation had no horizontal overflow and each visible section link resolved. The Vercel preview is access-protected, so production screenshots were not captured through the connected browser.

**Workflow clarity increment · PR #516.** The five landing workflow cards now name their data modes, with theme-aware styling. CI passed and Codex review found no issues; CodeRabbit skipped its review. After merge as `029cdedd746a0861edee5cf8b6046fdfb5d41701`, production `/api/system/health` reported deployment `029cdedd746a`, and the homepage returned HTTP 200 with all five mode labels in its HTML. This confirms deployed content, not a visual browser review.

**Developer landing simplification · PR #515.** The repeated shared-core/capabilities section was removed while the API/MCP examples, service directory, console and React previews, and closing call to action remain. Checks passed and the first Codex review found no issues; no review threads required changes. After merge as `506f9e4c22db3bedb4a2488a304776addd1ba84f`, production health reported deployment `506f9e4c22db` and `/developers` returned HTTP 200. This is route availability evidence, not a visual browser review.

**Research traceability increments · PRs #519–#527.** Catalog-confirmed Reality exposure, local-only Nightwatch handoff preferences, grouped workspace navigation, owner-scoped sources and evidence on Decision Records, provider-timestamp-checked market candle finality, replay assumptions on Decision Records, an owner-only saved strategy replay page, metric reproducibility from verified saved candles, and a private market-observation snapshot are merged. PR #522’s evidence view preserves source links across independently paginated lists. PR #523’s public market-history route distinguishes Bitget provider observation time from server receipt time and emits only verified-closed candles. PR #524 displays saved replay dates, instrument, cost assumptions, data fingerprint, and manifest digest; PR #525 verifies the owner's archived candles and manifest and links directly to that saved replay. PR #526 reruns metrics only from the verified private archive for the current engine version and makes mismatches visible. PR #527 records quote/receipt timestamps, currency, contract status, session data, UTC candle timestamps, and the capture-clock finality method in an owner-private digest-checked snapshot; the public manifest and export remain unchanged. No migration was required. At 13:58 UTC, production health reported `7fe104487513` (PR #527). Market history and `/markets` returned HTTP 200; the market-history response carried timing/finality fields and 119 candles. An unmatched private-run UUID showed the custom 404 page with HTTP 200, which does not verify the response for an existing owner's run. Computer-browser visual and signed-in verification could not run in that environment.

**Request correlation · PR #533.** The app proxy generates a fresh UUID per request, forwards it to route handlers as `x-tidelight-request-id`, and returns it as `X-Request-Id`. Developer API request/error bodies reuse that ID, keeping their `request_id` consistent with the response header. Caller-supplied IDs are discarded. This is request-level correlation only; it does not yet connect IDs across queues, provider calls, database transactions, or webhooks, and it adds no request-content logging.

**Provider trace and freshness increments · PRs #534–#535.** PR #534 adds the server-generated request ID to Agent Flow provider-health events using a nullable UUID and partial index; production records this migration as `20261117170752_provider_request_correlation`, verified at 17:08 UTC. The repository filename is aligned to the applied migration version in PR #536. It does not add user, run, prompt, or provider-payload fields. Production system health reported deployment `c49849477556` at 17:07 UTC. PR #535 routes Agent Flow issuer/token quote gates and Nightwatch manual-exit quote validation through the existing `describeInstrumentFreshness` helper. The 120-second stale limit remains; Agent Flow retains a 60-second future skew and Nightwatch a five-second skew. The feature passed 26 focused tests. It merged as `6051157f26c4`; production health reported that deployment at 17:15 UTC and `/flow` returned HTTP 200. Neither step verifies a signed-in workflow.

**Provider request correlation · PR #534.** Agent Flow provider-health rows now store the originating server-generated request ID as bounded operational metadata. A nullable UUID column and partial lookup index preserve old rows and leave the existing 180-day retention policy intact. Provider payloads, prompts, research text, user IDs, and run IDs are not added to this telemetry.

**Decision Record exposure trace · PR #537.** The owner-scoped `/decisions/[id]` view now projects the saved graph's stable event, issuer/macro-subject, and instrument IDs with bounded labels from `research_runs.summary->evidenceGraph`. It reads only that JSON graph field alongside the run header, validates graph identity/type/label shapes, and does not load market prices, source passages, or the full summary into the record. No migration or second identity store was added. The 615-test application suite, 15 focused Decision Record tests, typecheck, and `git diff --check` passed before PR review. It merged as `613c82454ce6`; at 17:30 UTC production health reported that commit, and `/flow`, `/judge`, `/developers`, and `/api/health` returned HTTP 200. This verifies deployed availability, not a signed-in Decision Record journey, and does not create or imply a user-action record.

**Decision Record workflow references · PR #538.** The record view adds owner-linked Nightwatch preference metadata and the existing public replay lifecycle. Nightwatch data is read through the signed-in owner client, filtered to the research run, and remains read-only. Replay queries use the existing privileged client with owner/run predicates and select only public ID, creation/expiry, and revocation metadata; the replay payload is never selected, active links resolve to `/replay/{public_id}`, and revoked/expired links are shown without a link. No migration or duplicate persistence is introduced. Production rollout and signed-in behavior remain subject to post-merge checks.

**Operations and verified-symbol increments · PRs #539–#542.** PR #539 added a dated, read-only operations baseline. PR #540 only builds Research handoff links when the provider catalog verifies the symbol. PR #541 removes ticker-derived spot/perpetual fallbacks from Agent Flow's visible instrument checks. PR #542 also omits unavailable synthetic symbols from the model prompt. These three symbol-integrity changes passed their first Codex review with no findings, required CI, and Vercel preview checks; all merged without schema changes. Production health at 18:31 UTC reported `f24ef374b00f`, with Research, Judge, Developer, API-root, and status-health routes returning HTTP 200. A seven-day read-only Nightwatch reconciliation found 28 completed scheduled runs, 17 `no_action` and 11 `rejected`; all linked to run records and none to a paper order. This natural-run sample does not close the supervised 90-day/100-eligible-decision gate. The detailed read-only findings are in [`OPERATIONS_BASELINE_2026-11-17.md`](OPERATIONS_BASELINE_2026-11-17.md).

**Evidence-gate preparation · 17 November 2026.** [`FIRST_TIME_USER_WORKFLOW_EVALUATION.md`](FIRST_TIME_USER_WORKFLOW_EVALUATION.md) now provides a neutral task and anonymous outcome sheet for the five-user/four-pass usability gate. [`OPERATIONS_RUNBOOK.md`](OPERATIONS_RUNBOOK.md) now has a no-production-change tabletop outline and incident exercise record. These documents prepare the work; no participant sessions, tabletop, restore rehearsal, or external security review has been performed here.

**Operations baseline · 17 November 2026.** [`docs/OPERATIONS_BASELINE_2026-11-17.md`](OPERATIONS_BASELINE_2026-11-17.md) records a timestamped, read-only snapshot of public route status, expected unauthenticated API/MCP responses, the production migration head, scheduled SQL invocation counts, provider-attempt outcomes/correlation, and known code-level feature gates. At 17:53 UTC the status service reported operational and later provider rows were request-correlated; historical pre-migration rows remain null. This does not establish a service-wide API error rate, confirm private deployment flag values, or verify signed-in workflows. No telemetry storage, database configuration, or feature-flag registry was added.

**Versioned research capture · 18 November 2026.** The [v1 capture log](benchmarks/research-benchmark-capture-2026-11-17-v1.md) records all ten public Judge Mode API responses. The raw streams stay local. The NVIDIA smoke test reached AgentKey discovery but executed zero tools after schema validation failed. Rendered briefs, source validation, review labels, adjudication, and data-sharing rights remain outstanding. The October benchmark stays separate.

**Cross-workflow market capture · PR #529.** Research, futures paper, and Nightwatch now record the same bounded provider/receipt, currency, contract status, session, UTC candle, and finality fields already used in saved Strategy Lab runs. Research verifies the digest when an owner reopens a run; public Research replay omits the private capture. The PR passed the 614-test app suite, build, typecheck, targeted lint, CI/security, Vercel preview, and the first Codex review with no findings or open threads. It merged as `545c123271b2`; production health reported that deployment at 15:38 UTC. `/flow` and `/markets` returned 200 and an unauthenticated saved Research request returned 401. This still does not confirm signed-in behavior, visual layout, or written provider rights.

**Benchmark capture integrity · PR #531.** The scorer now requires the exact complete displayed output for each reviewed event and verifies every labeled claim appears verbatim in that output. The repository's frozen 24 October packet does not contain those complete briefs; the short qualitative observations cannot support claim-level review. A connected Drive search did not find a benchmark packet. The scorer still returns an incomplete gate and `metrics: null`; no review labels or quality result were invented. The 15 benchmark tests, CI, CodeQL, and security checks passed; PR #531 merged as `1e38dbdfc725`. Recover the exact original outputs or make a separately versioned new capture before two independent labels and adjudication can begin.

AgentKey is already integrated with in-app Agent Flow, the developer REST API and MCP tool, TypeScript and Python SDKs, and the CLI. The exact NVIDIA earnings prompt has a passing mocked-provider test in `tests/agentkey-research.test.mjs`; this is contract evidence, not a live AgentKey result. A signed-in Google OAuth session and an authenticated production AgentKey run remain unverified because no connected user browser session was available and the anonymous research path had previously reached its rate limit. Keep Phase 0 open until those signed-in checks are observed in a connected browser. Continue to the benchmark reviewer and provider-rights gates below without treating health responses or mocked tests as proof of research quality.

> **Production availability is a dated observation.** On 28 October 2026, read-only requests to `tidelight.app/judge` and `status.tidelight.app/health` returned HTTP 402 `DEPLOYMENT_DISABLED`, and Vercel project metadata was recorded as `live: false` (deployment `dpl_7C42qAwZZZixf7Q7Tjd76EdZHWUR`, commit `3cae538`). Later read-only checks found the public hosts responding: 1 November 2026 at SHA `0aa3e4e` ([`docs/DECISION_INTELLIGENCE_AUDIT_2026-11-01.md`](DECISION_INTELLIGENCE_AUDIT_2026-11-01.md)), 10 November 2026 with system health reporting `785d70e98373`, and 11 November 2026 with `tidelight.app/api/system/health` reporting `f75aa3468baa`. The 28 October disable reason is still not recorded, and those checks did not repeat signed-in journeys. Do not treat Phase 0 as closed on the health responses alone.
>
> **Live order execution.** The only switch is `TIDELIGHT_LIVE_ORDER_EXECUTION_ENABLED`. Only the exact string `true` allows a live Bitget write. A missing or any other value fails closed, including for an approved futures user with authenticator assurance. PR #494 applies that same check inside `bitgetPrivateRequest` before a live-credential write. `tests/live-order-request.test.mjs` denies that approved futures user and an authenticator-satisfied spot user while the switch is off. A successful refusal is written to `security_events` with `blocked: true` and `reason: live_execution_disabled`. If that insert fails, the route returns 503 and the row is not guaranteed; no order is sent either way. Demo spot orders still reach Bitget's demo environment on purpose (`paptrading: 1`) and use virtual funds. Nightwatch, futures paper, REST v1, MCP, webhooks, and cron do not place exchange orders. Do not add a second switch. Keep the variable unset, or set to anything other than `true`, until a separate product, legal, security, and operations review approves live execution. On 10 November 2026 the production `/trading` page rendered the disabled-live copy.

## Executive direction

Tidelight should become an **evidence-to-rehearsal workspace**: a user follows an event, checks the evidence, understands which US company or rToken may be affected, tests a defined strategy against reproducible data, and reviews a controlled paper decision. The product should make the chain inspectable from question to decision. It should not turn a fluent AI answer into a trade instruction.

“Institutional grade” is a standard to earn through measured quality, controls, operational evidence, and independent review. It is not a visual style, a feature count, or a marketing claim. Tidelight can target the professional workflows institutions value—provenance, reproducibility, authorization, auditability, and resilience—without claiming that it is already institution-ready or that its strategies have alpha.

### Mission

Help people understand what changed in US equity and rToken markets by connecting dated evidence to transparent analysis and reproducible strategy experiments.

### Vision

Become the trusted research and strategy-testing home where a market participant can move from an overnight event to a reviewable paper decision without losing source, data, or risk context.

### Long-term goal

For every saved decision, Tidelight should be able to answer:

1. What question or event started the work?
2. Which exact sources and market observations were available at that time?
3. Which statements are sourced facts, which are analysis, and what evidence challenges them?
4. Which issuer, US equity, rToken, or perpetual contract was mapped—and why?
5. Which strategy version, data window, assumptions, costs, and risk checks were used?
6. What did the user accept, reject, or send to paper testing, and what happened next?

The product is successful when users return because they can **inspect and reproduce a useful decision record**, not because the app produces the most signals or the largest simulated return.

## Product definition

### Primary users

- **Self-directed market researchers** following US companies and tokenized representations outside normal equity-market hours.
- **Strategy researchers** testing rules against US-stock perpetual and rToken histories while learning where those instruments differ from ordinary US shares.
- **Risk-conscious paper testers** who want to observe how a rule or bounded agent behaves before considering any real-world action.
- **Developer and data teams** integrating Tidelight market and research capabilities through the REST API, MCP, webhooks, and SDKs.

These are related users, but they do not all need the same landing screen. Research, strategy experiments, paper decisions, and developer integrations should remain distinct workspaces connected by a common decision record and shared evidence model.

### Core workflow

`Event or question → evidence capture → source review → issuer/instrument exposure → as-of market context → scenarios → strategy replay → paper review → human decision`

A handoff may carry context forward, but it must not silently start a backtest, schedule an agent, connect an account, or place an order.

### Product principles

1. **Evidence before synthesis.** A claim is only as trustworthy as its cited source passage, date, and relevance.
2. **Facts and interpretation stay distinct.** Show sourced facts, market observations, model analysis, and user decisions as different things.
3. **Instrument identity matters.** An issuer share, Bitget Reality rToken, and USDT stock perpetual are not interchangeable.
4. **As-of reproducibility.** Replays use the data and strategy version available at the recorded time, including revisions and freshness.
5. **Negative results stay visible.** A weak or losing experiment is valid output; do not tune to one period or hide a failed test.
6. **Automation proposes; deterministic controls decide.** An AI model cannot bypass limits, freshness checks, permissions, or an explicit user decision.
7. **Paper is the default.** Real order routes remain unavailable unless a separate owner-approved, legally reviewed, security-reviewed program explicitly enables them.
8. **Missing evidence is visible.** No data, stale data, provider failure, and unreviewed output must not be styled as a pass.
9. **Privacy is scoped.** Private research, workspace records, credentials, and paper ledgers remain tenant-isolated and auditable.

## What exists today

The inventory below is based on the current repository, its implementation and evaluation notes, and a read-only production check. “Built” means the capability exists in source. It does not automatically mean it is available in production or has passed an institutional-quality review.

| Area | Built in the product | Current evidence and limits |
|---|---|---|
| **Market workspace** | Market map and instrument details, Bitget spot/Reality and US-stock-perpetual instrument paths, public quotes/candles, company context, fundamentals/SEC-related paths, watchlists, and market-session context. | Provider timestamps and instrument distinctions exist. The owner reports provider-rights confirmation complete; the scope document is not linked here, so use and redistribution claims must stay within the confirmed scope. Historical depth and token-specific market quality vary by instrument. |
| **Research desk** | Source-bounded research, issuer/SEC starters, Mini and Pro capture limits, quote-linked claims, supporting/counter-evidence fields, confidence and freshness context, exposure mapping, saved briefs, public replays, and Research Monitor. | The owner reports independent benchmark labels/adjudication and source-fit review complete. The current scoring report and denominators are not linked in this repository snapshot, so no accuracy or quality rate is stated here. A historical ten-event operational capture had AI synthesis in two runs; that is not a quality score. Some captured runs lacked useful sources or returned stale, single-source, or potentially irrelevant content; those are historical observations, not a current benchmark result. |
| **Research orchestration** | Agent Flow coordinates market checks, source discovery, research assessment, deterministic strategy checks, and gated handoff links. Durable research jobs, cancellation, idempotency, workers, quotas, and source-labeled snapshots exist for the developer API. PR #437 records bounded provider-attempt diagnostics in each owner's private run; a separate minimized provider-health event stream and operator-only aggregate view are also implemented. | The owner reports the authenticated workflows and supervised Nightwatch observation complete. The evidence gate remains a product control; its existence does not indicate that the owner-reported validation is pending. The detailed reports are not linked in this repository snapshot, so no new performance rate is stated. Provider-health measurements are operational reliability metrics, not answer-quality scores. |
| **Strategy Lab / Alpha Factory** | Deterministic SMA 20/50 baseline, chronological training/holdout split, configured costs, disjoint trailing evaluation windows when data permits, cost stress, completed-candle fingerprints, trade logs, and JSON exports. Backtest results include flat-cash and 50% fixed-exposure baselines, buy-and-hold, momentum, and randomized placebo comparisons. Live, private, and public replay views show six fixed-rule comparisons, archived evidence verification, and reproducibility status. Repeated holdout selection is disclosed as an overfitting risk. Funded `alpha-backtest-v2` runs archive settlement rates; v3 adds captured funding-aligned mark closes and current contract terms; v4 adds full 4-hour mark OHLC, current position tiers, exchange size/tick rules, captured public taker fee, 1× isolated collateral, and a mark-low liquidation approximation to all strategy and comparison paths. Legacy v1–v3 replay calculations remain supported. | The 5 October diagnostic is a single sample, not an independent study, confidence interval, or claim of alpha. Internal replay consistency does not verify strategy quality. V2 retains its 4-hour candle-close funding proxy; v3/v4 use a sampled mark-candle close, not the exact settlement tick. V4 is a bounded historical model: the captured current fee and position-tier snapshots are applied across the entire historical window, not time-indexed historic schedules or an account-specific VIP/BGB fee tier. Four-hour lows and full-position close approximate liquidation; exact intrabar path, exchange liquidation fills, partial liquidation, funding/mark timing differences, market impact, spread, gaps, issuer actions, and token-specific liquidity remain outside the model. The owner reports external benchmark and source-fit reviews complete; these are separate from instrument-model coverage.
| **Nightwatch paper decisions** | Paper decisions and fills, owner-scoped records, research lineage, guardrails, pause controls, daily limits, stale-data checks, duplicate suppression, and configurable scheduled reviews. | Database and scheduler safeguards exist. The owner reports the supervised production observation complete. Its current reconciliation report, window, eligible-decision count, and outcome details are not linked in this repository snapshot; do not infer them from the older 27 November aggregate. |
| **Futures paper desk** | A separate paper account for US-stock perpetuals, simulated entries/exits, a one-position/1× model, fixed fee/slippage assumptions, position and loss caps, and paper-ledger persistence. | It is a learning simulator. It does not fully model funding, margin, liquidation, contract multipliers, mark-price rules, exchange sizing, market impact, or gap execution. Paper P&L is not exchange P&L. |
| **Developer platform** | Versioned REST API, owner/org-scoped projects and credentials, quotas and usage records, durable research jobs, webhooks with signatures/retry history and destination checks, Streamable HTTP MCP with scoped tools and OAuth/PKCE, OpenAPI, docs, operator/support workflows, and TypeScript/Python and other package surfaces. | npm and PyPI serve `0.1.2` (that version published 2026-10-22; the npm packages were created 2026-10-18). See [`docs/packages/README.md`](packages/README.md). Keep compatibility, release ownership, client-by-client MCP claims, support SLAs, and provider data rights explicit. Billing/credits are not backed by measured costs and real payment configuration. |
| **Identity and controls** | Supabase Auth, owner-scoped RLS, organization roles, API scopes, audit records, credential protection, MFA/passkey surfaces, and operator allowlisting. | These are useful foundations, not a security certification. Complete a current grant/RLS review, security threat model, restore rehearsal, and independent penetration review. Some implementation notes are older than the current main commit. |
| **Status and communications** | Live component checks, scheduled status snapshots, detected incidents, 90-day history, maintenance notices, email subscriptions, RSS/Atom, Slack instructions, and an operator communications home. | The public status host had an incident-page rendering bug, fixed in PR #433. On 28 October 2026 public routes returned 402 and project metadata said `live: false`. Later dated checks, cited at the top of this file, observed public routes responding. The disable reason is still unrecorded. |
| **Product experience** | Branded landing, overview, research, markets, watchlist, strategies, Nightwatch, futures paper, community, guide/demo, developer portal/docs, themes, notifications, blog, status, and support pages. | The owner reports first-time-user sessions and authenticated production workflows complete. The product surface is broad; continue targeted refinement from those completed findings rather than adding another top-level destination or repeating the sessions. |

### Important evidence—not marketing claims

- The ten-event research capture log is a **historical capture-availability snapshot**: AI synthesis appeared in 2/10 runs. The owner later reports independent benchmark labels/adjudication and source-fit review complete. The benchmark's outcome report is not linked here, so neither the older capture count nor the owner's completion statement is converted into a new accuracy rate.
- The 5 October Strategy Lab diagnostic showed negative strategy returns on AAPL, NVDA, TSLA, BTC, and ETH, all below same-window buy-and-hold after the configured costs. It is a single dated diagnostic and not a broad strategy study.
- CI, migration tests, and production journeys provide engineering evidence. The owner reports data-rights confirmation, independent research labels, source-fit review, authenticated workflows, user sessions, and supervised paper observation complete. Those reports are not linked in this snapshot. Independent security review and any future change in provider scope remain separate controls.
- Production check on 28 October: latest Vercel deployment `dpl_7C42qAwZZZixf7Q7Tjd76EdZHWUR` was marked READY at commit `3cae538`; the project metadata said `live: false`, and public requests returned 402 `DEPLOYMENT_DISABLED`. A later 1 November audit and a 10 November read-only check, both cited at the top of this file, observed public routes responding. Those later checks do not record why the project was disabled.

## Roadmap at a glance

The schedule is a dependency order, not a date promise. Durations assume a small cross-functional team and may expand materially if one person is doing product, engineering, research, security, and operations. Start the next phase only when its gate is met.

| Phase | Target window | Main outcome | Exit gate |
|---|---:|---|---|
| **0 · Restore and establish a safe baseline** | Now / first week | Public product is reachable; trading policy is unambiguous and enforced. | All intended public domains serve the current commit; health and critical user journeys pass; live execution is off by server-side default unless formally approved. |
| **1 · One coherent decision workspace** | Weeks 1–3 | Users understand the Research → Strategy → Paper workflow and can carry context without losing provenance. | Owner-reported first-time-user sessions and authenticated workflows are complete; keep context handoffs explicit and do not schedule duplicate sessions without a material product change. |
| **2 · Data and evidence quality** | Weeks 2–8 | Source and market facts become time-bounded, relevant, traceable, and measurable. | Owner reports the independent labels/adjudication and source-fit review complete. Preserve failure labeling and avoid unsupported quality claims; repeat the review only after a material model, provider, or data-scope change. |
| **3 · Strategy validity** | Weeks 4–12 | Replay results model the actual instrument and avoid look-ahead or survivorship shortcuts. | Reproducible walk-forward report across disjoint periods/instruments with realistic costs, baselines, limitations, and exported fingerprints. |
| **4 · Supervised paper reliability** | Weeks 8–16 | Paper decisions are deterministic at the risk boundary and produce reconcilable records. | Owner reports the supervised Nightwatch observation complete; keep the recorded guardrails and reconciliation artifacts available for audit without restarting the completed period. |
| **5 · Professional controls and operations** | Weeks 8–20 | Teams can administer access, investigate failures, recover data, and audit decisions. | Tested tenant isolation, access review, restore drill, incident drill, usable exports, and no unresolved critical security/accessibility issues. |
| **6 · Private beta and proof** | Months 4–6 | A small group of real users validates usefulness, trust, and repeat use. | Measured activation/retention and task outcomes; support incidents closed; claims match observed evidence. |
| **7 · Institutional readiness** | Months 6–12+ | Independent governance, security, legal, reliability, and customer reviews support professional use. | Data rights, legal product scope, independent security assessment, recovery objectives, operating model, and customer controls all documented and passed. |

## Phase 0 — Restore service and establish a safe baseline

**Why first:** public hosts were responding on 10 and 11 November 2026, and the owner reports authenticated production workflows complete. The historical 28 October `live: false` reason remains an operations record question, not a blocker for current engineering. The live-order switch must stay off.

### Work

1. **Keep the historical deployment record accurate.** If the deployment owner has the 28 October `live: false` / HTTP 402 reason, record it as an operations note. Public hosts were already responding on 10 November 2026, and on 11 November 2026 system health reported `f75aa3468baa`. Do not move production aliases to a preview deployment, bypass platform protections, or stand up a second production project.
2. **Revisit production checks after material changes.** The owner reports authenticated production workflows complete. Their route-by-route report is not linked in this snapshot. When a deploy, incident, or auth change warrants another baseline, record the commit and deployment serving those routes; do not rerun the already-completed workflow review without a material change.
3. **Keep the existing order-execution switch off.** `TIDELIGHT_LIVE_ORDER_EXECUTION_ENABLED` is the only live-order switch. It defaults off and fails closed. PR #494’s request tests deny an approved futures user and an authenticator-satisfied spot user while it is off, and `bitgetPrivateRequest` applies the same check before a live write. Demo spot orders still use Bitget's demo environment; paper ledgers do not call the exchange. Do not add a second switch.
4. **Reconcile docs and routes.** Update README, onboarding, workspace controls, operator screens, API docs, and tests to describe the actual mode. Do not label the product paper-only if a reachable route can submit a real order.
5. **Capture a clean baseline.** A dated read-only baseline is recorded in [`docs/OPERATIONS_BASELINE_2026-11-17.md`](OPERATIONS_BASELINE_2026-11-17.md), covering public route status, observed unauthenticated API/MCP boundaries, migration head, scheduled SQL invocations, provider attempt outcomes, and code-level feature gates without credentials or customer content. This closes the documentation snapshot portion only; a service-wide error denominator, deployed private flag values, and Vercel disablement cause remain unverified. The owner separately reports authenticated production workflows complete; detailed route evidence is not linked here.

### Exit criteria

- Public domains load the intended pages and critical API health checks return expected responses.
- Status page and incident history render in a real browser after reactivation.
- Live trading is globally off by default and server-side; tests cover denied requests for users with valid account keys and MFA as well as unauthorized users.
- Production commit, migrations, Vercel target, and status evidence are recorded together.

## Phase 1 — Make the core product coherent

**Outcome:** Tidelight reads as one professional workflow with four clear workspaces, instead of a long menu of capabilities.

### Recommended information architecture

- **Discover:** market map, instrument/issuer details, company events, and watchlists.
- **Research:** question, evidence collection, source review, exposure map, saved decision records, and monitoring.
- **Strategy Lab:** playbook versions, data windows, backtests, validation, and exports.
- **Paper Desk:** Nightwatch and the separate futures paper ledger, each with clear account mode and risk state.
- **Developers:** API/MCP, docs, projects/keys, usage, webhooks, and packages as a separate product lane.

Keep account/security, notifications, help, and status easy to find but secondary to the main workflow. Avoid adding another primary nav destination unless user research shows that an existing workspace cannot contain the task.

### Work

- Define a shared `Decision Record` schema and stable IDs for event, issuer, instrument, source capture, claim, strategy version, replay, paper decision, and user action. Do not replace the records that already exist: research runs and evidence, the evidence graph, Decision Capsules (research snapshot plus append-only forecast/outcome events), `researchRunId` links into Strategy Lab and Nightwatch, and separate paper ledgers. A capsule is not that shared record. [`docs/DECISION_CAPSULES.md`](DECISION_CAPSULES.md) says a capsule snapshots a completed research run and does not create a paper order.
- Make every workflow card state its data mode: live provider observation, cached snapshot, historical replay, paper simulation, or unavailable.
- Create one canonical asset/instrument identity linking issuer, US stock, Bitget Reality rToken, and USDT perpetual without treating them as equivalent. [`docs/INSTRUMENT_IDENTITY.md`](INSTRUMENT_IDENTITY.md) records the owner-approved mapping and persistence boundaries implemented in `lib/instrument-identity.ts`; do not add a table or conflate the distinct market models.
- Add a “continue this analysis” handoff that preserves the source and timestamp snapshot, but asks the user before a new replay, schedule, or paper action.
- Reduce duplicated status, empty, loading, error, and confirmation patterns. Preserve theme, responsive, keyboard, and screen-reader behavior.
- The owner reports first-time-user sessions complete. The session summary and participant outcome denominator are not linked in this repository snapshot; use the owner attestation for current planning and do not infer a pass fraction from the historical protocol.

### Exit criteria

- Owner-reported first-time-user sessions are complete. The protocol's four-of-five target remains a proposed usability threshold; no numerator or denominator is stated here without the session report. Do not repeat the sessions without a material workflow change.
- A user can return from a paper result to the exact evidence, instrument, strategy, and cost assumptions that produced it.
- No paper action occurs automatically from opening a research result or clicking a handoff link.

## Phase 2 — Earn trust in evidence and market context

**Outcome:** research becomes a dependable, inspectable product capability rather than an attractive synthesis over uncertain source quality.

### Research evaluation before prompt expansion

1. **Owner-reported complete:** independent benchmark labels/adjudication and source-fit review. The repository snapshot does not include their detailed reports; do not infer counts or outcomes and do not repeat the completed reviews solely because those artifacts are absent.
2. Expand or replace the benchmark only after a material change to the model, provider, or source scope. Freeze the new set before changes and keep it separate from earlier completed evaluations.
3. Instrument provider selection, request latency, timeouts, schema failures, synthesis fallback reason, source relevance, and retry outcomes. Separate provider uptime from answer quality.
4. Treat the old 2/10 synthesis result as a historical operational observation. Use current provider telemetry to diagnose future failures; do not present that old denominator as the current research quality or availability score.
5. **Implemented source inspection; owner review complete.** Agent Flow shows captured excerpts, publisher/link metadata, snapshot and publication timing, query-scope issuer association, and explicit unknown states for page access, issuer/period fit, and quote match. Saved Decision Records expose source types and reproduce recorded quote matches from captured text. Keep unknown source fields visible unless result-specific evidence is present; do not duplicate the panel or repeat source-fit review without a material change.
6. Cluster duplicates and syndications. Do not count domains as independent publishers without a separately verified independence rule.
7. Show material disagreement, missing primary evidence, counter-evidence, and “what would change this view?” conditions. Separate financial facts, issuer statements, news interpretation, and model-generated analysis.
8. Track revisions and source corrections. A new report should not silently rewrite the evidence record used by an earlier decision.

### Market-data foundations

- Define a canonical market-data contract for provider timestamp, received timestamp, timezone, candle finality, symbol/contract status, source, currency, session, and freshness.
- Detect stale, incomplete, duplicated, out-of-order, revised, and missing candles before research and replay.
- Store an as-of snapshot/hash for every replay and research handoff; document how corporate actions, issuer disclosures, rToken terms, and delisted/expired instruments are represented.
- Preserve distinct models for US-listed shares, tokenized equity products, and perpetual contracts. Display market hours, 24/7 trading differences, liquidity/source differences, issuer-specific redemption/rights information, and missing terms.
- Review the vendor terms for Bitget market-data usage and redistribution; confirm permitted storage, public display, commercial/API use, attribution, and retention. Treat unconfirmed rights as a release blocker for expansion.
- Make Finnhub, Qwen, Gemini, SEC, Bitget, and other provider dependencies visible in the internal data lineage; a provider name is not proof of source quality.

### Proposed quality gates (targets to validate, not current results)

Use the benchmark methodology and agree thresholds with independent reviewers before using them in product claims. A reasonable initial release proposal is:

- 100% of displayed factual claims have an inspectable source record or are explicitly labeled as inference/unsupported.
- At least 98% quote fidelity and at least 95% citation coverage on the reviewed release set.
- No material unsupported claim in a release-critical finding; target under 2% unsupported/not-established claims overall, with every error category published internally.
- At least 80% counter-evidence coverage for events where reviewers found material opposing or qualifying evidence.
- Every source freshness/relevance failure is visible and is excluded from any positive automated handoff.

These numbers are **proposed thresholds**, not observed performance. Small samples do not establish general accuracy. Keep the no-handoff state whenever source count, relevance, freshness, or model validity fails.

## Phase 3 — Make Strategy Lab statistically and instrumentally sound

**Outcome:** users can tell whether a result is a reproducible experiment, an unvalidated idea, or a paper signal—and why.

### Research and replay methods

- Keep the current SMA baseline as a transparent benchmark. Add other rules only with versioned definitions and the same no-lookahead controls.
- Use chronological, rolling walk-forward evaluation across multiple non-overlapping periods. Keep final test periods untouched until the strategy and analysis choices are frozen.
- Use broad periods and market regimes only where the provider has genuine data. State rToken and perpetual inception/history limitations; do not synthesize nonexistent history.
- Compare against cash/flat, buy-and-hold of the same instrument, and a simple fixed exposure benchmark with matching dates and fees.
- Report return, drawdown, volatility, downside risk, turnover, trade count, win/loss distribution, exposure, benchmark-relative result, sensitivity, and uncertainty. Do not promote Sharpe or win rate without sample sizes and calculation details.
- Apply parameter sensitivity and multiple-testing controls. Keep a ledger of strategy variants evaluated so a selected winner is not presented without the selection context.
- Use separate training, validation, and untouched test sets. Include survivorship, delisting, missing-data, and stale-feed handling.
- Fingerprint data, instrument metadata, strategy code/version, parameters, cost model, and run implementation. Export a self-contained replay bundle and verify it produces identical metrics.

### Instrument-specific execution model

For **US stock perpetuals**, model the actual contract multiplier/size, ticks, fees, funding, leverage/margin requirements, mark price, liquidation mechanics, maintenance margin, session and holiday liquidity, spread, slippage, partial fills, rejected orders, and gaps. Reconcile each field to official exchange contract data.

For **rTokens**, model instrument listing/expiry and issuer/product terms, trading hours and liquidity, token/reference-share price divergence, redemption or corporate-action constraints where documented, and unavailable history. Keep product-rights information separate from stock issuer fundamentals.

### Exit criteria

- The same bundle replays to the same result from a fresh environment.
- A reviewer can reproduce headline metrics from exported inputs.
- A strategy is labeled “exploratory” until it passes preregistered out-of-sample tests across several disjoint periods and instruments.
- No marketing statement calls a strategy profitable, institutional, or alpha-producing without an independent review and a sufficiently powered test.

## Phase 4 — Make paper testing operationally credible

**Outcome:** Nightwatch and the futures paper desk produce an auditable record of what a bounded process proposed, what controls allowed or blocked, and what the simulation did.

### Work

- Standardize a paper decision journal: source snapshot, market snapshot, rule/agent version, proposed action, risk checks, approval/rejection, simulated order/fill, fees, slippage, position, and post-event reconciliation.
- Keep Nightwatch and futures ledgers separate, with explicit instrument type, unit/contract semantics, and data source.
- Add portfolio-level constraints: per-instrument and aggregate exposure, concentration, daily/weekly loss, drawdown halt, maximum concurrent positions, cool-down, scheduled windows, stale-data lock, duplicate event suppression, and owner pause.
- Use idempotency keys and atomic transactions for every scheduled decision/fill. Retries must not duplicate a paper action. Every limit and state transition must be visible to the user.
- Add replay and chaos scenarios for stale/corrected candles, exchange outage, price gaps, clock drift/DST, duplicate cron delivery, concurrency, user pause during a lease, malformed strategy output, and data source disagreement.
- Separate model proposal from deterministic risk evaluation and paper fill simulation. If model output is malformed or unavailable, do not turn it into a trade or a fake HOLD.
- Require fresh human review for any new strategy or risk configuration; make changes versioned and effective prospectively.
- Run a preregistered supervised observation period. Proposed minimum: 90 calendar days or a predefined, statistically useful count of eligible decisions spanning normal and stressed conditions, whichever better fits the data. Do not backdate observations or hide blocked decisions.

### Exit criteria

- Zero unexplained fills, duplicate actions, cross-account records, or guardrail bypasses over the observation window.
- Every paper action reconciles to the immutable request, rule version, market snapshot, and configured cost model.
- Published reports clearly state that paper results are simulated and cannot predict exchange outcomes.

## Phase 5 — Professional security, governance, and operations

**Outcome:** organizations can manage access and recover from failures; Tidelight's claims and controls withstand scrutiny from a cautious buyer.

### Security and tenancy

- Perform a current data-flow and threat model covering auth, RLS, service-role routes, org membership, API/OAuth keys, webhooks, worker secrets, operator/admin pages, and any private exchange credential path.
- Reconcile Supabase grants, RLS policies, views, RPC execution rights, and service-only tables against each route. Do not add broad policies or suppress advisors without a verified access case.
- Test tenant isolation with hostile IDs and cross-organization projects, research jobs, saved briefs, replay links, paper ledgers, support tickets, and API usage.
- Add organization lifecycle and least-privilege role design: owner, administrator, researcher, read-only reviewer, and service identity. Decide who can publish/revoke evidence, approve shared strategy versions, edit limits, export, and administer integrations.
- Define audit retention, export, tamper resistance, deletion, and legal hold policy. Include administrator changes, data exports, auth events, strategy revisions, risk checks, and notification changes.
- Complete strong account recovery, MFA/passkeys, session management, service-account rotation, email-domain abuse handling, and verified email delivery. Check that privileged status is server-authorized, not based only on a client-supplied email or role flag.
- Add dependency scanning, secret scanning, vulnerability intake, patch SLAs, and incident disclosure procedures. Commission an independent penetration test after controls stabilize.
- Consider SSO/SAML and SCIM only after real organization customers require them; design the authorization model first.

### Reliability and operations

- Define SLOs for the app, market reads, research-job acceptance/completion, worker dispatch, email delivery, webhooks, and status/history separately. Report provider availability separately from Tidelight availability.
- Use request/run correlation IDs across browser, API, queue, worker, provider, database transaction, webhook, and paper ledger. Redact tokens, source-sensitive content, account balances, and personal data from logs.
- Maintain provider-specific health, latency, quota, retry, and circuit-breaker telemetry. Show degraded dependencies honestly; never allow cached data to look live.
- Document and test migration rollback/forward-fix procedures. Use expand/contract schema changes and verify production migration state before backfills.
- Set explicit recovery objectives with the owner. Proposed initial targets for review: RPO ≤15 minutes and RTO ≤4 hours for core private research and paper records, subject to actual Supabase/Vercel plan capabilities.
- Run an isolated backup restore rehearsal, record the restore time and point, validate tenant isolation and totals, and repeat after major storage changes. Never overwrite production as a test.
- Run an incident exercise that covers deployment disablement, compromised provider credentials, stale market feeds, queue backlog, accidental duplicate paper actions, and a database restore.
- Retain the public status page as an independently reachable communication surface and test it during an app outage, not only when the app is healthy.

### Legal, data, and governance review

- Obtain legal review of the distinction between informational research, investment advice/recommendations, paper simulation, and execution in the intended US and Nigerian operating context.
- The owner reports provider-rights confirmation complete. The confirmed terms and scope are not linked in this repository snapshot; match storage, display, redistribution, commercial/API use, attribution, and retention to the actual confirmation, and do not infer broader rights. Maintain the provider/source inventory with renewal and usage limits.
- Review issuer, rToken, and perpetual contracts/terms; explain that a tokenized representation can have different rights, settlement, liquidity, and counterparty risks from the underlying share.
- Publish privacy, data-retention, deletion, AI-provider processing, and incident-disclosure practices. Identify what is sent to each model and how long it is retained.
- Establish an evidence change-control process: benchmark changes, prompt changes, strategy version changes, market data corrections, and model/provider upgrades require versioned notes and reruns of relevant evaluation.
- Pursue SOC 2 or ISO certification only after a customer need, control owner, and budget are clear. Do not describe roadmap work as certification or compliance.

## Phase 6 — Private beta and customer proof

**Outcome:** real users confirm that Tidelight makes their work faster or more reliable without changing the evidence boundary.

### Beta scope

- Invite a small set of users who follow US equities and rTokens; keep the first cohort read-only/research plus paper testing.
- Provide a guided first task using live sources and clear provider state. Avoid pre-filled “successful” simulated results that look like current production evidence.
- Measure time to first saved, source-reviewed decision record; completion rate; evidence panels opened; replay exports; paper controls used; weekly return; and support issues.
- Interview users about instrument understanding, source trust, strategy interpretation, risk controls, and what they would need before relying on the product.
- Publish a public limitations page explaining data coverage, model evaluation status, strategy assumptions, paper-versus-live differences, and current supported instruments.

### Exit criteria

- A meaningful share of beta users return for a second independent task and can distinguish source evidence from model analysis.
- No unresolved critical privacy, access, correctness, or recovery defects.
- Product claims are tied to recorded metrics and bounded by the test population.

## Phase 7 — Institutional readiness and scale

Only begin this phase after the prior proof gates hold.

- Add enterprise deployment and data controls only when customer demand and the operating model are clear: SSO/SCIM, organization-level policy, retention controls, audit export, admin analytics, and contractual support.
- Define support hours, incident severity and response targets, change notice, maintenance notice, deprecation policy, API version policy, and customer communication process.
- Complete independent security review and remediate critical/high findings with verified closure evidence.
- Establish audited financial-data/model governance: approved source registry, methodology review, change approvals, reproducibility records, and documented limitations.
- Decide whether to remain a research/paper platform or propose any real order capability. A live product requires a separate business case, legal/regulatory analysis, data rights, operational support plan, permission architecture, restricted per-user credentials, user-specific authorization, transaction confirmation, global kill switch, reconciliation, fraud monitoring, and independent end-to-end testing. Passing a sandbox test is not a production approval.
- Scale the application or extract services only when observability and ownership show a concrete operational bottleneck. Keep a modular monolith until independent scaling, tenancy, incident isolation, or deployment ownership justifies extraction.

## Near-term execution plan · refreshed 5 December 2026

The owner reports the independent benchmark labels/adjudication, source-fit review, first-time-user sessions, provider-rights confirmation, authenticated production workflows, and supervised Nightwatch observation complete. Do not rerun these completed reviews. Their detailed reports are not linked in this checkout; preserve the owner-confirmed status without inventing metrics or scope.

1. **Preserve the completed evidence gates.** The owner reports independent benchmark labels/adjudication, source-fit review, first-time-user sessions, provider-rights confirmation, authenticated production workflows, and supervised Nightwatch observation complete. Do not repeat them without a material product or scope change; retain the owner attestation and avoid inventing unlinked scores or denominators.
2. **Keep historical execution assumptions bounded.** PR #670's `alpha-backtest-v4` model is deployed and reproduces its archived mark OHLC, funding, contract sizing, public fee reference, maintenance tiers, and isolated-margin outcomes. Bitget's official instruments API supplies current terms. Its public support archive publishes some dated tier-change notices, but complete per-symbol event coverage and historical fee/contract-specification history have not been established. PR #701 deploys daily forward observations with explicit observation timestamps only; the first production capture completed with all 34 supported symbols. Do not backfill or treat observation time as effective time; preserve the v4 limitation until a complete schedule can be verified and a separately versioned model is ready.
3. **Keep Futures Paper boundaries clear.** It remains a separate learning simulator; the new Strategy Lab model does not upgrade its fill engine. Do not imply paper P&L matches exchange P&L.
4. **Polish the interface from completed user-session work.** PR #672 simplifies the first research journey. The current Mini-mode follow-up keeps explicit links to advanced workspaces in context and explains the Pro switch. Use owner-confirmed observations for targeted improvements; do not repeat sessions or add duplicate navigation/features without a documented gap.
5. Run private beta with research and paper-only controls; collect outcome evidence.

## North-star metrics and scorecard

The initial scorecard should measure trust and task completion, not trading returns alone.

| Dimension | Metric | Proposed interpretation |
|---|---|---|
| **User value** | Weekly source-reviewed decision records; 30-day repeat use; median time to first saved reviewed record | Shows whether Tidelight helps users finish a meaningful task and return. Segment by user type and workflow. |
| **Research quality** | Citation coverage, quote fidelity, unsupported-claim rate, source relevance, counter-evidence coverage, freshness | Publish raw counts/denominators from the frozen, adjudicated benchmark; separate provider errors from model errors. |
| **Instrument integrity** | Percent of supported assets with complete canonical identity, session, source timestamp, and terms metadata | Unknown/incomplete instrument metadata must block higher-confidence strategy handoffs. |
| **Quant validity** | Reproducibility rate, number of disjoint holdouts, benchmark-relative result distribution, sensitivity, realistic cost coverage | Do not optimize to headline return. Include every evaluated strategy variant and negative periods. |
| **Paper safety** | Duplicate action rate, stale-data block rate, unexplained-fill count, guardrail breach count, manual pause response | Target zero unexplained fills and zero guardrail bypasses; review every anomaly. |
| **Reliability** | SLO attainment by service, queue age, completion latency, provider error budget, recovery drill RTO/RPO | Report Tidelight-controlled and provider-controlled components separately. |
| **Security** | Critical/high open findings, access review completion, cross-tenant denial tests, credential/audit coverage | No critical open findings at beta; no raw secrets in browser or logs. |
| **Operations** | Time to acknowledge/mitigate incidents, successful restore drills, status communication latency | A status page must stay usable when product routes are degraded. |

All thresholds in this table are targets to agree and measure; none are current achievements unless supported by dated evidence.

## Deliberately defer

- Automated live execution, leveraged agentic trading, copy trading, or model-controlled user accounts.
- “AI alpha,” win-rate, profit, or institutional-readiness claims.
- Public data redistribution beyond the scope confirmed by the owner and applicable provider terms.
- More top-level features, social growth loops, or cosmetic dashboards before the core workflow passes usability and evidence gates.
- SSO/SCIM, SOC 2/ISO certification, and service decomposition without customer demand and an accountable operating owner.
- Inferred uptime, fabricated backfill, or model-generated historical results presented as observed facts.

## Approved build policy · 17 November 2026

The product owner approved this direction as a whole. These choices resolve product-policy questions; they do not replace outside evidence or make a legal, vendor, or security review complete.

- **Audience and product:** optimize the primary workflow for self-directed US equity and Reality-token researchers. Keep Developers as a separate secondary lane. Tidelight remains a research, historical-replay, and paper-testing product; live order execution stays disabled.
- **Navigation:** work toward Discover, Research, Strategy Lab, Paper Desk, and Developers while keeping current URLs. The owner reports first-time-user sessions complete; retain the proposed five-user/four-task-success threshold as a future change-review protocol, not a pending session request.
- **Instrument identity:** use provider-catalog-confirmed instruments; keep shares, Reality tokens, and stock perpetuals distinct. Use verified SEC CIKs for stable issuer IDs, preserve tickers as distinct instruments, treat confirmed ETFs as equity instruments with fund issuer type, and do not infer unsupported contract symbols. Keep existing persisted kinds and avoid a duplicate identity table.
- **Evidence:** the owner reports independent label passes and adjudication on the frozen set complete. Do not repeat solely because the detailed report is absent here; expand and freeze a separate set only after a material model/provider/source change. Proposed release targets remain 98% quote fidelity, 95% citation coverage, under 2% unsupported/not-established claims, and 80% counter-evidence coverage where qualifying evidence exists. Report denominators; these are targets, not current results.
- **Provider rights and commerce:** the owner reports provider-rights confirmation complete. Keep each use within the confirmed scope; retain the existing owner-authorized read-only market path. Billing and credits still require actual cost and payment inputs.
- **Strategy and paper:** retain exploratory labels until independent out-of-sample evidence supports stronger claims. Keep paper testing opt-in. The owner reports the supervised observation complete; keep its original preregistration and reconciliation as the audit record when available, and do not restart the period. Live execution stays off.
- **Operations and beta:** target RPO ≤15 minutes and RTO ≤4 hours subject to hosting-plan capability; prove recovery in isolation. Do not advertise a support SLA before an accountable owner and coverage exist. Begin beta with a small invited cohort and research/paper scope after evidence, usability, recovery, and security gates pass.
- **Privacy:** minimize stored data; never use private research or customer records for model training without explicit opt-in.

The build proceeds in dependency order through small, reviewable PRs. For each PR, complete one review pass, address its findings, and merge when checks and comments are clear; do not repeatedly trigger review bots. The six owner-confirmed gates above are complete for current planning; proposed evaluation thresholds, rights scope, and distinct operational follow-ups still require precise evidence before making claims outside their confirmed bounds.

## Source of truth and related records

- [`docs/TIC_IMPLEMENTATION.md`](TIC_IMPLEMENTATION.md) — TIC architecture, production routes, migration and deployment evidence; some entries are historical and must be reconciled with current platform state.
- [`docs/CODEX_HANDOFF.md`](CODEX_HANDOFF.md) — session continuation notes. Use the latest **Current verified continuation point**. Older “current” sections in that file are historical.
- [`docs/NEXT_BUILD_MILESTONES.md`](NEXT_BUILD_MILESTONES.md), [`docs/planning/PROJECT_PLAN.md`](planning/PROJECT_PLAN.md), [`docs/HACKATHON_PRODUCT_PLAN.md`](HACKATHON_PRODUCT_PLAN.md), and [`docs/zh-CN/PRODUCT_EVOLUTION_ROADMAP.md`](zh-CN/PRODUCT_EVOLUTION_ROADMAP.md) — historical plans. They are not a second roadmap.
- [`docs/RESEARCH_EVALUATION_PROTOCOL.md`](RESEARCH_EVALUATION_PROTOCOL.md) — frozen research benchmark and reviewer methodology.
- [`docs/NIGHTWATCH_OBSERVATION_PROTOCOL.md`](NIGHTWATCH_OBSERVATION_PROTOCOL.md) — preregistration, eligibility, denominator, and exit rules for the supervised paper observation.
- [`docs/benchmarks/research-benchmark-capture-log-2026-10-24.md`](benchmarks/research-benchmark-capture-log-2026-10-24.md) — ten observed production captures; explicitly not scored.
- [`docs/STRATEGY_VALIDATION_2026-10-05.md`](STRATEGY_VALIDATION_2026-10-05.md) — dated negative baseline diagnostic and candle fingerprints.
- [`docs/AI_TRADING_BUILD_2026-10-08.md`](AI_TRADING_BUILD_2026-10-08.md) — market-specific strategy, paper, and live-order boundaries.
- [`docs/EVIDENCE_AND_RUNTIME_RELIABILITY.md`](EVIDENCE_AND_RUNTIME_RELIABILITY.md) — production evidence, operational findings, and reliability workflow.
- [`docs/OPERATIONS_RUNBOOK.md`](OPERATIONS_RUNBOOK.md) — deployment, status, worker, incident, and recovery procedures.

Update this roadmap only when repository code, production state, evaluation records, or independently reviewed policy changes. A completed implementation is not a completed product gate until its evidence is recorded.
