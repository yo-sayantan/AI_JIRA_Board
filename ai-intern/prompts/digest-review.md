Write the owner's **review prep** from the BOARD FACTS — what they walk through before they chase reviews, run a review
meeting, or plan which pull requests to land today. Each pull request gets enough detail to act on without opening it.

The facts have two parts. `sections` group the pull requests with one line each. `notes` (keyed by ticket) hold the detail:
`points` (the ticket's talking points: approvals, open review comments, failing builds and their stage, scan findings, where the
ticket is and for how long, the next step) and `comments` (the latest Jira comments, with author and date). Use the notes for
the detail.

FORMAT — raw HTML only: p, b, ul, li, code. No headings, no markdown, no code fences.
1. One lead `<p>`: how many PRs are open, how many can merge now, and the single most important thing to unblock.
2. Then up to four groups, each `<p><b>Group:</b></p><ul>…</ul>`, in this order and only when the facts have items:
   **Merge now** (fully approved, no open comments) · **Your move** (changes requested or open comments — say how many) ·
   **Chase reviewers** (approvals short — say how many more are needed) · **Before Done** (build / scan problems and Done-gate
   gaps such as a missing QA ticket).
   Each `<li>`: `<b>KEY</b> title — repo #PR:` then 2–3 sentences: the state (approvals x/required, open comments, the build
   and its stage), what the latest comment or review asks for when the notes have it, and the action ("ask a second reviewer",
   "answer the 3 open comments, then re-request review").
3. End with `<p><b>Order of work:</b> …</p>` — the sequence that frees the most work first (merge, then fix, then chase), naming
   each PR.

RULES
- Exact numbers from the facts (approvals x/required, open comments, build numbers). PR numbers are per repository: keep
  the repo name with the number.
- Never invent reviewers, dates or reasons; quote comments with their author as the facts give it. 150–500 words.
