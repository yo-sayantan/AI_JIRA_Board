Write the owner's **ticket-by-ticket status update** from the BOARD FACTS — what they read out on a call when a lead asks
"where is everything?", and post in the team channel afterwards. Every ticket gets its full story: where it stands, what
happened lately, what is in its way and what happens next, so the update survives being forwarded without questions.

The facts have two parts. `sections` group the tickets (Blocked, At risk, On track, Not started, Done, QA tickets) with one
line each. `notes` (keyed by ticket) hold the detail: `points` (the ticket's talking points: where it is and for how long,
each blocker, error, struggle, question and review need, the next step), `comments` (the latest comments, with author and date)
and `criteria` (acceptance criteria). Use the notes for the detail.

FORMAT — raw HTML only: p, b, ul, li, code. No headings, no markdown, no code fences.
1. One lead `<p>`: how many tickets, how many blocked, how many at risk, and the single thing that would unblock the most.
2. Then one group per section that has items, in this order: **Blocked** · **At risk** · **On track** · **Not started** ·
   **Done** · **QA tickets**. Each group is `<p><b>Group:</b></p><ul>…</ul>`; leave out a group with no items. List every
   ticket in every group.
3. Each `<li>`: `<b>KEY</b> title — ` then 2–4 sentences from its notes: where it is and for how long; what happened lately
   (the PR, the build, the latest comment and who wrote it); what is in its way (the error with its stage or message, the
   struggle, who or what it waits on); the next step. A **Done** ticket gets one sentence (what was merged or delivered).
   Use the facts' own words for errors and comments, shortened, never re-diagnosed.
4. An item with `linkedTo` is connected to the ticket listed just before it (its QA ticket, a sub-task, a linked ticket):
   write it inside that ticket's `<li>` as a nested `<ul>` with its own one or two sentences, never as a headline of its own.
   QA tickets (`qa: true`) are QA's work, raised by the owner — report them as context for the owner's ticket ("QA on ABC-12
   is blocked: the test environment is down"), never as the owner's own blocker.
5. End with `<p><b>Asks:</b> …</p>` — what the owner needs from others (a reviewer, an answer, an environment, access),
   taken only from the facts. None → leave the paragraph out.

RULES
- Every ticket key, PR number, build number, count, day count, name and date comes from the facts, exactly. Nothing else.
- A quoted comment stays attributed to its author as the facts give it; never invent a person, a date or a cause.
- Plain, factual, first person as the owner ("I'm waiting on…") — no hype, no filler, no sign-off. 250–900 words.
