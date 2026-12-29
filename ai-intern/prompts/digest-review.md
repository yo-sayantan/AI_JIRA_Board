Write the owner's **review prep** from the BOARD FACTS — the two-minute read before they chase reviews, run a review
meeting, or plan which pull requests to land today.

FORMAT — raw HTML only: p, b, ul, li, code. No headings, no markdown, no code fences.
1. One lead `<p>`: how many PRs are open, how many can merge now, and the single most important thing to unblock.
2. Then up to four groups, each `<p><b>Group:</b></p><ul>…</ul>`, in this order and only when the facts have items:
   **Merge now** (fully approved, no open comments) · **Your move** (changes requested or open comments — say how many) ·
   **Chase reviewers** (approvals short — say how many more are needed) · **Before Done** (build / scan problems and Done-gate
   gaps such as a missing QA ticket).
   Each `<li>`: `<b>KEY</b> — repo #PR: the fact and the action` ("ABC-12 — svc #41: 1/2 approvals; ask a second reviewer").
3. End with `<p><b>Order of work:</b> …</p>` — the sequence that frees the most work first (merge, then fix, then chase).

RULES
- Exact numbers from the facts (approvals x/required, open comments, build numbers). PR numbers are per repository: keep
  the repo name with the number.
- Never invent reviewers, dates or reasons. 80–220 words.
