# Features — what the board does and where each piece lives

Every user-facing capability, its behaviour rules, and the code that implements it. File paths
are the fastest way into any feature.

## The kanban board

| Aspect | Behaviour | Code |
|---|---|---|
| Columns | To Do · **Blocked** · In Progress · In Review (folds Ready4Review/Code Review) · QA · Done, fixed order. Blocked is a side state (not a pipeline stage). **To Do, QA and Done are drawn thinner** (`ColumnMeta.slim`) and the spare width goes to Blocked · In Progress · In Review, whose cards carry the most (a card narrower than 13rem drops its age). **Every empty column folds to a slim labelled rail** and its width goes to the columns that have cards; while a card is dragged it opens only to a compact (7rem) drop zone labelled *Drop here*, so the board barely moves under the cursor. A column focused by a stat chip never folds. The rule is one pure function, `columnMode` | `src/lib/columns.ts` (`BOARD_COLUMNS`, `columnMode`), mapping fallback `mapStatusToColumn`; widths in `board/Column.tsx` |
| Column assignment | The intern maps raw Jira status → `column`; the app trusts it, with a word-boundary fallback for unknown statuses. A **QA ticket** (`is_qa_ticket`) that lands in In Progress / In Review becomes `qa` (QA In Progress) — a QA team status such as "In validation" maps to QA directly; the board applies the same rule when it loads a dump, so older rows are placed correctly | `jira-intern/_jira.py::status_column`, `jira-intern/qa_rules.py::qa_column` ↔ `src/lib/moveRules.ts::qaColumn`, `src/data.ts::normalizeTicket` |
| QA In Progress | Its own space under QA, in the same column — a separate header and box, built exactly like On Hold under Blocked (`board/SubSection.tsx`), slim when empty — for tickets the QA team has picked up (`In QA`, `Under QA`, `In Testing`, `QA In Progress`… — any QA status that is not a ready/awaiting word). A drop target of its own (`qaip`): dropping on it lands on an in-progress QA status, dropping on the QA box lands on a ready-for-QA one. QA folds to a rail only when both spaces are empty. See **The QA lane** below | `src/lib/columns.ts` (`isQaInProgress`, `QA_IN_PROGRESS`), `board/Column.tsx`, `transition.py` (`PREFERRED['qa']`, `PREFERRED['qaip']`) |
| Cards | Key, title, type glyph, a **priority tile** (rounded square, one bold glyph per tier — Critical a solid red tile with `!`; Highest double chevron up, High single chevron up, Medium a dash, Low chevron down, Lowest double chevron down, each tinted in the tier's colour), points, **branch** (parent cards: the branch(es) a PR was raised from with `+N` for more; no PR → only the newest branch; no branch → nothing; `cardBranches` in `lib/format.ts`), PR badge (the PR of the ticket's newest branch), `+N PR` for the others, comment count, age, sprint-carryover marker | `src/components/board/TicketCard.tsx` |
| Done retirement | A Done ticket stays ~3 days as a "recent win", then auto-retires into Completed (`app.doneBoardDays`) | `src/data.ts::prepare` |
| Manual archive | Trophy button on a Done card/drawer moves it to Completed immediately; undoable until reload drops it | `src/data.ts` (localStorage `jb-archived`), `ArchivedUndo` in `board/BoardNotices.tsx` |
| Empty board | Celebration state when nothing is active ("All clear. Go touch grass."); before the first fetch, "Nothing here yet — let's fix that" with the command to run | `board/FunEmptyBoard.tsx`, `board/EmptyState.tsx` |
| Done confetti | A card dropped into Done — a drop the board accepts, ⌥-forced included — pops ~18 pieces of confetti from the drop point (Done green, trophy gold, lane colours; ~0.9 s). Web Animations on `transform` / `opacity` in a fixed, pointer-events-none layer that removes itself, so the columns' post-drop settle is untouched. A refused drop, an Undo or a move within Done gets none; nothing at all with *Motion & animations* off or OS reduced motion (`themeMotionAllowed`), and `.jb-confetti` hides a burst already in flight when either changes | `src/lib/confetti.ts`, `board/Column.tsx::onDrop`, `styles/index.css` |
| Drag to change status | Drop a card in To Do / Blocked / **On Hold** / In Progress / In Review / Ready for QA / QA In Progress / Done and the ticket is transitioned **in Jira** in the background. The card moves at once; Jira's verdict arrives a few seconds later and a refusal slides it back. **Done is final:** a ticket in Done cannot be dragged to any other column — the card is not draggable, every zone refuses it, and the server refuses it too (never forcible; only the Undo right after the move reopens it). **The QA lane:** QA and QA In Progress hold *QA tickets* — raised by you or linked to your work. A QA ticket is one whose type is QA/Test, whose Jira label marks it (`QA`, `qa-ticket`, `testing`… — not `qa-failed` / `needs-qa`, which describe a dev ticket), or whose title starts "QA:" / "[QA]"; anything sitting in QA counts. QA tickets are rarely assigned to you, so the fetch brings in the ones **you raised** and the ones **linked to your tickets** (they show in To Do or wherever their status puts them, whoever holds them). Only a QA ticket may enter QA / QA In Progress, and a QA ticket — wherever it sits, To Do included — moves only to **Ready for QA · QA In Progress · Blocked · On Hold · Done**. Every other ticket moves freely outside the lane. **In Review** needs a PR (open or merged; declined does not count) — a sub-ticket may instead ride on an *open* PR of its parent — except the issue types listed in `jira-intern/move_rules.json` (`prOptionalTypes`, default **Support**), which are worked without a PR and may move to In Review freely; Done keeps its own rules. The board and `transition.py` read that one file. **Done** needs no PR still open (each merged or declined), at least one PR (a sub-ticket may have none of its own), and a **QA ticket raised** — not finished — on the ticket (a sub-ticket's parent's QA ticket counts). QA tickets close freely. On Hold warns when a PR is still open. The parent's PR never counts as a sub-ticket's own, and no ticket counts a PR that names only other tickets (a release PR, a merge from dev). While you drag, a refusing zone says why (the full reason on hover): the QA lane fades it out of the way and can never be forced; a PR / QA gate says *Hold ⌥ to move anyway* on the lane under the pointer — hold Option while dropping and a notification asks *Move … anyway?* first (the board's data can be a refresh behind Jira). A drop the server refuses on live data offers *Move anyway*. Every finished move offers **Undo** for 8 s (it puts the ticket back, no rules). The board judges the cached dump (`src/lib/moveRules.ts`); the server re-judges live Jira (`transition.py`), so the rules hold for any client. Preferences → *Drag to change status*; needs the local server. | `src/lib/moveRules.ts` (every rule), `board/Column.tsx` (zones, reasons, ⌥), `board/TicketCard.tsx` (native drag), `src/hooks/useTicketMoves.ts` (optimistic override, bounce-back, force, Undo), `POST /api/move-ticket` in `server/serve.mjs` → `server/jobs.mjs::moveTicket` → `jira-intern/transition.py` |
| Move readiness on cards | Two small dots on every In Progress / Blocked / On Hold / In Review card: **Rev** (could it go to In Review now?) and **Done** (could it close?). Green = the move would go through; amber = something is missing — hover for what. Not on To Do, Done or QA tickets. Judged from the board's data, the same rules as the drop zones. Preferences → *Move readiness on cards* (shown only while drag-and-drop is on) | `src/lib/moveRules.ts::readinessOf`, `ReadinessDots` in `board/TicketCard.tsx` |

