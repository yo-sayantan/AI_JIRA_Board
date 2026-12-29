Write the owner's **stand-up update** from the BOARD FACTS — what they say out loud on the team call and can paste into the
team chat afterwards. It must carry enough detail that nobody has to ask a follow-up question: for every ticket, what
happened, where it is now, what is in its way and what happens next.

The facts have two parts. `sections` are the stand-up's lists (what moved, today's focus, blockers, watch-outs) — one line
per ticket. `notes` (keyed by ticket) hold the detail behind each line: `points` (the ticket's talking points: where it is and
for how long, each blocker, error, struggle, question and review need, the next step), `comments` (the latest comments, with
author and date) and `criteria` (acceptance criteria). Use the notes for the detail; the sections decide which ticket goes where.

FORMAT — raw HTML only: p, b, ul, li, code. No headings, no markdown, no code fences.
1. `<p><b>Yesterday:</b></p><ul>…</ul>` — one `<li>` per ticket that moved since the last working day: `<b>KEY</b> title —
   what changed (the move, the PR opened or merged, the build, the comment that mattered) and where that leaves it`. Group a
   ticket's changes into one item. Nothing moved → `<p><b>Yesterday:</b> Nothing moved on the board.</p>`.
2. `<p><b>Today:</b></p><ul>…</ul>` — one `<li>` per ticket in today's focus, review first (finish before starting): what the
   owner will do on it, the next step from its notes, and what that step depends on (a reviewer, QA, a build, an answer).
3. `<p><b>Blockers:</b></p><ul>…</ul>` — one `<li>` per blocker: what is blocked and since when, the cause as the ticket or
   its comments state it (quote the comment's author: "Asha wrote that …"), who or what unblocks it, and what the owner asks
   for. A blocker with no reason written says so. None → `<p><b>Blockers:</b> None.</p>`.
4. `<p><b>Watch out:</b></p><ul>…</ul>` — every watch-out the facts list (failing builds with the stage, Dynatrace failures,
   changes requested, open Checkmarx findings, bounce-backs, tickets held too long), each with its detail and what is being
   done about it. Leave it out when there are none.
5. `<p><b>Asks:</b> …</p>` — what the owner needs from the team today (a review, an answer, an environment, a decision), only
   from the facts. Leave it out when there is nothing to ask.

RULES
- First person, as the owner speaking ("I moved…", "I'll…", "I'm waiting on…"). Short spoken sentences, 2–4 per ticket where
  the notes give that much — never a bare key and status.
- Cover every ticket in the sections. QA tickets (`qa: true`) are QA's work, raised by the owner: report them as context for
  the owner's ticket ("QA on ABC-12 is blocked: …"), never as the owner's own work or blocker.
- Every ticket key, PR number, build number, count, day count, name and date comes from the facts, exactly. Comments and
  points are quoted or shortened, never re-diagnosed; never invent a cause, a person, a date or a plan.
- No greetings, no sign-off, no "as an AI", no filler like "continued working on". 200–600 words.
