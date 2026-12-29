# Changelog

Notable changes by release, newest first. Each release is a git tag (`18.0.0`) with a GitHub release of the same notes.
Entries describe what the code does in that release, so a reader can check them against the tree; the PR that made each
change is in brackets. A change that is merged but not yet released goes under **Unreleased**.

## Unreleased

Nothing yet.

## 18.0.0 — 2026-12-29

A major release. The **Daily kit** is new: it tracks every ticket's progress, blockers, errors and struggles and prepares
the stand-up, review prep, sprint demo and release notes — from the board at once, or written up in detail by the AI. The
AI gets a house guide, a next step on every card, a QA test plan in the PR report and a current, cheaper cloud model list.
**Settings** is now **Preferences**, Completed is **Shipped** and Next Sprint is **Up next**; the board takes one flow
gradient from its own lanes, follows the browser's text size, answers on press and closes instantly on Esc. The local API
answers with honest status codes and machine-readable error codes. 14 pull requests (#107–#120).

### Upgrading from 17.x

- **API clients:** a refused move is now **409** (`move_blocked`, `move_in_progress`) and a Jira failure **502**
  (`upstream_error`) instead of 200; a known `/api/*` path asked with the wrong method is **405** with an `Allow` header
  (was 404); **429** and **503** send `Retry-After`. Every error body carries a `code` next to `error` — branch on it, not
  on the wording. The board itself needs no change. See [API.md](API.md).
- **Cloud models:** retired and unapproved models are gone from `ai-intern/cloud-models.json`. A job whose saved model is
  no longer listed stops with "Pick a listed model in Preferences." — open Preferences → AI and choose one again.
- **Names:** Settings is **Preferences** (Export now writes `jira-board-preferences.json`; Import still reads the old
  `jira-board-settings.json`), Completed is **Shipped**, Next Sprint is **Up next**. Saved choices, `/api/settings` and the
  `jb-settings` browser key are unchanged — nothing has to be set again.
- **Daily kit write-ups:** the prompts are new, so a write-up made before the upgrade keeps its old, short form until you
  press **Write again with AI**.
- **Deploy:** redeploy with `bash scripts/start-jira-board.sh` from the checkout that holds your `setup/.env` and data; both
  containers rebuild (the AI-Intern image carries the new prompts and model list).

### Daily kit — new

- **The Daily kit: stand-up, review prep, sprint demo and release notes.** A header button (Preferences → Features → Daily
  kit) opens four kits built from the board (`src/lib/digest.ts`): what moved since the last working day, today's focus and
  blockers; open PRs to merge, fix or chase and Done-gate gaps; what the sprint finished and what to show; release notes for
  this sprint / 14 / 30 days. They show at once — no AI, demo mode and `file://` included. **Write with AI** posts the same
  facts to the AI intern (`POST /api/digests` → a `digest` job, one per kind) which writes them up with the house guide and
  `ai-intern/prompts/digest-<kind>.md`, scrubbed like a brief, into `jira-intern/digests/<kind>.json` (git- and
  docker-ignored); the panel polls, cross-fades the write-up in, and **Copy** puts either version on the clipboard. (#117)
- **Tracker: every ticket's story, from the board's own data.** The kit opens on a new first tab, **Tracker**: a card per
  ticket with the To Do → Done track and where it stopped (a stopped ticket's segment turns rose), working days in its lane,
  how often it went back a lane, how many sprints it was carried over — then what is in its way, most serious first:
  **blockers** (Blocked / On Hold, an open "is blocked by" link, a recent comment saying it is waiting), **errors** (a failing
  Jenkins build and its stage, a Dynatrace failure with where it starts and its top message, an open Checkmarx finding, a
  comment reporting an error or naming an exception), **struggles** (went back a lane, past the usual working days for its
  lane — In Progress 5, In Review 3, QA 3 — carried over, quiet for 4 working days), **questions** (from comments and the
  brief's open questions) and **review** needs. Comments are read from the last two weeks and classified by fixed, bounded
  word lists, sentence by sentence — no AI (`src/lib/pulse.ts`, pure, with hostile-input speed tests). The fetch's own event
  rows ("New comment (2)", "Assigned", "Refreshed") are no longer counted as lane changes. (#119)
- **A pulse strip and a badge.** Six numbers sit above the tabs — in flight, blocked, errors, struggling, reviews, done — each
  a shortcut to the tracker filtered to it (press again to clear). The header's kit button is icon-only (a three-ticket glyph
  in the lane colours on a lane-gradient rim) with a rose badge counting your own tickets that are blocked or failing. (#119)
- **Connected tickets stay together; QA tickets never top the list.** A ticket's sub-tasks (also those only nested under
  it), its QA ticket and the tickets it links to on the board (never the epic) sit indented under it as one thread,
  "Connected · n tickets", so one update covers one piece of work. Threads are grouped blocked → at risk → on track → not
  started → done by **your own** tickets: a QA ticket (raised for QA to work on) rides with the ticket it tests, carries a QA
  tag, never ranks the list and never counts in the strip or the badge; QA tickets with no ticket of yours on the board sit
  last under **QA tickets**. The stand-up lists QA tickets after your own, marked as QA. Only the kit is reorganised — the
  board's lanes and cards are unchanged. (#119)
- **One wide card per row, nothing cut, and talking points.** Every card spans the panel and is as tall as its content:
  titles, comments, Dynatrace messages and next steps in full (the board card's own next step stays one line). A card opens
  and closes from its title or chevron, done tickets start closed, and **Expand all / Collapse all** sits by the filters;
  closed, a card is one line with chips counting what is in its way. Open, it shows **What is going on** (every signal, the
  dated history, the latest comments with author and date) next to **Talking points** — where it stands and for how long,
  each blocker, error, struggle, question and review need, what is ready, a point per connected ticket on the lead, and the
  next step — with **Copy** for the list. A very wide card gives its comments a column of their own. Jira mentions
  (`[~accountid:…]` → @someone) and wiki markup (images, `[text|link]`, `{{code}}`) read as text. (#119)
- **A wider window, and the AI write-up as a card.** The panel takes 88% of a desktop screen (at most 92rem, so the board
  still shows on both sides and it widens with the text size). The AI write-up is a card the panel's width, headed
  "AI write-up · <kit>", its text in two columns when wide — no longer a narrow column floating in the middle. (#119)
- **Detailed AI write-ups, ready to say on a call.** The board now sends each ticket's notes once — the Tracker card's
  talking points, the latest comments no point already quotes, and the acceptance criteria of work to demo or release
  (`digest.ts::notesFor`) — trimmed in steps to fit 46,000 bytes (`AI_FACTS_BUDGET`, under the server's 64 KB request limit),
  always keeping each ticket's next step; on a board too big for the tightest step, blocked and at-risk tickets keep their
  notes first. Every prompt asks for each ticket in 2–4 spoken sentences (what happened, what is in its way, who said what,
  what is next), every ticket covered: the stand-up as Yesterday / Today / Blockers / Watch out / Asks lists (200–600 words,
  was 60–140), the tracker with every ticket (no "at most 6"), review prep with what reviewers asked, the demo with the steps
  to show, release notes with detail from the acceptance criteria. A write-up may link only to addresses in the board's own
  lines — a link pasted into a Jira comment is unwrapped, its text kept. The worker puts up to 80,000 characters of facts in
  the prompt, and a test ties the three limits together. (#120)

### AI

- **A house guide for the AI, and a next step on every card.** `ai-intern/prompts/house-guide.md` tells every AI task how this
  board works — lanes, move gates, required approvals, QA tickets, sub-task and epic rules, what Jenkins / Checkmarx / Dynatrace
  evidence means, how to write and the untrusted-data rule — with the board's own settings filled in; the worker puts it
  before every prompt and re-reads it on change. Briefs gain stage guidance for QA In Progress and Next Sprint and must end
  with one concrete `Next step:` (≤ 20 words, naming the PR / ticket / build). The worker stores it as `aiNextStep`, every
  writer carries it forward, and the board shows it under each card's title (Preferences → **Next step on cards**); older
  briefs' Next step bullets show too, with no regeneration. (#117)
- **The PR report tells QA what to test and how to roll back.** The enrichment prompt (after the house guide) asks for a
  `testPlan` — up to 8 checks, one per acceptance criterion, one per risky file or risk on its failure path, and a regression
  check, each with *how* (the real endpoint, screen, config or environment) and *what it covers* — and a `rollback`: revert
  PR #N with its migration / config, a flag, a redeploy, or "unknown" with the reason. They land in the AI assessment tab as a
  **QA test plan** table and the Deployment card's Rollback row (it always said "unknown" before); the PDF deck gives the
  plan its own slide, "N checks for QA". The demo report DEMO-230 shows one. (#117)
- **28 cloud models, each saying what it is good for.** Every current model on Cursor's page with US data residency is offered
  (17 through Cursor), plus 6 with an Anthropic key and 5 with a Gemini key — from $0.40 to $40 per 1M output. Each entry carries
  `goodFor` / `watchOut`: one line on what it does well on this board's jobs (briefs, PR reports, test plans, stand-ups, release
  notes) and one on where it falls short. Preferences shows them under the dropdown and in each option's tooltip; the guide's
  price tables show them under the model's name. A test requires both lines on every shipped model. (#117)
- **More cheap cloud models, priced from Cursor's page, and roomier levels.** `cursor-prices.json` is now Cursor's Models &
  pricing page as published (63 rows: the included pool, current third-party models and its "Older models", with US data
  residency). The offered list is cheapest-first: **Low** Claude Haiku 5.5, GPT-6 Luna, Gemini 3.1 Flash-Lite (Gemini key) ·
  **Moderate** Composer 2.5, Gemini 3.8 Flash ($3.75), GPT-6.1 Terra · **High** Grok 4.7, Claude Sonnet 5.6, GPT-6.2 Sol ·
  **Max** Claude Opus 5.6, Gemini 4 Argon and Cursor's **Auto** router (no fixed price, so Max only). Claude 5.6 and GPT-6.2 Sol
  replace 5.5 / 6.1 Sol in Cursor at the same price. **High** now allows up to $10 (was under $10) and the costly line moved
  from $10 to $15, so Sonnet and Sol run at High with their effort choices; only the $20 models are ⚠ costly. (#108)
- **A current, approved cloud model list with today's prices.** `ai-intern/cloud-models.json` now offers, through Cursor:
  Composer 2.5 and Grok 4.7 (Cursor's included pool), Claude Haiku / Sonnet / Opus 5.5, GPT-6 Luna, GPT-6.1 Terra / Sol and
  Gemini 3.8 Flash / 4 Argon; with an Anthropic key, Claude Haiku / Sonnet / Opus 5.5; with a Gemini key, Gemini 3.8 Flash
  and 4 Argon. Gone: retired or superseded models (Claude Haiku 4.5, GPT-5.4 Mini, GPT-5.6 Luna / Terra, Gemini 2.5–3.7
  Flash and 3.1 Pro, Grok 4.6) and models outside the company's approved list (GLM 5.3 / 5.3 Flash, Kimi K2.7 Code, Muse
  Spark 1.3). Each row says how it is billed (included pool, or API list price + Cursor's token rate) and any price
  caveat. `cursor-prices.json` gains the new models at list price, marked until they are re-read from Cursor's page. (#108)
- **Preferences no longer says a working Cursor key is missing.** The AI list waited on Cursor's catalog (a 30 s call made on
  every list fetch, only when the key is present) while the browser gave up after 8 s, and the dialog read the unanswered
  request as "CURSOR_API_KEY missing" — the key dialog's Test, meanwhile, passed. The worker now keeps the catalog (10 min;
  2 min after a failure; 6 s timeout), the browser waits 20 s for this one request, and a list that cannot be loaded says
  "Model list not loaded — <reason>" with a **Retry**; only the worker's own answer can say a key is missing. (#110)

### Board, look and feel

- **Settings is now Preferences.** The header button, its tooltip and the window's title say **Preferences**, as do the
  notices, the server's and the AI intern's messages that point there, the deploy script's output, the help guide and the
  docs. Export now downloads `jira-board-preferences.json`; Import still reads any earlier `jira-board-settings.json`. Saved
  choices, the `/api/settings` route and `jb-settings` are unchanged, so nothing has to be set again. (#107)
- **A fresher voice, and confetti for Done.** The gold trophy chip and the archive it opens are now **Shipped** (with its
  Preferences switch, tooltips and toasts); the Next Sprint space is **Up next** (in the move reasons too, on the board
  and in `transition.py`). The intern's toasts say "Your intern's on it — the board updates when it's done.", "Intern's
  taking its sweet time — reload when it's done." and "Lost the server — is it still running?". The error card opens
  "Well, that broke. Here's what happened:", the empty board says "All clear. Go touch grass." (before the first fetch:
  "Nothing here yet — let's fix that"), the search boxes say "Search anything…", and the toast setting reads "Toasts stay
  for". A card dropped into **Done** pops a small confetti burst where it lands (`lib/confetti.ts`): Web Animations on
  transform and opacity only, never on a refused drop, and none at all with Motion & animations off or reduced motion. (#109)
- **Dropped cards follow later Jira moves.** A drag-and-drop pin kept overriding a card's column whenever the dump's column
  disagreed with the drop target — even after the dump had caught up and someone else in Jira later moved the ticket on
  (for example QA closing a Ready for QA ticket to Done, leaving the drawer saying Done while the card stayed in Ready for
  QA). Once the dump reaches the dropped target (or reloads with a newer state after the move's refresh finishes), the
  pin's override retires and drops when the ticket leaves that column (`useTicketMoves.ts`, `useInternJobs.ts`). (#111)
- **One gradient, from the board's own lanes.** The logo, Refresh, Preferences → Save, the empty and error screens' buttons
  and the footer badge used the stock dusty indigo → blue (and four near-copies of it); they now share **flow** (`lib/brand.ts`):
  a vivid sweep through the lanes In Progress blue → In Review purple → Up next pink, with a two-colour glow (blue left, pink
  right) and a 1px top light; on hover the button warms into purple → pink and the glow deepens (`.jb-flow-btn`). A white
  label stays at AA on every stop, at rest and on hover (the old blue end was 3.7:1 under "Run the intern" and "Reload the board"). The
  page glow takes the same hues; Rebuild Shipped uses the
  Done green (its white icon was 2:1). The all-clear board shows a white trophy instead of 🎉, and its lines are about this
  board (lanes, the intern, Shipped, Raised) instead of 48 stock jokes each ending in an emoji. The footer badge loses its ✦. (#112)
- **Text follows your browser's text size.** Every font size on the board was fixed in px, so raising the browser's default
  font size (Chrome / Edge: Settings → Appearance → Font size) changed nothing — only page zoom did. Font sizes and line
  heights are now rem (the same sizes at the default 16px), ticket descriptions and briefs included. The fixed columns that
  hold text — the Shipped and Raised rails (date, env, assignee, status), their key and points columns, the taken pills and
  the Refresh button — widen with it; at Large / Very large (125% / 150%) the px versions spilled over their neighbours or
  cut the label off. The PDF report keeps its print sizes. `src/tests/dynamicType.test.ts` fails on a px text size outside it. (#113)
- **An Apple-design pass (response, springs, type).** Every plain button now answers the instant it is pressed — an immediate
  dim, no transition (framer buttons already shrink) — and taps skip the double-tap-to-zoom wait (`touch-action:
  manipulation`); cards are left out, a press there starts a drag. The Raised view's refresh icon settles on the `PRESS`
  token instead of a hand-tuned spring that wobbled with no momentum behind it, and a folding lane's label fades on
  `EASE_OUT` instead of the library default. The UI font is the platform's own (SF Pro, Segoe UI) with optical sizing:
  `'Inter'` led the stack but was never loaded, so the board rendered in Inter only where it happened to be installed. (#115)
- **An animate-skill pass.** Esc now closes the drawer stack, Shipped, Raised, Preferences, API keys, the PR report and the
  menus instantly — a key is a command, not a gesture (`motionPolicy.installKeyboardInstantClose`: Motion skips the two
  frames in which the close starts, then the Motion & animations setting is restored); a click on ✕ or a drag still
  animates. New `LIFT` / `PRESSED` tokens replace the hand-written hover / press values; the drawer's refresh icon pressed to
  0.9, now `PRESSED`. Every token stays on motion's shorthands: a `transform` string is animated back to `none` by zeroing it
  (`scale(0)`), which made hovered header buttons vanish — tried, reverted, and pinned in `motion.test.ts`.
  Card hover tints settle in 0.3–0.45 s (were 0.55–0.9 s, which left a trail of lit cards), the toast restack in 0.28 s.
  The 2px raise and the gold pill's lift are pointer-only (a tap left them stuck up; keyboard focus keeps the outline,
  without moving). The status pulse and the model-download bar use the strong curves. `tests/test_styles.py` now enforces
  the stylesheet half of the never-ship rules — vitest reads `.css` as empty, so `motion.test.ts` never checked it. (#115)

### API

- **API: honest status codes, machine-readable errors.** Every error body now carries a `code` next to its `error` text
  (`not_found`, `conflict`, `too_many_requests` … — `server/http.mjs::ERROR_CODES`), so a client branches on the code, not
  the wording. A refused move answers **409** (`move_blocked`, or `move_in_progress` when the ticket is already moving)
  and a Jira failure **502** (`upstream_error`) instead of 200 for everything; the board reads the verdict body as before.
  A known `/api/*` path asked with the wrong method is **405** with an `Allow` header (was 404); **429** and **503**
  send `Retry-After`. `move-ticket` is now documented in `docs/API.md` and the `serve.mjs` header, with the design
  decisions this loopback API deliberately keeps (verb action routes, no `/v1/`, no pagination, no auth tiers). (#114)

### Setup, deploy and the help guide

- **The Setup & Deployment Guide, checked against the code and restyled.** Every page of `help/` was re-verified: the
  quick start now deploys before it asks for the token (the key button exists only once the board runs); Node 22.12+ and
  Python 3.11+ (were 20 / 3.9); a Jira token is not read-only (a drag writes to Jira); `brew install --cask docker-desktop`,
  the nvm load line, `npm ci` before the host build, `docker build -f docker/Dockerfile`; the AI-Intern / AI-Ollama names,
  `./jira-intern/models` instead of the old volume, no "None" AI level or effort dropdown, Dynatrace's 6 h empty-answer
  cache, the missing `jb-ac:<KEY>` browser-storage row. New: deploying from another folder (keys are never copied), where
  to look first (each refresh exit code and its message), company certificates, updating. The same facts were fixed in
  `docs/` (DEPLOYMENT, SETUP, SECURITY, RUNTIME, AI-PIPELINE, OVERVIEW) and the README. The guide wears the board's flow
  gradient, its muted text and links read at AA (were 3.5:1 / 3.25:1), it uses the platform font, and its hover lifts are
  pointer-only. The costly-model text says $15 everywhere (Max level, the ⚠ label, the guide's price fallback). (#116)
- **Fixes found by the help-guide audit.** A Cloud-only setup (the Atlassian Cloud key — token + email — and a
  `*.atlassian.net` Site URL or Jira Base URL, which is what `_config.jira_cloud` fetches with) no longer gets the amber
  "required key missing" dot and "Add API keys first", and the key dialog shows Jira as "Using Cloud" instead of
  "Required" (`apiKeys.ts::requirementMet`). A local model marked host / Metal now downloads where the jobs run —
  Preferences → AI → Host Ollama · Metal decides both — instead of to Ollama.app with that box unticked (where nothing asked
  for it and it stayed "not downloaded"); the Download button says where it goes, and a host-sized model with the box
  unticked says so in the note. `start-jira-board.sh` no longer tells a Linux or Windows user with Docker stopped that
  "Docker Desktop is not installed": Linux gets `systemctl start docker` (or the docker-group fix when the socket refuses
  them), WSL and Git Bash are told to start Docker Desktop, and a missing `docker` says to install it; macOS still starts
  Docker Desktop itself. Log lines and comments say AI-Intern and Preferences (not JIRA-AI-Intern / Settings),
  and the help guide (pages 04, 06, 09, 11) describes the fixed behaviour. (#118)

### Verified

- 1,012 Python tests · 887 Vitest tests in 67 files · 4 production artifact contracts · 8 Chromium UI / flow / accessibility
  tests (CI)
- Coverage 77.5% statements · 67.4% branches · 75.4% functions · 79.4% lines (floors 72 / 62 / 70 / 75)
- CI green on every merged pull request; the Docker image builds from the host-built `dist/`

## Up to 17.2.0

Released as 17.2.0 and earlier — see the GitHub releases for the version each change shipped in.

- **Linked tickets show their current status.** A link stores the linked ticket's status from when the ticket holding it
  was last fetched, and Jira does not bump a ticket when a linked one moves. So a story untouched for days went on listing
  its linked task as "To Do" after the task had started. When the board loads the dump (`data.ts::withCurrentLinks`),
  each link to a ticket the dump also has as a board card, nested sub-task or Raised row takes that row's status, in the
  drawer, Raised and the move rules. Links to tickets the dump does not have keep the stored status.
- **⌥-drop moves at once.** Holding ⌥ while dropping on a PR / QA gate now moves the ticket straight away (`mode:
  'force'`), with Undo in the notification. The second "Move … anyway?" notification is gone. A drop without ⌥ still
  refuses with a *Move anyway* button, and the lane is still never forcible.
- **Parents and sub-tickets sit together.** In every column and space, a parent and its sub-tickets are grouped, with the
  parent first and its sub-tickets right under it (`boardView.ts::groupFamilies`). The family sits where its highest card
  would, so it is never split around other cards. Sub-tickets whose parent is in another column (or not on the board) still
  group together, under a one-line "↳ Sub-tickets of KEY" caption. The sub-tickets sit a step in, on a faint rail in the
  lane's colour (`board/CardList.tsx`). Each family is one wrapper that moves and leaves like a card, so a card never
  remounts when a sub-ticket joins or leaves its parent's column.
- **Completed lists completed tickets only.** Tickets taken from you are hidden by default and the subtitle says
  "N taken from you (hidden)". The **Taken from you** chip, off by default and last in the filter row, switches the list to just them; the
  chips it opens follow it at the end. Chip counts
  and "N of M" count the list you are looking at.
- **A tighter Completed filter bar.** Search, the Merged / Declined PR chips, the project chips and the view buttons share
  one row; issue types and Taken from you sit in the second. "With a PR" is gone (it duplicated Merged), and a chip that
  matches no row or every row is not drawn unless selected.
- **The QA lane is "Ready for QA", like the Jira board.** The lane's own space (QA tickets waiting to be tested) is now
  titled **Ready for QA**, beside **QA In Progress**, in the lane title, rail, drop zones, move notices and the refusals
  `transition.py` sends back (`columns.ts` label, `LANE_NAMES` / `LABELS` on both sides). Drops still go to Jira's
  "Ready for QA" and "QA In Progress" statuses first.
- **Jira on Atlassian Cloud.** With the Atlassian Cloud key (`ATLASSIAN_TOKEN` + `ATLASSIAN_EMAIL`) and a `*.atlassian.net`
  site (`ATLASSIAN_SITE_URL`, else a Cloud `JIRA_URL` / `endpoints.jiraBase`), every fetch, refresh and move talks to Jira
  Cloud with Basic auth instead of the on-prem Jira, and Confluence links are recognised at the site's `/wiki`. Searches use
  `/rest/api/2/search/jql` with `nextPageToken` (Cloud answers the old `/search` with 410 Gone). Sprint, epic link, story
  points and acceptance criteria are read through the site's own field ids, looked up once per run (`_jira.field_ids`).
  On Cloud a story's `parent` is its epic, so only a real sub-task (`issuetype.subtask`) nests under a parent, is judged
  against a parent's code, or is left out of Raised by me (`_jira.is_subtask` / `subtask_parent`) — a QA sub-task created on
  Cloud now shows under its story and as its own card. Without the Cloud key the on-prem path is unchanged.
- **A refresh marks the card it just changed.** A dot in the card's column colour, with one soft ring, appears beside the key of a ticket whose update changed, including one that moved to another lane. It goes after 4 seconds and never shows on the first load.
- **Lanes wear their own colour.** Each lane title is a ribbon in that lane's colour with a filled gradient count, the lane washes in its colour from the top, and the sprint progress bar is a gradient. Glass, the gold Completed pill, card colours and the hover lift stay.
- **Coloured labels clear AA in light and dark.** Coloured text goes through `readable()` — the colour mixed toward the ink just far enough in the light theme, unchanged in dark. A filled badge goes through `fillFor()`: a strong colour a touch deeper with white text, a bright one kept bright with near-black text. The muted grey is `#5f6b82`. Refresh and Save keep their colours a step deeper.

- **The data switch is a demo-mode tool.** The Demo board / Dev sample / Worst case /
  Empty / One / 400 cards switch shows only while Settings → Demo mode is on, and the board ignores a leftover `?data=`
  while demo mode is off (the switch that clears it is hidden then). "Demo board" is demo mode's own sample board; "Dev
  sample" is `src/fixtures.ts`. It is available in both the built app and `npm run dev`.
- **Every build is tested, and every run leaves a report.** `npm run build` now enforces a matching test change, runs the
  Python and Vitest suites, type-checks and bundles, then checks the shipped artifact. `npm run verify` adds coverage and
  Chromium UI/flow/axe tests. CI runs the same gates before its Docker smoke build and uploads `test-results/` plus
  coverage. The local HTML/JSON dashboard records totals, pass/fail/skip/flaky rate and duration for the current workspace
  revision only; browser failures retain a trace, screenshot and video. Changed TypeScript files get hook-order/dependency
  lint. The permanent Demo regression suites live under `src/tests/demo/`, `tests/production/` and `tests/e2e/`.

- **Progress fills and spinners stay smooth while the board is busy.** The refresh button, the archive menu, the model
  download bar and a ticket's checklist bar animated `left` / `width`, which re-lays-out every frame — and the first two run
  while a fetch keeps the page busy. They now move with `scaleX` / `translateX`, and the Settings switch knob with
  `translateX`. Spinners (refresh, build chips, "syncing", the report spark) animate a `transform` string, so they leave the
  main thread. The fills share one token, `FILL` in `src/lib/motion.ts` (a 0.3 s spring, no bounce), instead of two
  hand-tuned springs; the report spark, the archive pulse and the status pipeline use the board's own curves instead of the
  built-in `easeInOut` / `easeOut`, and the pipeline fill is 0.3 s instead of 0.5 s.

- **Cards hold up with real-world worst-case data, from 60% to 140% browser zoom.** Every Jenkins environment's chip
  shows (the row wraps), so a failed Production build is never hidden past the card edge. A long key (10-letter project,
  6-digit number) keeps its points tag, which moves under the key instead of being clipped or painted over the age; on a
  slim card the key tightens and the Done trophy yields. Type icons no longer squash. A title with one long unbroken word
  wraps and ends with an ellipsis, and a hyphen-only branch name wraps after its hyphens (never inside the ticket key).
  A ticket with no priority shows none instead of Medium. Approvals read "2/2 +3", not "5/2+3". The Blocked chip counts
  its On Hold space, so the chips add up to All. Counts have thousands separators ("1,284"). The header's controls wrap
  instead of running off a narrow window.
- **Fewer decorative tells.** The board title and the Completed / Raised headings are solid colour, not gradient text;
  the empty states use the board's SVG icons instead of emoji; the error toast's icon is a plain glyph like the others.
- **Worst-case data behind a toggle.** Demo mode shows a Live / Demo data / Worst case / Empty / One / 400 cards
  switch at the bottom of the board (`?data=…`, `src/lib/devData.ts`, fixtures in `src/fixtures.worstCase.ts`). Each
  fixture keeps its own in-memory archive set, so `jb-archived` is never touched.

- **Board shell: the colours stay, and Completed stays the large gold control.** Raised and Taken from you are a step smaller. Completed keeps the larger gold type and trophy, on a shorter pill, and its glow is no longer cut off along the lane titles. Hover lifts a control and draws a thin outline in that control's own colour; the gold pill also shows a reflection. Focus is a neutral ring, including inside the search boxes. On a Completed row the reason pill and the worked / never-worked pill share fixed widths, so they line up down the list. Settings sections sit closer together, with Tools (Reset, Export, Import, Help) above AI. Reset and Import change the draft; Save still commits it. Export downloads that draft as `jira-board-settings.json`. The summary tiles on Completed and Raised are one read-only strip. The header and footer sit closer to the window edge; the chips and lanes keep a little more inset.
- **Taken from you: pills you can see, worked-on vs never-worked, and a pointer on the board.** Each taken row now carries two
  pills in its title line — why it left you, and "You worked on it" (solid green) or "No work of yours" (hollow, dashed, grey)
  — and its frame follows (orange-tinted solid vs plain dashed), so the two kinds read apart without opening anything. The
  filter splits the same way, and a "Taken from you N" chip beside the Completed button opens Completed already filtered. The
  rows are created by the archive rebuild (Update completed), not by Refresh.
- **Deploying from a new folder no longer brings the board up empty.** The data (and `setup/.env`) follow the deploy folder, and
  a git worktree or fresh clone has neither — so the board showed nothing and every refresh ended in "Intern finished with
  errors (tooling missing)". `start-jira-board.sh` now carries the board's data across from where the running board read it (else
  the main checkout) before it removes the old containers — only into a checkout with no `data.json`, never overwriting, never
  locks or logs, and never your API keys (it prints the one `cp` for those). A missing Jira token with no dump now exits 2, so the
  board says "Add the Jira token with the key button" instead of "tooling missing".
- **Drawer header: organised status banners.** The pills are read-only summaries (no link, no press), in four groups —
  state (status · PR), ticket (priority · type), related work (sub-tasks done · QA state, coloured by progress) and release
  (fix versions) — as wide as their content but sharing one height, padding and icon slot (priority lost its tile so the left
  edges line up). Contrast is at least 4.5:1 on every pill (white text on a filled pill had been 2:1 for Done / open PR;
  "Medium" was 2.5:1). The PR readiness and AI banners now share one frame and colour code (`ticket/Banner.tsx`).
  Section icons now take the colour of what the section is instead of the ticket's column colour, and Pull request
  has its own PR glyph instead of the branch icon.
- **Completed: Taken from you.** A ticket assigned to you and then un-assigned for another team, given to someone else,
  called off, or whose PR was declined, now shows in Completed with the reason, who moved it and when, the comment
  written then, and the work you had put in — instead of vanishing (an open one left the board the day it was
  un-assigned, and the archive kept only closed tickets). Filter by **Taken from you** and by reason; these are never
  counted as done. The normal QA hand-off is not "taken". `jira-intern/taken.py` decides from the changelog (people by
  user key, read from `/rest/api/2/myself`), the resolution (now fetched), PRs and comments; sub-tickets you raised are
  nested under their parent. Also: `tests/test_archive.py` no longer calls Jira (it refreshed raised[] for real).
- **Move notifications are reliable, and Undo stays long enough to press.** Every move's notification has its Undo, and a
  refused one its Move anyway — and those now come first: they never wait behind progress notices (the refresh a move
  starts no longer posts "Fetching… / updated" toasts at all unless it fails), they push out the oldest plain notification
  when the stack is full, and they stay twice your "Close after" time, at least 12 s (before: a fixed 8 s, shorter than
  the default). Plain notifications follow the Settings time exactly. Nothing closes while the pointer is on the
  notifications or while the tab is in the background; the clock picks up where it stopped.
- **Drop notes are one short line, and say "move anyway", not "force".** "No pull request raised; no QA ticket raised" is
  now "No PR and QA ticket found"; "#412 still open (merge or decline it)" is "#412 still open"; "No pull request raised yet"
  is "No PR yet" — every note fits one line of the narrowest lane. The full sentence is still the tooltip. A note that can
  be overridden no longer shows "⌥ + drop to force" on every lane: the lane under the pointer says "Hold ⌥ to move anyway",
  and "Release to move anyway" once ⌥ is down. The confirmation and its button say "Move … anyway?" / "Move anyway".
- **Sticky board header and lane titles.** With full lanes you scroll the BOARD, not the page: the header, the demo banner
  and the filter chips stay where they are, and each lane's title stays pinned at the top of the board while its cards
  scroll underneath (frosted, so cards blur away behind it). Dragging near the board's edge scrolls it with the targets'
  names in view. A window under 640px tall scrolls the page as before.
- **"Can't drop here" notes no longer push cards down.** While dragging, a lane that refuses the card used to grow a banner
  above its first card. The reason now hangs as a small callout just below the lane title, over the dimmed lane, and wraps
  so the full sentence is readable ("#430 still open (merge or decline it)", "⌥ + drop to force").
- **Dark mode, second pass: lighter colour, no grey, readable selections.** Coloured text is lifted much further (to 9:1 on
  the dark surface, from 6.5:1), so blue / violet / green labels read as light tints rather than dim colour. A selected
  option — the segments in Settings (Appearance, PDF report, AI level, Local / Cloud, provider), active filter chips, the
  chosen API keys row, report tabs — now has a near-white label with its colour on a strong ring (`selectedStyle` /
  `selectedText` in `lib/tone.ts`), never coloured text on a coloured wash. The grey cast is gone: dark panels, sheen and
  highlights are much thinner white, sheets and menus more opaque, and the blur's colour boost is lower, so the UI is black.
  Every coloured label in the API keys dialog and Settings now measures ≥ 7:1. Light mode is unchanged.
- **Dragging a ticket no longer makes the board jitter.** Empty columns (a Blocked or On Hold with nothing in it) open from a
  thin rail to a drop zone when a drag starts, and they used to snap open: the full columns were already at their minimum
  width, so the board overflowed sideways, and the "can't drop here" note popped into every refusing zone at full height, so the
  whole board jumped taller. Now the width and the note both ease in and back out together, and the extra room is taken
  unevenly — the wide columns (Blocked · In Progress · In Review) give up most, the narrow ones (To Do · QA · Done) only a little.
- **Dark mode is readable, and actually dark.** The palette is the same in both themes, but a brand colour tuned for white
  (a deep indigo, a blue, a green) went dim on black — worst on the API keys pages, in selected chips and on filled pills.
  Dark now keeps each colour's **hue** and lifts its **tone**, by the least amount that clears 6.5:1 on the dark surface
  (`src/lib/tone.ts`: `lift` for text / icons / lines, `tint` for washes and borders — a faint wash gets a little more body
  in dark — and `onFill` for the text on a solid fill: near-black on a pale one, white as before elsewhere). It rides on one
  CSS variable, `--tone-lift` (`styles/dark.css`), so it follows the theme switch with no re-render, and is 0 in light mode and
  on paper (the PDF deck). The page is near-black (`#07080a`) and the surfaces that float over it — sheets, menus, bars,
  fields — are deeper still, not grey; text and link tokens are brighter. Text selection is a solid blue band with white ink,
  native controls (select popups, scrollbars, autofill) follow the in-app theme instead of the OS's, placeholders and the
  focus ring are brighter. Light mode is unchanged.
- **Drawer: branch cards, Copy link, a small refresh, more glass.** Branches are small glass cards — click one to copy its
  name — coloured by PR state (indigo when there is no PR), replacing the long dark bars. **Copy link** copies the ticket's Jira
  URL (Copy ID when a row has none); the long gradient "Refresh status" is a small round refresh button. The quick actions, the
  PR Readiness button and the AI brief are on glass with only a faint wash of colour, sub-task rows get the pointer light, and
  sheets and bars get a matte finish (fine grain, one soft reflection) — none on the readable fallbacks.
- **Light / dark switch is animated from its button.** The dark theme spreads out of the sun / moon button, and folds back into
  it going light, through a soft radial gradient edge (View Transitions API; a colour cross-fade where it is missing).
- **Motion & animations now controls all of it.** Off was only skipping animations, so hover lifts still snapped and every bit
  of glass stayed. Off is now a calm, flat, still board: opaque surfaces, no blur / sheen / grain / gradients / pointer light,
  no hover lifts, no theme reveal — colours for columns, badges and states unchanged.
- **A QA sub-ticket you raised now lands in QA / QA In Progress, and can be moved there.** The QA team's working status
  "In validation" had no alias, so it fell through to In Progress (among the dev tickets) and a drop on QA In Progress found
  no transition to take. "validation" / "In validation" now map to the QA column (QA In Progress shelf) on both sides
  (`_jira.py::_STATUS_COLUMNS` ↔ `columns.ts`), and `transition.py` prefers it for a QA In Progress drop. Also, a QA ticket
  (type QA/Test, a `QA` label, or a "QA:" title) that a QA member works under a dev-style status (In Progress / In Review) is
  placed in QA In Progress too (`qa_rules.qa_column` in the fetch, `moveRules.qaColumn` when the board loads a dump — existing
  data is corrected without a refresh). To Do, Blocked, On Hold and Done keep their meaning; dev tickets are unchanged.
- **Closed tickets now show their QA sub-task, and "Not required" is no longer a gap.** The Completed archive nested only
  *my* sub-tickets, so a QA sub-task owned by a tester never reached `subtasks[]` and every closed ticket's report said
  "no QA sub-task on the ticket" (and the drawer, readiness and reports all missed it). The archive now also nests the
  parent's QA / test sub-tasks as `mine: false` (`completed_archive.fetch_qa_children`, one batched search per 100 parents;
  a failed search keeps the QA sub-tasks the cached row had). Run **Update completed** once to refill existing rows.
  Active tickets were never affected. Separately, the "Security scan (Checkmarx) clean" gate of a ticket that is not a
  vulnerability fix reads **Not required** — grey, and left out of "gates passed X of Y" and the gate bar — instead of an
  amber "Not verified" that counted against the ticket (`pr_report.NOT_REQUIRED`).
- **Light PDF deck, more Google.** The Light deck now follows Material 3 / Google Slides throughout: Google's colour families in
  tonal pairs (a 50-shade container behind dark ink of the same family — never yellow text; the 600 fill only for bars, dots and
  the score ring), Google's greys, the M3 type scale (headline 32/40, title 22/28, body 15/22, labels 13/16) with sentence case — headings, key numbers,
  labels and lead cells in **bold** so the deck reads solid, darker outlines, ink-coloured body text, an 8px spacing grid (56px margins, 24px between blocks), 8px tonal chips, a verdict status
  chip with a dot, outlined 12px KPI tiles with a status dot, an outlined "Next step" card with a status rail, Material tables
  with no row stripes, an overline section label instead of a pill, and the four-colour bar as the only decoration. Colourful
  is unchanged.
- **Settings → PDF report: Light or Colourful.** A two-way switch (not a dropdown) chooses the look of the PDF deck the next
  time you export: **Light** (the Google-style deck below) or **Colourful** (the original section-coloured deck). Saved on
  this device (`reportStyle`, default Light); the deck re-measures itself when the choice changes. Also fixed: state chips in
  deck tables ("Not verified", "approved · 3 of 2 · 0 open comments") overran into the next column — they now wrap inside
  their cell, and the State column gets a little more room.
- **PR report PDF deck in Google's presentation style.** The slide deck (separate from the on-screen report, and flat on
  purpose — no glass on paper) now follows Material / Google Slides: a white title slide with big type and Google's
  four-colour accent bar, tonal containers for the verdict, next step, KPIs and callouts, outlined 14px cards, pill chips,
  Material data tables (grey header, hairline rows), sentence-case labels, Google's palette and Google Sans → Roboto →
  system sans (no font is downloaded or bundled). `src/styles/slides-google.css`, scoped to `.jb-pdf`; layout, pagination
  and fitting are unchanged.

- **"Try demo mode" on the empty board.** The *Nothing to show… yet* screen (no data yet) now has a **Try demo mode** button next to Run the intern / API keys. It turns the Demo mode feature on, so a new install — served or opened from `file://`, with or without keys — can look around the sample board at once; the demo banner's **Exit demo** brings the empty screen back.

- **Liquid Glass UI.** The whole board is re-skinned as Apple-style Liquid Glass (`src/styles/glass.css`, following the
  `liquid-glass-design` skill's rules for the web): translucent frosted panels and cards with a bright specular rim and
  sheen over a vivid ambient background; a floating rounded header and footer; dialogs and the ticket drawer as blurred
  sheets; recessed glass fields; rounder corners; and a highlight that follows the pointer over board cards and the Settings
  switches. Blur is used only over content (header, footer, dialogs, menus, tooltips), not on every card. It goes opaque for
  *reduce transparency*, *increase contrast* and browsers without `backdrop-filter`, switches off with Motion & animations,
  and print is untouched. Colours, gradients and animations are unchanged. To undo it, delete `glass.css` and its import.
  The glass is clear and neutral, as Apple's is — colour comes from the content (column hues, badges), not the material: a
  near-white / near-black page with only a faint ambient hint, a light neutral dim behind dialogs, light falling from the top,
  and a 1px gradient rim (bright top-left) on the bars, sheets and menus. Header menus (Rebuild archive, PR reports),
  tooltips, toasts and the notices dock are near-opaque — a blur inside the blurred header only sees the header, so it
  could not hide the board. Every Close button is red.

- **Settings: one AI dial, and two master switches.** Settings → AI now has just **Low · Medium · High · Max** (`None` is
  gone; the old Effort dropdown is gone — the level sets the effort). The level also decides which cloud models can be picked,
  by output price per 1M tokens: Low ≤ $1 · Medium ≤ $5 · High < $10 · Max everything (costly ≥ $10 included); models outside
  the level are greyed out, and the worker refuses one (`level_allows`). Two new switches under **Features** — **AI** and
  **Background jobs** — grey out their section; AI off stops every AI feature (briefs, report write-ups, summary pass, model
  pulls, queued jobs, the AI-Ollama container) and Background jobs off stops every scheduled run and the post-fetch report pass.
  Both are server settings (`aiEnabled`, `jobsEnabled`; config defaults `ai.enabled`, `schedule.enabled`) and **on by default**,
  so nothing changes until a switch is turned off. An old saved level `none` reads as AI off. `aiCloudEffort` is still accepted
  but ignored.

- **Proof: Dynatrace evidence, the Evidence section of the AI brief, the report's Issue insight, a Jenkins console excerpt.**
  QA and support tickets carry Dynatrace links; `jira-intern/dynatrace.py` now reads **only what those links point at**
  (classic `#trace;…`, `#problems/problemdetails;pid=`, `#serviceOverview;id=SERVICE-…`, `#logs;…` and platform
  `…apps.dynatrace.com/ui/apps/…` links; a Managed host is not a Dynatrace link) through the platform query API, with
  read-only DQL bounded by the link's own time window (padded 5 minutes, at most 2 hours), result and scan caps, 200 calls
  per run, 15 minutes of wall-clock and a 24 h / 1 h / 6 h cache. **Only tenants listed in `DYNATRACE_TENANTS`** (else `endpoints.dynatraceTenants`, which the
  fetch now reads too) are ever contacted; ids are regex-validated before they reach a query; the token (`DYNATRACE_PAT`, a
  platform token with `storage:spans|events|logs|buckets:read`) lives only in the `Authorization` header; TLS is verified
  (`DYNATRACE_INSECURE_TLS` is its own opt-out). Stored as `Ticket.dynatrace` (≤ 5 links, short scrubbed findings, a failed
  lookup carries the previous answer forward as `stale`) by `daily_fetch.apply_dynatrace`; shown in the drawer's **Proof →
  Linked traces & problems** group, with `proofNotes.dynatrace`, `proofSources.dynatrace` (the key window's *Last fetch*) and
  `python3 jira-intern/dynatrace.py inspect <link | KEY> [--no-read]` to see what a link maps to. `_sources.finish` takes
  its own status vocabulary (`statuses`, `unit`, `flag`).
  New **Observability** group and **Dynatrace** service in the API keys dialog (`DYNATRACE_PAT`, `DYNATRACE_TENANTS`; Test sends
  `fetch dt.davis.problems | limit 1` to each listed tenant).
  `jira-intern/evidence.py` builds, once and without network, what Dynatrace / Checkmarx / Jenkins say about a ticket; the
  AI brief ends with a separate **Evidence from linked systems** section (the evidence goes in the untrusted block,
  `brief.enforce_evidence` adds, replaces or removes the section so only the evidence's facts appear, and the brief is
  regenerated when its `aiSummaryEvidence` fingerprint changes), and the PR readiness report gets an **Issue insight**
  callout, evidence-chain rows and Sources links (templated, so present at AI level None; the AI may reword it only if
  `evidence.grounded`). `jira-intern/_scrub.py` cleans every Dynatrace message and console line first. For the latest failed
  build of a ticket about a failing build / pipeline, `jenkins.add_console_tails` keeps the scrubbed last ~40 lines (≤ 4 KB)
  of its console as `builds[].consoleTail`, shown in a collapsed **Console (last lines)** box. Docs: INTEGRATIONS.md
  (Dynatrace, Jenkins console), SECURITY.md, AI-PIPELINE.md, DATA-FLOW.md, SETUP.md, the help page 11.
- **Proof: Jenkins builds on every card.** `jira-intern/jenkins.py` reads the latest build of each of a ticket's own
  branches per environment from the multibranch jobs in `jenkins.jobs.<repo>.<env>` (new, empty by default) with
  `JENKINS_USER` / `JENKINS_API_TOKEN`: result, number, tests, up to five failing test names, failed stage, deploy target.
  Stored as `Ticket.builds` by `daily_fetch.apply_builds` (full and fast path, `--key` refresh); a failed lookup carries
  the prior builds forward. Shown as build chips on the card and in the drawer's new **Proof → Builds** group; the PR
  readiness report's "CI green" gate uses it (`pr_report.jenkins_ci`), Bitbucket build status as the fallback.
- **Proof: Checkmarx One vulnerability fixes.** For a vulnerability-fix ticket with a PR, `jira-intern/checkmarx.py`
  compares the latest completed scan of the PR's source branch with the base branch's and gives each CVE / query / CWE /
  result / package the ticket names a status — fixed, open, not-found, unknown. Stored as `Ticket.vulnFixes`
  (`daily_fetch.apply_vuln_fixes`; kept by the archive), shown as a shield chip and **Proof → Vulnerabilities**, and
  gated in the report's "Security scan (Checkmarx) clean" row (`pr_report.vuln_gate`, deterministic base and worker).
- **API keys dialog: key kinds, planned keys, new services.** Each key in `setup/api-keys.json` has a `kind` —
  `secret` (masked), `url`, `email`, `text` (shown in full) — and `planned: true` marks a key that can be saved before
  anything reads it (the only keys `tests/test_api_keys.py` exempts). New rows: Atlassian Cloud (`ATLASSIAN_TOKEN`, used
  for Bitbucket when no HTTP access token is set; email and site planned), Checkmarx One, Jenkins, GitHub (planned).
  One eye per secret, compact rows; a new base URL clears its service's secrets.
- **Help guide: `help/11-api-keys-and-integrations.html`.** The key dialog, what each key unlocks, Jenkins jobs and
  Checkmarx setup, where the results show, troubleshooting. Architecture docs gained "API keys" and "External proof
  sources" sections ([ARCHITECTURE.md](ARCHITECTURE.md)) and a "How to add a proof source" worked example ([AGENTS.md](AGENTS.md)).
- **API keys are added in the board, and live in `setup/.env`.** A key button in the header (amber dot while the
  Jira token is missing; also **Add API keys first** on a new install's empty screen) opens one list with a row
  per service from `setup/api-keys.json` — why it's needed, what uses it, where to get it, one field per key.
  Saved keys come back masked only (`GET`/`POST /api/keys`, `server/secrets.mjs`: temp file + rename, mode 0600).
  The board no longer reads `~/.cursor/mcp-secrets.env`: `setup/.env` (git-ignored, docker-ignored via `**/` rules,
  never served) is the only secrets file; `JB_SECRETS_FILE` moves it. `AGENT_SECRETS` and
  `connector.<name>.secretsFile` are gone. Compose drops the `~/.cursor` mounts and mounts `./setup` instead
  (read-write for JIRA-Board, read-only for AI-Intern). The `setup/mcp*` templates stay for your IDE's MCP servers.
- **Move rules, enforced everywhere.** One rule set (`src/lib/moveRules.ts`, mirrored by
  `jira-intern/transition.py` on live Jira): only QA tickets (type QA/Test, a `QA` label, a "QA:" title)
  enter QA / QA In Progress, and a QA ticket moves only to QA · QA In Progress · Blocked · On Hold ·
  Done. In Review needs a PR (or, for a sub-ticket, an open PR on its parent); Done needs every PR
  merged or declined and a QA ticket raised — no longer a finished one. The old "no PR" warning for
  In Review is now a refusal.
- **The help guide moved to `help/` and works with nothing deployed.** The single `docs/index.html` became numbered,
  plainly named pages — `00-start-here.html`, `01-requirements.html`, `02-install-the-tools.html`,
  `03-get-the-code-with-git.html`, `04-configure-token-and-settings.html`, `05-deploy-with-docker.html`,
  `06-ai-local-models.html`, `07-ai-cloud-models-and-prices.html`, `08-other-ways-to-run.html`,
  `09-troubleshooting-and-faq.html`, `10-developer-documentation.html` — plus `developer-doc-viewer.html` and
  `legal-privacy-and-accessibility.html`, sharing one `help.css` and one `help.js`. The model and price tables and the
  developer-doc viewer used to need the server (they fetched JSON / markdown); they now read `help/help-data.js`, a
  copy every build makes (`scripts/build-help-data.mjs`), and still read the live files when served. The board's ?
  and ⓘ buttons, `/help` on the server, the Docker image and `scripts/open-guide.*` all point at `help/`. Also fixed
  in the move: the guide's `docker compose build --pull` (never `--pull` here) and `docker build .` (the Dockerfile is
  in `docker/`).
- **Model picker tidy-up.** The effort dropdown is always there: for a costly model it shows **Medium**, disabled (the worker runs it at Medium); every other model defaults to **Auto**. The notes under the picker no longer mention your Cursor catalog, and a costly model's note no longer repeats its price (the Output tile has it). More room between the picker, its note and the tiles.
- **One file lists the cloud models: `ai-intern/cloud-models.json`.** Models, per-model efforts (Low · Medium · High ·
  **Auto**), prices and a **costly** line (`costlyOutputUsd`, default 10, output at or above it) live there; add or delete
  a row and Settings follows within a minute — no rebuild. It replaces the price-based selection (`maxOutputUsd`,
  `exclude`, `include`, `pin` in `cursor-prices.json`) and the name filters for Claude and Gemini; the Cursor
  catalog now only resolves each model's id and effort variants. The effort dropdown shows for every provider;
  a costly model has none (`costlyShowEffort` changes that). Auto = the model's own default.
- **PR reports can be built up to 10 at once** (Settings → At once; was 6).
- **Report progress bar covers the AI pass.** The generating list the bar watched empties as soon as the quick base
  reports are built, so a large run read "done" while the AI intern was still working through them. The bar now
  counts a report until its AI pass finishes too (`useReports.working`), and its batch size resets only after a few
  quiet seconds, so the hand-over between the two queues cannot zero it. Queued AI passes of a downed intern don't count.
- **Effort dropdown for every non-pricey model.** Low / Medium / High is offered for each Cursor model except those
  marked ⚠ (output above $10 per 1M); it used to appear only for models that advertised an effort parameter. A model
  without one gets the effort as guidance in the prompt.
- **Smoother no-op drops.** Dropping a card back where it started no longer stutters: the board holds still
  (cards skip their position animation) during the drag and for a moment after, and the card fades back in.
- **Done is final.** A ticket in Done can't be moved to another column: its card is not draggable, every zone refuses it, and `transition.py` refuses it too (never forcible). Only the Undo right after a move into Done can reopen it.
- **Next Sprint is a drop target with its own rules.** Only To Do, Blocked, QA (ready) and On Hold tickets can
  be moved in — Jira: nearest dated future sprint, else the READY bucket, else REFINEMENT, status To Do — and a
  Next Sprint ticket can only go back to To Do (active sprint). Nothing else. Next Sprint = a dated future
  sprint or the READY / REFINEMENT bucket (`move_targets.json` gains `next`; `transition.py::move_sprint`).
- **Next Sprint moves into To Do; All comes first.** Tickets in a sprint that has not started now live in a
  space at the end of the To Do column (like QA In Progress under QA). The old bar below the board, its
  Next Sprint chip and the expand / scroll behaviour are removed. The chip row starts with **All N**,
  selected by default; the old "N active" chip is gone.
- **QA tickets show up on the board.** The daily fetch now also pulls QA tickets that are not assigned to you — ones you raised and ones linked to your tickets (`qa_rules.py`, shared with the move rules) — so a QA ticket linked to a Blocked ticket appears in To Do, and can then move only within the QA lane.
- **Why, force, undo.** While dragging, a refusing zone says why. ⌥-drop on a PR / QA gate asks to
  force it; a live refusal from the server offers *Move anyway*; every finished move has **Undo** for
  8 s (`mode=force|undo` on `/api/move-ticket`). The QA lane can never be forced.
- **Rev / Done readiness dots** on In Progress, Blocked, On Hold and In Review cards (Settings →
  *Move readiness on cards*).
- **Cursor models are offered by price, from the full table.** The hand-typed id allow-list is gone
  (it had silently shrunk the Settings dropdown to three models, and an earlier refresh had read
  only the first 20 of Cursor's 59 rows). `ai-intern/cursor-prices.json` holds the whole
  cursor.com/docs/models-and-pricing table; a model is offered when it is in the API key's Cursor
  catalog and costs $10 or less per 1M output tokens — 28 models across Cursor, Anthropic, OpenAI,
  Google, Z.ai, Moonshot and Meta, grouped by maker and cheapest first. Ids are matched ignoring
  punctuation and case, and a catalog model with no price on file is reported, not dropped. The
  Settings key strip says how many were shown / over the cap / unpriced, the cache-read tile reads
  the live price, and the guide's table (now with **Cache write**) renders from the same file.
- **Curated, with a cost warning.** `cursor-prices.json` has an `exclude` list (hidden: Grok 4.5,
  Gemini 2.5 / 3 / 3.5 / 3.6 / 3.7 Flash, GPT-5.4 Nano, Claude 4.5 Haiku) and an `include` list of
  exceptions above the $10 cap (GPT-5.6 Terra, Gemini 3.1 Pro). Any model whose output costs $10 or
  more per 1M tokens is marked ⚠ in the dropdown, the Output tile and the guide.
- **Effort now has a High level** (Low · Medium · High) for Cursor models, wherever the catalog's
  effort parameter lists it.
- A ticket with several branches now shows the one with the **newest commit** as its branch, and
  the PR banners (card badge, approvals, drawer badge) follow that branch's own PR instead of
  whichever PR was updated last. Other PRs stay listed and count toward `+N PR`. Commit times come
  from Bitbucket (`devinfo.py`), one call per branch and only for tickets with more than one; the
  previous choice is kept when Bitbucket cannot be reached. See
  [INTEGRATIONS.md](INTEGRATIONS.md#bitbucket-serverdc-rest-10--jira-dev-status).

## Earlier — codebase audit

### Security

- TLS verification is **on by default** for every Jira / Bitbucket / cloud call
  (`jira-intern/_jira.py ssl_context()`, `ai-intern/worker.py _verified_ssl()`). Private CA via
  `JIRA_CA_BUNDLE` (compose has a commented mount); `JIRA_INSECURE_TLS=1` is the logged last resort.
- The board server rejects unknown `Host` headers with 403 (`ALLOWED_HOSTS` opt-in) to block DNS
  rebinding, checks `Origin`/`Referer`/`Sec-Fetch-Site` on every write, requires
  `Content-Type: application/json` on JSON routes, caps body sizes (413) and queue depth (429),
  supports `HEAD`, and sends `X-Content-Type-Options: nosniff` + `Referrer-Policy: no-referrer`.
  Jira data (`data.json`, `data.js`, `reports/index.js`) is served `Cache-Control: no-store`.
- Compose publishes the board on `127.0.0.1` only by default (`BIND_IP` to change).
- The board image runs as the unprivileged `node` user (uid 1000); mounts moved to `/home/node`.
- Secrets are **parsed, never sourced** everywhere (`_config.load_secrets`, `runner-env.sh
  export_secrets_from_file`, the MCP wrapper template, the worker). The entrypoint no longer
  exports the secrets file into the Node server; the runners export an allow-list; the worker
  keeps cloud keys out of `os.environ`.
- Ticket keys, years, dates, archive scopes and model tags are validated on every path (server,
  `ai_queue.py`, runners, worker); children are spawned with argument arrays.
- Untrusted ticket/PR text is wrapped in `<untrusted_data>` for the model; AI output may only add
  to a report (`validate_report` + `preserved_errors`); failures restore the base atomically.
- `jira-intern/light_html` drops `javascript:`/`data:` links; `pr_report.py` escapes attributes.

### Robustness

- No fixed refresh loop: one fetch on boot through the locked runner, then `server/schedule.mjs`
  runs the cadences from Settings → Background jobs (`.schedule.json` seeded on start so a restart
  never repeats the boot fetch). `REFRESH_INTERVAL` and `SKIP_SUMMARY` are gone.
- Lock protocol unified between `lock-util.sh` and `server/locks.mjs`: one-line
  `<pid> <ISO> <hostname>` format, atomic `noclobber` acquisition, three staleness rules (dead
  PID; PID-less after 45 min; live PID until an 8 h ceiling; other-host PIDs ignored). The
  entrypoint clears locks left by a previous container. Python writers take an advisory `flock`
  on `.data.lock`.
- Exit codes are explicit: 2 configuration (no token — no LLM fallback), 3 locked, 4 partial
  archive (previous rows kept, runner exits 0 with a warning), 6 unrendered prompt, 124 timeout,
  127 agent CLI missing; a signal-killed child is reported as 1.
- Jira HTTP: 429 honours `Retry-After`; other 4xx fail fast; 5xx/network back off. Transient-DNS
  and VPN flaps no longer produce multi-page tracebacks.
- `data.json`/`data.js` are written atomically together (`datafile.write_outputs`), byte-identical
  to `sync-datajs.mjs`; a run that leaves `data.json` invalid restores the pre-run snapshot.
- The AI queue dedups against claimed jobs, requeues orphaned `.running` jobs on restart, and
  honours the `.ai-cancel-report` marker; `/health` turns 503 when a worker thread dies.
- Both images carry `HEALTHCHECK`s; `tini` is PID 1 in the board; the `jira-ai-models` volume is
  created automatically; `start-jira-board.sh` no longer re-pulls base images (`PULL=1`).
- `docker compose up jira-board` works without the AI pair (`required: false`); the board shows
  "AI intern offline".
- Node `>= 22.12` is declared in `package.json`; images and CI use Node 26 (`.nvmrc`).
- A React `ErrorBoundary` wraps the app; settings parsing validates every field and falls back to
  defaults.

### Features and configuration

- Optional proof rows for PR reports — Bitbucket build status (CI), Checkmarx, Dynatrace — are
  queried when `CHECKMARX_API_KEY` / `DYNATRACE_PAT` and `endpoints.checkmarxBase` /
  `checkmarxAuthUrl` / `dynatraceTenants` (or their env equivalents) are configured.
- New config keys `bitbucket.projectMap` and `bitbucket.repoHints` replace built-in repository
  names; both default to empty. `jira-intern/config.json` (dead) was deleted; the only config is
  `config/jira-board.config.json` plus the sparse `~/.ai/config.json` override.
- Won't fix / cancelled / rejected statuses map to Done on both sides of the column contract.
- Cursor cloud models are filtered by price (`cursor-prices.json`); Claude lists Haiku, Gemini lists
  Flash/Lite.

### Tests and CI

- Python `unittest` suites under `tests/`: HTTP retry/pagination/TLS, daily fetch flow and
  single-key refresh, archive rebuild and scopes, `data.js` parity and atomic writes, data lock,
  config helpers and Node ↔ Python config parity, sprint fields. `npm test` runs them with the
  vitest suite (`npm run test:py` / `npm run test:js`).
- CI runs shellcheck, config validation, the tests, typecheck, the single-file build and a Docker
  build smoke test on every push and pull request.

### Documentation

- Every guide now lives under `docs/`: new `API.md`, `RUNTIME-FILES.md`, `SECURITY.md`,
  `CONTRIBUTING.md`, `AGENTS.md`, `CHANGELOG.md`; `ARCHITECTURE.md`, `DEPLOYMENT.md`, `USAGE.md`,
  `index.html`, `README.md` and `setup/README.md` rewritten against the current code (three
  containers, loopback default, `BIND_IP`/`ALLOWED_HOSTS`, non-root mounts, TLS, cadence from
  Settings, backfill flags, Completed dialog, header menus, Settings sections, shortcuts).
- A 5-line root `CLAUDE.md` imports `docs/AGENTS.md`.
- `jira-intern/prompts/pr-readiness-prompt.md` and `intern-summary-prompt.md` are marked as
  reference specifications (the live prompt is `ai-intern/prompts/enrich.txt`);
  `intern-prompt.md` now states the 5-day "recent win" window (`app.doneBoardDays`).
- `setup/README.md` gained a private-CA step and a pre-publish checklist that covers git history.
- The PR template asks for passing tests and updated docs.