## Demo mode

Preferences → Features → **Demo mode**. Replaces the board with ~50 invented tickets so every
feature can be exercised without real data — and with every server call switched off.

| Aspect | Behaviour | Code |
|---|---|---|
| Where the tickets live | **`jira-intern/demo/`** — beside the real dump, so they can be read and edited by hand. `data.json` is the one file the board loads. Served mode fetches the folder, so an edit shows on reload with no rebuild; `file://` uses the copy compiled into the bundle | `jira-intern/demo/`, `src/demo/data.ts` |
| Dates stay fresh | The file stores real dates anchored to `_demoNow`; every date is shifted onto the current clock at load, so the active sprint is still running, Next Sprint still has not started, and the oldest Done card still says "archives in 1d" | `src/demo/data.ts::rebaseDemoDump` |
| What you get | 50 board tickets covering every column and move target — To Do, Blocked, In Progress, In Review, both QA shelves, Done, On Hold and Next Sprint (a dated sprint, a READY and a REFINEMENT bucket, plus an undated non-bucket sprint that stays in To Do) — with QA tickets recognised by type, by label (`DEMO-248`) and by title (`DEMO-249`), a QA ticket I raised linked to my Blocked ticket in To Do (`DEMO-247`), every priority (Critical/Blocker → Lowest, plus unprioritised) and issue type (the title-derived Release and Onboarding included), nested and standalone sub-tasks, PRs in **every** state (merged · approved · one approval short · approved-with-open-comments · changes requested · declined-then-retried · all attempts declined · declined only · none · several across repos), Done cards that are locked (closed, resolved, cancelled; one archiving tomorrow, one already retired), every optional drawer section and AI briefs (one JSON-wrapped, healed at render), search targets for every query form, a 24-row Completed archive over three years (releases to Prod/Stage/Demo, cycle times, context parents, five tickets taken from me — one still open), 10 Raised-by-me rows in every status bucket with hand-off trails, and two sample PR Readiness Reports (`DEMO-230` ships, `DEMO-210` does not). The full scenario list is in `jira-intern/demo/README.md`; `src/demo/data.test.ts` and `gates.test.ts` assert each one | `jira-intern/demo/data.json`, `src/demo/reports.ts` |
| The move gates, both ways | Done: `DEMO-242` and `DEMO-240` go through (PR merged, QA sub-task raised), `DEMO-237` on a linked QA ticket; `DEMO-241` (no QA ticket), `DEMO-244` (fix PR #433 still open) and `DEMO-201` (no PR) are each refused for a different reason; sub-task `DEMO-220-2` may close on its parent's QA ticket, `DEMO-223-1` may not. In Review: `DEMO-222` (no PR) and `DEMO-226` (declined PR only) are refused; sub-task `DEMO-220-2` rides on its parent's open PR, `DEMO-225-1` is refused because its parent has none. Done cards refuse every zone; Next Sprint takes To Do / Blocked / QA / On Hold cards and gives them back only to To Do; QA tickets stay in the lane. Hold ⌥ while dropping to move past a PR / QA gate anyway, then Undo | `src/demo/gates.ts` |
| Drag-and-drop | Works fully, and runs the **same PR / QA gates in the browser** — a Done with an unmerged PR or open QA still slides back with the reason. `src/demo/gates.ts` mirrors `jira-intern/transition.py::evaluate`; `gates.test.ts` pins both | `src/demo/gates.ts` |
| Nothing is sent | Board/archive/raised refreshes, per-ticket refresh, report generation and transitions are all refused with one message. `runner.ts::setDemoMode` is the hard switch — it makes those calls return a refusal before any `fetch`, so a path nobody guarded still cannot reach Jira or the AI intern. Preferences (including an AI model pull) still work: they configure the machine and are never triggered by a demo ticket | `src/lib/runner.ts`, `src/hooks/useInternJobs.ts`, `useReports.ts`, `useTicketMoves.ts` |
| Your real data | Untouched. The dump is built in the browser, never written; the archive set is kept in memory so `jb-archived` keeps the real board's keys. Turning the toggle off restores the real board immediately, no reload | `src/hooks/useBoardData.ts` |
| Telling them apart | An amber **Demo mode** banner sits above the chips with a "Show my real board" button; `DataSource` reports `demo`; every URL in the data points at `example.com` | `board/BoardNotices.tsx::DemoBanner` |
| Reset | **Reset demo** in the banner (beside "Show my real board") puts every card back where the sample board starts: it forgets every move (the pins in `useTicketMoves`), restores cards moved to Completed, closes drawers and clears the old Undo toasts. It shows how many changes it will undo and is greyed while there are none. Entering or leaving Demo mode starts clean too, so demo moves never carry over | `App.tsx::resetDemoBoard`, `useTicketMoves.reset`, `useBoardData.resetDemo` |

## Stat chips (the row above the board)

`src/components/board/Stats.tsx` — one selection drives everything (`StatSelection`): **All N**
comes first and is selected by default (the whole board); a column chip filters the board to that
column and clicking it again returns to All. The counts include On Hold and Next Sprint tickets.
Right-aligned: the indigo **Raised open/total** chip and the gold **Shipped N** trophy (the Completed archive).

## Search

`src/lib/search.ts` — one grammar shared by the board, Completed and Raised views:

- A **bare number is an identifier**, matched only against ticket numbers (own, parent's,
  sub-tickets') and PR ids — never free text. `611` prefix-matches `6115`; single digits match
  exactly only.
- `PROJ-6115` / `proj6115` count as exact key matches (lazy project parse so `proj6115` reads as
  `proj`+`6115`).
- Everything else is token-AND substring search over a cached haystack (title, status, people,
  labels, branches, PR metadata, sub-tickets). Rows are indexed once per load (`WeakMap`).

## Completed archive

Shown as **Shipped** everywhere a user sees it — the chip, the overlay's title, the Preferences switch, the toasts and
tooltips that name it. The code, the data (`completed[]`) and these docs keep the name *Completed*.

Near-full-screen overlay (gold trophy chip) listing every Done ticket ever assigned to you.

- Hero stat band (tickets done, story points, PRs merged, releases, onboarding).
- Sticky controls in two rows: search, **Merged** / **Declined** PR chips, project chips and the view buttons (expand-all,
  Mine only) share the first; issue-type chips and **Taken from you** the second. A chip that would filter nothing (it
  matches no row, or every row — a lone project, a type every ticket shares) is not drawn unless selected; the old
  "With a PR" chip is gone (it matched nearly the same rows as Merged). **Mine only** hides "context parents" (`mine: false` rows — someone else's parent
  shown because you delivered a sub-ticket under it; never counted in totals).
- Pure chronology: year → month by `resolved`; row peek shows lead time vs dev time
  (`cycleTime`), branches/PRs, sub-ticket delivery table.
- Data: weekly `completed_archive.py` rebuild (full or scoped year/since/key via the header's
  Archive menu), per-ticket `cache/*.json`, schema-version busting.
- **Taken from you.** Tickets that were assigned to you and then taken away are kept in the archive too — even while still
  open with someone else, which otherwise left them on neither the board nor the archive. **They are hidden by default:**
  Completed lists completed tickets only and the subtitle says "N taken from you (hidden)". The **Taken from you** chip
  (off by default, last in the filter row) switches the list to just these, and the chips it opens (You worked on it · No
  work of yours · one per reason) follow it at the end of the row; turning it off again, or **All**, goes back to completed. Each carries a banner with the
  reason, who moved it and when, the comment written then, and what shows you had worked on it (your PRs, time In
  Progress on your name, your comments, sub-tickets you raised). Reasons, from the changelog, resolution, PRs and
  comments (`jira-intern/taken.py`, first match is the headline): **Called off** (cancelled / won't do / rejected /
  duplicate) · **PR declined** (your PRs declined, none merged) · **Back to the backlog** (someone else un-assigned it) ·
  **Taken over mid-work** (given to someone else after it was In Progress / In Review on your name) · **Reassigned before
  you started** · **You handed it back** (you un-assigned yourself before QA). The normal hand-off — it left you at QA or
  Done — is not "taken". A **Taken from you** stat tile counts them and the filter chip (then one chip per reason) lists just these; they
  are never counted in Tickets done, story points or the board's Completed count. The comment is labelled for what it is
  ("… wrote, when it moved" or "Next comment"), never as the reason itself. The ticket drawer shows the same banner.
  **Spotting them.** Every taken row carries two pills in its title line, at every width: **why** it left you (Reassigned ·
  Unassigned · Taken over · Called off · PR declined · Handed back) and **whether you worked on it** — "You worked on it" is a
  SOLID green pill with a tick (a pull request, time In Progress on your name, comments or sub-tickets of yours), "No work of
  yours" a HOLLOW, dashed, grey one. The row follows: orange-tinted with a solid frame when you worked on it, plain with a
  dashed frame when you only ever held it. Under **Taken from you** the filter chips split the same way (You worked on it ·
  No work of yours) and by reason. On the board, a "Taken from you N" chip beside the Completed button opens Completed already
  filtered to them. The rows exist only after the archive is rebuilt (**Update completed**) — an ordinary Refresh does not
  create them.
  Code: `jira-intern/taken.py`, `src/lib/taken.ts`, `completed/TakenBanner.tsx`; contract `TakenFromMe` in `src/types.ts`.
- Code: `src/components/completed/Completed.tsx`, `jira-intern/completed_archive.py`,
  `header/ArchiveMenu.tsx`.

## Raised by me

Overlay (indigo megaphone chip, `open/total` count) for every non-sub-task ticket you
**reported** — bugs filed for later, whoever works them now.

- Answers three questions per row: current **status** (colour-coded pill + left border), **who
  holds it** (me / other / unassigned), and **hand-offs** (↻ count; full `assigneeLog` trail
  from the Jira changelog, rendered as a pill chain with dates).
- Linked tickets: Jira issue links + epic shown as a `⇄ KEY` chip and a "Linked tickets"
  section — what the bug was raised from / blocks / duplicates.
- Row peek: AI brief (when present), full description (scrollable), field grid, hand-off trail.
- Filters: status buckets (Open / In progress / Review-QA / Fixed), assignment
  (With me / With others / Unassigned / Reassigned), projects, types; same search grammar.
  "With me" reads the stored `"Display Name (ID)"` assignee through `format.ts::isAssignedToMe`
  (id against `user.accountId`, else name against `user.name`).
- **Hard refresh** button: full re-pull of every reported ticket (existing rows update, new ones
  appear) — these tickets never ride the normal board refresh once someone else works them.
  Shows a "fetched X ago" stamp (`raisedAt`).
- Sub-tasks are excluded twice (JQL + parent-field filter): a sub-ticket you cut under your own
  work is yours by default, not "raised" work.
- Code: `src/components/raised/Raised.tsx`, `jira-intern/raised.py`,
  `local-runner/refresh-raised.sh`, `POST /api/run-raised`, counts in `lib/boardView.ts`.

## Next Sprint

Labelled **Up next** on the board (`NEXT_SPRINT_SECTION.label`) and in the move reasons — both sides say it, `moveRules.ts`
and `transition.py::LABELS['next']` / `LANE_NAMES`. The code and these docs keep the name *Next Sprint*.

To Do tickets in a sprint that hasn't started are pulled OUT of the To Do box into their own space **at the
end of the To Do column** — a separate header and box built exactly like QA In Progress under QA
(`board/SubSection.tsx`). Which sprints count: a **dated** future sprint, or the **READY** or **REFINEMENT**
bucket (e.g. "Team READY"); any other undated future-state sprint leaves its tickets in the To Do box.
Inside it each sprint is captioned with its name and when it starts ("starts in 3 days · Oct 14", or "not
started" for a bucket / a slipped start), soonest first, then READY, then REFINEMENT. The space is always
there to drop on (slim when empty). The fetch needs nothing special: every ticket assigned to you, in any
sprint, is already imported, and the buckets are sprints like any other.

**Moves — and only these:**
- Into Next Sprint: **To Do, Blocked, QA (the ready shelf — not QA In Progress) and On Hold** tickets, QA tickets
  included. In Jira the ticket joins the **nearest dated future sprint**, else the **READY** bucket, else
  **REFINEMENT**, and is set to **To Do** when it was Blocked / On Hold / QA. No future sprint at all → refused
  with that reason. In Progress, In Review, Done and QA In Progress tickets cannot enter.
- Out of Next Sprint: **only to To Do** — in Jira the ticket joins the **active sprint** (status stays To Do).
  Every other zone dims ("Next Sprint: back to To Do only").
- It is a sprint assignment, so no PR / QA gate applies; it is never forcible with ⌥; Undo works.

`src/lib/format.ts::isNextSprint`, `src/lib/moveRules.ts` (rules), `board/Column.tsx` (`queued`),
`jira-intern/transition.py::move_sprint` (Jira Agile API: `/rest/agile/1.0/board/{id}/sprint`,
`/sprint/{id}/issue`). The old bar below the board, its Next Sprint chip and the chip-driven expand/scroll are gone.

## On Hold

Its **own space in the Blocked column**, under Blocked and separate from it — its own header and
its own box, never nested inside Blocked's. It is always there to drop on — a card dropped on it is
put On Hold in Jira (`transition.py` picks an On Hold status; an open PR earns a notice, never a
refusal) — but stays a slim box when empty, and Blocked's box shrinks to its cards so On Hold sits
right below it. When both are empty the column folds to a rail of two separate boxes (Blocked above
⏸ On Hold); during a drag it opens to two separate drop boxes at the top. Preferences → *On Hold section* off hides the space and its tickets and removes the target. The column's one set of drag listeners tells the two targets
apart by `closest('[data-drop="hold"]')`. `board/OnHold.tsx` (`OnHoldSection`), `board/Column.tsx`,
`splitBoard` in `lib/boardView.ts`.

Drag targets are ONE list, `jira-intern/move_targets.json`, read by the board
(`lib/columns.ts::MOVE_TARGETS`), the server (`server/jobs.mjs`) and `transition.py`.

## Ticket detail drawer

Click any card/row anywhere → a right-side drawer with the full ticket: AI brief, description,
acceptance criteria, code (branches + PRs with reviewers/approvals/comment-resolution), Proof (which
vulnerabilities a fix ticket fixed per Checkmarx, latest Jenkins build per environment, what the Dynatrace
links in the ticket say — shown only when there is something), comments,
links (related/Confluence/external), update log, sub-tickets (each openable — drawers **stack**,
with breadcrumb depth and Esc closing only the top layer).
`src/components/ticket/TicketDetail.tsx`, stack in `hooks/useDrawerStack.ts`; archive/raised rows
are adapted via `completedToTicket` / `raisedToTicket` so one component renders all three.

- **Header banners** (`ticket/HeaderPills.tsx`) — the at-a-glance summary of the ticket and its related work. They are READ,
  not pressed: no link, no hover, no press response, no pointer cursor. Four groups with a hairline between them:
  **state** (status · PR — filled, what decides the next step), **ticket** (priority · type), **related work**
  (sub-tasks done, coloured by progress: none slate, some blue, all green · QA: Ready for QA / In validation teal, QA done
  green, QA blocked red, "No QA ticket" amber when a ticket with code has none) and **release** (fix versions, violet).
  Each pill's colour is its value's own, so a word is the same colour everywhere on the board. The width is the content's (a
  short word is a short pill; a very long version truncates at 16rem, the full text is the tooltip) but the height, the
  left / right padding and the icon slot (16px, 8px from the edge) are identical, so margins match. Each has its glyph
  (the status pill shows its column's icon; priority is drawn without a tile). Contrast is guaranteed: a filled pill's
  fill is darkened just enough for white text to clear 4.5:1 (`readableFill` — the pale Done / open-PR / QA fills were
  ~2:1), and a tinted pill's label is half its colour, half the board's ink (Medium was 2.5:1, QA Task 3:1). Status and PR — what decides the next step — are filled; priority, type and version are tinted.
  Depth is glass-style and at rest only — light from the top, a soft shadow in the pill's colour.
- **Section icons** take the colour of what the section is (`SECTION_HUE` in `TicketDetail.tsx`: acceptance green,
  sub-tickets sky, PRs purple with the PR-state glyph, branches indigo, proof teal, comments blue, Confluence Atlassian
  blue …; reference sections like Update log and Sources in quiet greys), not the ticket's column colour.
- **Banners** (`ticket/Banner.tsx`): PR readiness, the AI brief (and "Taken from you" once it lands) share one anatomy — a
  neutral glass surface, a 3px rail in the banner's colour, an icon tile, a small-caps label saying what it is, then title
  and chips, meta on the right — and one colour code: the report takes its verdict's tone, AI violet, taken orange. A
  dashed frame is an offer ("Generate the report").
- **Quick actions** (under the pipeline): a small round **refresh** button (re-fetches just this ticket in the background;
  it spins while it runs), **Copy link** (the ticket's Jira URL — pasted anywhere it opens the ticket; a row with no URL
  offers Copy ID instead), Open in Jira, one chip per PR, and Move to Completed on a Done ticket. All are glass chips: the
  neutral material with a faint wash of their colour (`glassChip` in `TicketDetail.tsx`).
- **Branches** are small glass cards (`ticket/BranchCards.tsx`) — click one to copy the branch name ("Copied" confirms it;
  a refused clipboard says so and shows the name to copy by hand). The card's top edge, icon chip and caption take the PR
  state colour (open PR · approved · changes · merged · declined), indigo for a branch with no PR of its own; the glass
  itself stays clear and cards are not blurred (they sit on the drawer's own glass).
- **Drag it away**: grab the front drawer by its header or its left edge (a grabber pill shows on hover) and it follows the
  pointer 1:1; past its open position it rubber-bands. Let go and the *projected* resting point decides — a quick flick
  closes it from a short drag, a slow short drag springs it home — and the closing spring carries the release velocity
  (`lib/motion.ts::flickDismisses` / `project`, tested). Buttons, links and fields never start a drag; Esc and × as before.
- While a drawer or dialog is open the board behind it **recedes** a touch (scale 0.985) and comes forward as it closes;
  dialogs **materialize** out of a soft blur. Off under reduce-motion and the Motion switch, like all motion.

## Jenkins builds (cards, drawer, CI gate)

For every branch of my tickets, the **latest build in each environment's Jenkins pipelines** — the
multibranch jobs in config → `jenkins.jobs` plus the build / deploy pipelines **discovered** under the
Jenkins projects folder (`JENKINS_ROOT_URL`; credentials `JENKINS_USER` / `JENKINS_API_TOKEN`). A deploy job that takes
the branch as a build parameter counts too (the newest build for that branch is its latest deployment). Fetched by
`jira-intern/jenkins.py` inside the daily fetch (fast path included) and the single-ticket refresh,
stored as `Ticket.builds`, carried forward when Jenkins is unreachable — each carried build marked
`stale: true`. Job URLs must be https (an http one is skipped).
- **Card**: one flat chip per environment on one row — `QA ✓ #412` green, `✗` red for a failure, amber
  for unstable, a turning blue ring while building, grey for aborted / not built. The primary branch's
  build stands for the environment. With several pipelines in one environment (a build and a deploy pipeline) the
  chip is the failed one if any failed (amber for unstable), else the deploy result, else the newest build — the
  tooltip says how many more sit behind it; the tooltip has pipeline, branch, age, duration, tests and the failed stage —
  and, for a stale build, "· stale" plus "Stale — Jenkins could not be re-read; this is the last build seen".
  `components/common/Builds.tsx::BuildChip`, picked by `lib/format.ts::cardBuilds`.
- **Drawer → Proof → Builds**: per build a result pill, environment, pipeline name, a Build / Deploy / Build + deploy pill, `#number ↗` (opens Jenkins), repo,
  age · duration, deploy target, branch, tests (passed / failed / skipped + up to 5 failing names) and the
  failed stage. Hidden when the ticket has no builds. `components/ticket/Proof.tsx` is the Proof section —
  one group per outside source (Builds, Vulnerabilities, Linked traces & problems).
- **Console excerpt** — under the build row of a *failed or unstable* build, a collapsed **Console (last lines)** box
  ("38 lines · scrubbed of secrets": a capped, scrollable, keyboard-reachable monospace region). The fetch keeps it only for
  the latest failed build of a ticket that is **about** a failing build / pipeline / deployment (its title, type, labels,
  description or acceptance criteria say so — comments do not count), the last ~40 lines (≤ 4 KB) with tokens, passwords,
  credentials in URLs, e-mail addresses and IPs replaced (`•••`, `[email]`, `[ip]`); nothing is drawn for a build without
  one. It also feeds the report's evidence chain and the brief's Evidence section. `jenkins.py::add_console_tails` →
  `builds[].consoleTail`, `common/Builds.tsx::ConsoleTail`, `lib/format.ts::consoleTailLines`.
- **PR readiness report**: the "CI green" gate and one evidence row per build come from these builds in
  the deterministic base report (Bitbucket's commit build status is the fallback) — see `docs/AI-PIPELINE.md`.
  A stale build never passes the gate: it is **Not verified** with the build's age (a fresh failure still fails it).

## Vulnerability fixes (Checkmarx One: cards, drawer, security gate)

For **vulnerability-fix tickets only**, which of the vulnerabilities the ticket names are fixed — and only
those: CVE ids, SAST query names / CWE ids, Checkmarx result links, vulnerable package versions, read from the
title, description, comments and links. Each is looked up in the latest completed Checkmarx One scan of the
PR's source branch and of its base branch: **fixed** (in the base, gone from — or triaged away on — the
branch), **open** (still on the branch), **not found** (in neither), **unknown** (branch not scanned yet, nothing
to compare, no project). Fetched by `jira-intern/checkmarx.py` inside the daily fetch (fast path included) and
the single-ticket refresh, stored as `Ticket.vulnFixes`, carried forward when Checkmarx cannot be read. Needs
`CHECKMARX_API_KEY` + the tenant URL (key button → Checkmarx One); without them nothing is asked — and the board
says so instead of staying silent (see **Visible status** below).
- **Card**: one flat shield chip, `2/3 fixed` — green when all are fixed, red when any is still open, amber when
  one is not found or not known yet; the tooltip lists every target with its status and the two scans compared.
  `components/common/VulnFixes.tsx::VulnChip`, numbers from `lib/format.ts::vulnSummary`.
- **Drawer → Proof → Vulnerabilities · Checkmarx**: the two scans compared (branch and base, with dates), then
  per target a status pill, kind (CVE / SAST / Result / Package), the target as the ticket names it, severity,
  `file:line` or package version, and the evidence line. `VulnRow`. Under the comparison a line says **what
  each scan returned** ("Read 412 results on the branch scan (SCA 380 · SAST 18); 398 on the base scan …"), a
  package row lists the versions that carry a finding on each side, and a "Not found" detail repeats the
  read counts — "already at 6.5.9 on develop: the upgrade predates the base scan" when the base already runs
  the target version.
- **Visible status** — every daily fetch says what Checkmarx did: a run note ("Checkmarx: 3 vulnerability-fix
  tickets looked up (7 targets: 4 fixed · 2 open · 1 not found) — 2 with open findings", or "not configured —
  missing CHECKMARX_API_KEY", "no vulnerability-fix ticket to look up — 2 skipped (…)", "carried forward — the API
  key was rejected"); a vulnerability-fix ticket with no fresh answer shows the reason at the top of its
  Vulnerabilities group ("Checkmarx not configured — add the URL and key in API keys"); and the key
  window's Checkmarx panel has a **Last fetch** line (grey when not configured / nothing to do — never red or
  orange for that — green after a read, orange for unreachable / budget, red for a rejected key).
  `jira-intern/_sources.py`, `ticket.proofNotes`, `data.json → proofSources`, `lib/proofStatus.ts`.
- **PR readiness report**: the "Security scan (Checkmarx) clean" gate — Pass when every named target is fixed,
  Fail when any is open, Not verified otherwise (with the reason), **Not required** for a ticket that is not a
  vulnerability fix (grey; not counted in "gates passed X of Y") — and one "Checkmarx · <kind>" evidence row per
  target, in the deterministic base report (AI level None included). `pr_report.vuln_gate`, shared with the
  AI worker's "Proof · vulnerability fix" table.

## Linked traces & problems (Dynatrace: drawer, brief evidence, report insight)

QA and support tickets carry Dynatrace links — the trace of the failing request, the Davis problem, the service, the logs.
For every ticket whose text (description, comments, links) has one, the daily fetch reads **what each link points at**,
read-only, and keeps short facts: how many spans, the services in call order, the failed spans and where the failure
**originates**, the error messages (grouped, counted), the slowest span, the Davis problem and its root cause, the share of
failed root requests of a service, the most frequent error lines. Only tenants the user **listed** (`DYNATRACE_TENANTS`)
are ever contacted. Fetched by `jira-intern/dynatrace.py` inside the daily fetch (fast path included) and the
single-ticket refresh, stored as `Ticket.dynatrace`, carried forward — marked stale — when Dynatrace cannot be reached.
Needs `DYNATRACE_PAT` + a tenant (key button → Dynatrace, group **Observability**); without them nothing is asked and
the board says so. The mechanics, the exact queries and the limits are in [INTEGRATIONS.md](INTEGRATIONS.md#dynatrace-links-in-a-ticket-read-only-dql).
- **Drawer → Proof → Linked traces & problems · Dynatrace** (a calm violet group; the note under the title counts the
  results: "2 read · 1 nothing found · 1 tenant not listed · 4 failed spans"). One row per link, at most 5 (a line says
  how many more the ticket has): a status pill — **Read** (blue), **Nothing found** (grey), **Unreachable** (orange),
  **Token rejected** (red — the only red: you have to act), **Tenant not listed** (muted grey, dashed border — a fact, not
  a fault, never fetched) — the kind (Trace / Problem / Logs / Service / Link), the tenant, the time window that was read
  (in the configured zone), the plain-language findings, the reason when nothing was read, and **Open in Dynatrace ↗** (the
  ticket's own link, new tab). A link carried forward from an earlier run says "Last read 3h ago; Dynatrace could not be
  re-read". A ticket whose links could not be answered at all keeps the group with the reason on top ("Dynatrace not
  configured — add DYNATRACE_PAT and DYNATRACE_TENANTS in API keys"). `common/Dynatrace.tsx::DynatraceRow`,
  `ticket/Proof.tsx`, helpers `lib/format.ts::dynatraceOf` / `dynatraceSummary` / `dynatraceStatusMeta`.
- **AI brief → Evidence from linked systems**: the brief ends with one separate section, a bullet per source that has
  evidence (Dynatrace, Checkmarx, Jenkins) with its numbers and names, and a one-line *What this means*. Only the evidence's
  facts appear in it; the brief is regenerated when the evidence changes, not when only a read time does. See **AI briefs**.
- **PR readiness report → Issue insight**: a callout right after the Decision — 2–4 plain sentences on what the issue was
  ("A timeout in payments caused 3 failed requests between 13:45 and 14:00 IST on 2026-02-26 …") for whoever will not
  open Dynatrace, Checkmarx or Jenkins — plus evidence-chain rows for each Dynatrace link and the deciding lines of a
  failed build's console, and the Dynatrace links under Sources. It is **templated from the stored facts**, so it is there
  with the AI off; the AI pass may reword it but never add a fact. It is part of the PDF export too. `evidence.py`,
  `pr_report.py`, [AI-PIPELINE.md](AI-PIPELINE.md).
- **Visible status** — like Checkmarx: a run note ("Dynatrace: 3 tickets with Dynatrace links looked up (5 links: 4 read ·
  1 empty) — 2 with failed requests or problems", "not configured — missing DYNATRACE_PAT, DYNATRACE_TENANTS", "carried
  forward — the token was rejected"), the reason on a ticket without a fresh answer, and a **Last fetch** line on the key
  window's Dynatrace panel (`data.json → proofSources.dynatrace`, `lib/proofStatus.ts::PROOF_SOURCES`).
- **Terminal**: `python3 jira-intern/dynatrace.py inspect <link | TICKET-KEY> [--no-read]` prints what the board makes of a
  link — tenant, ids, window, the exact queries, and what they return.
- Demo mode shows every status across three tickets (`DEMO-210`, `DEMO-247`, `DEMO-213`; see `jira-intern/demo/README.md`).

## PR Readiness Reports

Ship/no-ship verdict per ticket-with-PR. Deterministic base in seconds
(`jira-intern/pr_report.py` → `reports/<KEY>.json`), optional AI enrichment on top. Rendered from
a fixed block vocabulary (callout/stats/table/cards/list/timeline/links/kv) with per-block
provenance (derived/ai). Bulk generation from the header menu; staleness by PR fingerprint. When Dynatrace links, a
Checkmarx scan or a failed Jenkins build say something about the ticket, the Verdict tab also carries an **Issue insight**
callout (see above).
`src/components/reports/PrReport.tsx`, `header/ReportsMenu.tsx`, `hooks/useReports.ts`,
`server/reports.mjs`. Details in `docs/AI-PIPELINE.md`.

**PDF export (Print → Save as PDF).** A 16:9 slide deck (13.33 × 7.5 in) built for casting: a
cover, the executive summary, then one coloured section per topic (gates, open items, code review,
evidence, proof, technical assessment, risk, appendix). No running footer or page numbers. Laid out
in three passes before the print dialog opens (`reports/PrReportPrint.tsx`): every block is
**measured** offscreen at true slide width; `reports/printPlan.ts` **paginates** by measured height
— tables split between rows only with the header repeated, list numbering continues, a two-column
composite too tall for one slide falls back to its parts, a nearly empty last slide is rebalanced
with the one before, and short sections share a slide; then `reports/printFit.ts` **fits** each
slide, enlarging sparse content (up to 1.3×) and shrinking dense content (down to 0.62×). Slides
are exactly one page and clip, so nothing ever spills onto the next page. **Look — chosen in Preferences → PDF report** (a Light / Colourful switch, saved on this device, used the next time you
export): **Light** is Google's presentation language (Material 3 / Google Slides) — white pages, a clean title slide,
Google's four-colour accent bar, Google's colour families in tonal pairs (50-shade container + dark ink), the M3 type scale on
an 8px grid, tonal 8px chips, outlined KPI tiles and cards, Material data tables, Google Sans → Roboto → system sans (`src/styles/slides-google.css`,
scoped to `.jb-pdf.jb-deck-light`); **Colourful** is the original deck — a coloured band and table header per section,
gradients, a dark title slide. Palettes: `PALETTE` in `PrReportPrint.tsx`; the deck is never glass (paper). A state chip
wraps inside its table cell instead of running into the next column.

## Daily kit

The header's **Daily kit** (Preferences → Features → **Daily kit**) tracks every ticket and prepares the meetings around the
work from the board's data. Its icon-only chip (the name is its label and tooltip) wears the lanes it summarises (In Progress blue → In Review purple → Done green, a
hairline rim and a faint wash — `.jb-kit-chip`, `pulse.ts::KIT_LANES`) with a three-ticket glyph (`KitIcon`), and a rose
badge counts the tickets that are blocked or have something failing (`pulse.ts::attentionCount`). The panel opens on a
**pulse strip** — six numbers (in flight, blocked, errors, struggling, reviews, done), each a shortcut to the tracker
filtered to it — above five tabs.
**Tracker** (the first tab): one card per ticket, in **threads** — a ticket with its sub-tasks (also those only nested under
it), its QA ticket and the tickets it links to on the board (never the epic) side by side under "Connected · n tickets", so
one update covers one piece of work (`pulse.ts::threadsOf`). Threads are grouped blocked → at risk → on track → not started →
done by the **owner's own** tickets; a QA ticket (`moveRules.isQaTicket` — raised for QA to work on) rides with the ticket it
tests, carries a QA tag, never ranks the list and never counts in the strip or the badge, and QA tickets with no ticket of
the owner's on the board sit last under **QA tickets**. One card per row, full width, as tall as its content — nothing is cut
(titles, comments, next steps in full; the board card's own next step stays one line). Connected tickets hang indented
under their lead on a rail. A card opens and closes from its title or chevron (done tickets start closed; **Expand all /
Collapse all**); closed it is one line with chips counting what is in its way. The panel takes most of the screen (88% of
its width, at most 92rem), the board showing on both sides. Open, a card splits (a container query) into **What is going on** — every signal, the dated history, the latest
comments in full (Jira mentions and wiki markup read as text) — and **Talking points**; on a very wide card the comments
get a column of their own between the two. **Talking points**: where it stands and for how long, each blocker, error, struggle, question and review need,
what is ready, a point per connected ticket on the lead, and the next step, with **Copy** for the list. This reorganisation
is the kit's alone: the board's lanes and cards are unchanged. Each card shows
the To Do → Done track with where the ticket is (a stopped one's segment turns rose; hover for the status history), how many
working days it has been there, how often it went back a lane and how many sprints it was carried over; then what is in its
way, most serious first — **blockers** (Blocked / On Hold, an open "is blocked by" link, a recent comment that says it is
waiting), **errors** (a failing Jenkins build and its stage, a Dynatrace failure with where it starts and the top message, an
open Checkmarx finding, a comment reporting an error), **struggles** (went back a lane, past the usual days for its lane —
In Progress 5, In Review 3, QA 3 — carried over, quiet for 4 working days), **questions** (from comments and the brief's open
questions) and **review** needs; the latest comments, each tagged by what it says; and its **Talking points**. Comments are classified by fixed, bounded word lists (no AI), from the last two weeks.
`src/lib/pulse.ts`, `components/kit/Tracker.tsx`.
**Stand-up** (since the last working day — Friday on a Monday: what moved, today's focus with each ticket's next step,
blockers with the latest comment — plus tickets blocked by a link or a comment — and watch-outs, which add Dynatrace
failures, bounce-backs, a lane held too long and error comments), **Review prep** (open PRs: ready to merge, needs your changes, waiting on
reviewers; failing builds and open scan findings; Done-gate gaps such as a missing QA ticket), **Sprint demo** (what the
active sprint finished, with its acceptance criteria as what to show, plus QA and review) and **Release notes** (completed
work in this sprint / 14 / 30 days, grouped new · fixed · operations). Each kit's sections are cards (a long one spans the
width; details as small chips), and the empty ones fold into one **All clear** note. The kit from the board shows at once — demo mode and
`file://` included; **Write with AI** has the AI intern write it up in detail — every ticket in a few spoken sentences, ready to say on a
call (house guide + `ai-intern/prompts/digest-<kind>.md`; the facts shown plus each ticket's notes — its talking points,
latest comments and acceptance criteria — scrubbed like a brief; shown as a card the panel's width, in two columns when wide) and **Copy** puts it on the clipboard for Teams, email or Confluence. Ticket keys
open the ticket. `src/lib/digest.ts`, `src/lib/pulse.ts`, `components/kit/` (`DailyKit`, `Tracker`, `KitSections`),
`worker.py::run_digest`; [AI-PIPELINE.md](AI-PIPELINE.md).

## AI briefs

Per-ticket summary at the top of the drawer (and in Raised row peeks). Written by the AI
intern's `summarize-active` pass; staleness = `aiSummaryAt` vs `lastUpdate`; ≤8 per pass;
raised rows queue after active tickets. Render path heals JSON-wrapped model output
(`unwrapBrief`). Toggle: Preferences → AI briefs; level None disables generation entirely.
A ticket with **evidence** (Dynatrace links read, a vulnerability-fix scan, a failed Jenkins build) gets a separate final
section — **Evidence from linked systems**: one bullet per source (`Dynatrace:` / `Checkmarx:` / `Jenkins:`) with the
specific numbers, names and messages, then *What this means: …*. The evidence reaches the model only as untrusted data, a
section that adds a number or an id the evidence does not hold is replaced by the deterministic one, and the brief is
rewritten when the evidence changes even though Jira's `updated` did not (`aiSummaryEvidence`). `evidence.py`,
`ai-intern/brief.py`; [AI-PIPELINE.md](AI-PIPELINE.md).
**Next step on cards.** Every brief ends with one concrete action (`Next step:` — "Ask a second reviewer on #412", "Raise the
QA ticket"), stored as `aiNextStep` and shown as a quiet line with a violet arrow under the card's title (full text in its
tooltip). Older briefs that already had a Next step bullet show it too. Preferences → **Next step on cards** turns it off;
it needs AI on and never shows on Done cards. `brief.next_step`, `format.ts::nextStepOf`, `TicketCard.tsx::NextStepLine`.
**The house guide.** Every AI prompt starts from `ai-intern/prompts/house-guide.md` — this board's lanes, move gates,
approvals, evidence and writing rules, with the board's own settings filled in — so the AI writes about *this* board.

## Header

- **Freshness pill** — when the intern last ran, coloured by staleness (`lib/format.ts::freshness`).
- **Sprint block** — active sprint name, dates, working-days-left, progress bar (`sprintStatus`).
- **Refresh board** — the quick daily fetch; the button IS its own progress bar (fill + x/y count
  from `.progress.json`). **Archive menu** — full/year/since/key rebuild with live progress and
  Stop. **Reports menu** — bulk PR-report generation with scope.
- **API keys** (key button beside Preferences; a dot on it: **red** when a saved key was rejected or denied, else **orange** when a service needs attention, else amber while the required Jira token is missing — hover or the aria-label says how many) → the API keys
  dialog, below.
- Preferences gear, help (?) → the help guide (`help/00-start-here.html`; plain pages, also open from disk), theme toggle. Switching
  theme is animated from that button: going dark, the dark theme spreads out of it; going light, the dark folds back into it —
  through a soft radial gradient edge (View Transitions API, `lib/themeTransition.ts` + "Theme switch" in `styles/glass.css`).
  Without the API the colours cross-fade; with Motion & animations off, or the OS asking for reduced motion, it just switches.
  **Dark theme:** near-black page with deeper sheets / menus / fields; the colour palette is shared with light, but every brand colour
  painted as text, icon, line or wash is lifted to a readable tone in dark (`lib/tone.ts` → `--tone-lift` in `styles/dark.css`),
  text selection and native controls follow the theme, and print / the PDF deck never lift.
- `src/components/header/Header.tsx`, `ArchiveMenu.tsx`, `ReportsMenu.tsx`.

## API keys

The one place to add tokens and keys — no file to edit by hand. One list, clustered by kind of service (`groups` in `setup/api-keys.json`: Atlassian · Code hosting · CI/CD & security · Observability · AI models) and alphabetical inside each cluster; the dialog is a Preferences-style split — a sidebar of the groups (set/total per group; each service shows a one-line `why`, ≤ 44 characters, and a **permanent health dot**, below) and a panel for the selected service with section cards: the full explanation (`details`) and **Test connection**, **Used by** / **Get it**, then one field per key. A service from
`setup/api-keys.json` (Jira — required, Atlassian Cloud, Bitbucket, Confluence, Jenkins, Checkmarx One, Dynatrace, Claude, Cursor, Gemini, OpenAI, GitHub): lit in the service's
colour when its non-optional keys are set, greyed when not. Each key has a kind — `secret` (masked), `url`, `email` or
`text` (shown in full) — and keys marked `planned` say **not used yet**: they can be saved before the integration that reads
them lands. Each key is one compact row (label · box · Save), with its hint underneath only when it has one; the browser's own
password-reveal button is hidden so there is a single eye. A row expands in place: why it is needed, **Used by**
chips, where to get it, and one field per key (the optional base-URL fields override `endpoints.*` from the config).
An unsaved key shows an empty box and a greyed Save; a saved key shows its **masked** value in the box (first 4 + bullets + last 4;
keys under 16 characters show bullets only, and the length is never revealed) with Save greyed until you type a new one.
Saving a key never removes another — a token goes only when you press Remove. A new secret is typed
as a password with an eye toggle; **Remove** (asks twice) clears a key. **Test** (a small chip on the expanded row, offered
once the service's non-URL keys are saved) checks the SAVED key and URL with one read-only call through the server
(`POST /api/keys/test`, `server/keycheck.mjs`) and shows the answer inline — green **✓ Connected · Signed in as … · 240 ms**,
red **✗ Key rejected (401)** / **Access denied (403)** / **Not found (404)**, amber **Can't reach host** / **Certificate not trusted**,
grey **Not configured: …** — plus a coloured dot on the collapsed row; saving one of the service's keys clears the stale answer.
**Dynatrace** (group *Observability*: a Platform token and the *Tenants* text field, `prod=abc12345,uat=def67890` — the first
part of your Dynatrace address; only those tenants are ever read) tests with the token alone when the tenants come from the
config: one tiny read-only query per listed tenant, answered **✓ Connected · 2 tenants**, or the worst failure with each tenant
named. The Checkmarx and Dynatrace panels also carry a fixed **Last fetch** line — what the latest fetch did with that source
(from `data.json → proofSources`).
**Health dots** — every service in the sidebar carries a dot that follows its latest REAL calls, made anywhere (the fetch, the AI worker, Test) without pressing Test again: green **working** · orange **needs attention** (wrong or unreachable URL, network, certificate, server error) · red **key rejected / access denied** · no dot = never called. A service turns orange or red the moment a real call fails and green again the moment one succeeds (a 404 on a single ticket or branch lookup is not a failure). The dot's space is always reserved, so rows never shift; hover for *Working · last OK 2h ago* or *Key rejected (401) since 09:14*. Only services whose keys are saved show a dot; a group header shows a count when something in it needs attention; the panel has a fixed-height *Live status* line under the Test result. The records come from `jira-intern/.health/` via `GET /api/keys/health` (polled every 20 s while the dialog is open, 60 s otherwise, paused while the tab is hidden, re-read right after a Test); a Test run here refines the dot at once. Demo mode shows a constant sample (a few green, one orange, one red), never your real health. A key that is saved but never used stays dot-less until something calls it.
GitHub (planned) is testable once its token is saved. The empty-state screen of a new install
(no `data.json` yet) has an **Add API keys first** button. Values are written to `setup/.env` by the server
(`GET`/`POST /api/keys`) — the browser never receives a full secret back. Hidden on `file://` (needs the server);
works in demo mode (it configures the machine, like Preferences).
`src/components/keys/ApiKeys.tsx`, `src/hooks/useApiKeys.ts`, `src/hooks/useKeyHealth.ts`, `src/lib/apiKeys.ts` (`healthTone`, `healthView`, `keysBadge`), `src/demo/health.ts`, `server/secrets.mjs`, `server/keycheck.mjs`, `server/health.mjs`, `jira-intern/_health.py`.

## Preferences

Overlay with three areas (`src/components/settings/Settings.tsx`):
- **Appearance** — theme auto/fixed/scheduled (+ day window).
- **Board sections** — one compact multi-select (`SectionPicker.tsx`) for the optional parts of the
  board: Blocked, On Hold, QA In Progress, Next Sprint, Completed archive, Raised by me. **A section
  switched off is gone**: its tickets are not on the board and not in any count (`inHiddenSection` in
  `lib/boardView.ts`), and the stat chip disappears. Blocked off with On Hold on leaves the column as
  On Hold alone; QA In Progress off leaves QA listing only what is waiting for QA. Hidden work still
  counts as work, so the empty-board celebration does not fire over it. The chosen ones show as coloured chips;
  the dropdown is a checklist with Select all / Clear, fully keyboard operable (↑↓ Home End, Space/Enter
  toggle; Esc closes only the list, not Preferences). Which keys count as sections is `SECTION_KEYS` in
  `Settings.tsx`; adding a section is one entry in `FEATURES` + its colour/icon in `FEATURE_STYLE` + one
  key there — never another switch card.
- **Features** — a switch per *behaviour* (drag to change status, demo mode, PR reports, AI briefs,
  shortcuts, refresh on open, auto-refresh, motion & animations, the AI-Ollama container), generated from
  `src/lib/settings.ts::FEATURES` (entry + colour/icon in `FEATURE_STYLE`; TypeScript enforces both).
  **Motion & animations** owns every decorative effect, not only movement. Off = a calm, flat, still board: opaque
  surfaces (no blur, sheen, rim, matte grain or reflection), no ambient background gradient, no pointer light, no hover / tap
  lifts, no card entrances or drawer slides, spinners run once, and the theme switch has no reveal. Column, badge and state
  colours stay. The CSS half is the "Motion & animations OFF" block in `styles/glass.css` plus the `jb-no-anim` rule in
  `styles/index.css`; framer-motion's half is `lib/motionPolicy.ts`.
- **Tools** — Reset, Export, Import, and Help, above AI. Reset and Import change the draft only; Save still commits it. Export downloads the draft as `jira-board-preferences.json` (Import takes any export, old name or new). The section line shows the last action, or the keyboard shortcuts (`/` search, `r` refresh, Esc close) when shortcuts are on.
- **AI** — one level, Low · Medium · High · Max, that sets timeout, cloud effort and which cloud models are selectable
  (output price per 1M: Low ≤ $1 · Medium ≤ $5 · High ≤ $10 · Max all; the rest greyed out — see AI-PIPELINE.md), backend
  local (Ollama tag dropdown, host-Ollama checkbox, model pulls with live progress) or cloud (provider / model — the models
  and the ⚠ costly line come from `ai-intern/cloud-models.json`), parallelism knob (PR reports 1–10 at once). The whole
  section is greyed out while **Features → AI** is off, which also disables every AI feature (briefs, report write-ups, model
  downloads, the AI-Ollama container).
- **Background jobs** — the server's schedules (active tickets, whole board, PR reports) and parallelism knobs. The section is
  greyed out while **Features → Background jobs** is off: nothing is started on a schedule and a fetch no longer launches the
  report pass by itself; a refresh or report you start yourself still runs. Switching it back on restarts every schedule from
  that moment. Server-relevant keys mirror to `jira-intern/.settings.json`.

## Live jobs & notifications

- `useInternJobs` — start/attach/watch daily, archive, raised and per-ticket refresh jobs with
  one shared status poller (`lib/statusPoller.ts`: 12s idle / 4s busy / 1s pulls; pauses when
  the tab is hidden). Toast lifecycle per job; stale-run attach on page load.
- Toasts (`useToasts` + `common/Toast.tsx`), run notices dock (`common/NoticesDock.tsx`),
  stale-data handling via the freshness pill. Preferences → Notifications sets how long a PLAIN toast stays and how many
  show at once. A toast with a button (Undo after a move, Move anyway) is a **priority** toast: it never waits for a slot
  (it takes the place of the oldest plain one), it is never pushed out by a plain one, and it stays twice the Preferences time,
  at least 12 s (`useToasts::toastSeconds`). Every toast's clock pauses while the pointer or keyboard focus is on the
  stack and while the tab is hidden, then resumes with the time it had left (at least 1.5 s). The refresh a move queues
  is quiet — no "Fetching… / updated" toasts to crowd out the Undo — and only speaks up if it fails.
- Toasts **stack like a deck** (Sonner's pattern): the front one is readable, up to two more peek out above it, a little
  smaller; hover the stack (or Tab into it) and it opens into a list. A toast with a button (Undo, Move anyway) always sits
  in front, so its button never hides behind a newer plain toast (`Toast.tsx::stackOrder` / `stackLayout`, tested).
- The board's first paint **cascades in**, each lane's cards 35 ms apart (`.jb-board-intro`, once per page load — never
  on a search or view switch; off under reduce-motion and the Motion switch).
- **Swipe a toast to the right** to dismiss it (the front one, or any while the stack is open) — a flick is enough; it leaves the way it was thrown. A dismissed (×) or
  timed-out toast sinks as before.

## Keyboard & accessibility

`/` focuses search, `r` refreshes, Esc closes the top layer; disabled while typing/overlays and
toggleable. Reduce-motion honoured via the animations toggle (`jb-no-anim`). Colour is never the
only signal (labels/glyphs everywhere). See `help/legal-privacy-and-accessibility.html#a11y` for the public statement.
