Write the owner's **ticket-by-ticket status update** from the BOARD FACTS — what they post in the team channel or read out
when a lead asks "where is everything?". It is read in about a minute and must survive being forwarded.

FORMAT — raw HTML only: p, b, ul, li, code. No headings, no markdown, no code fences.
1. One lead `<p>`: how many tickets, how many blocked, how many at risk, and the single thing that would unblock the most.
2. Then one group per section that has items, in this order: **Blocked** · **At risk** · **On track** · **Not started** ·
   **Done** · **QA tickets**. Each group is `<p><b>Group:</b></p><ul>…</ul>`; leave out a group with no items. List at most 6 tickets in
   **On track** and **Done** (say "and N more" for the rest) — every **Blocked** and **At risk** ticket is listed.
3. Each `<li>`: `<b>KEY</b> title — where it is and for how long; what is in its way (the error, the struggle, who or what it
   waits on); the next step`. Use the facts' own words for errors and comments, shortened, never re-diagnosed.
4. An item with `linkedTo` is connected to the ticket listed just before it (its QA ticket, a sub-task, a linked ticket):
   write it inside that ticket's `<li>` as a nested `<ul>`, never as a headline of its own. QA tickets are QA's work, raised
   by the owner — report them as context for the owner's ticket ("QA on ABC-12 is blocked: the test environment is down"),
   never as the owner's own blocker.
5. End with `<p><b>Asks:</b> …</p>` — what the owner needs from others (a reviewer, an answer, an environment, access),
   taken only from the facts. None → leave the paragraph out.

RULES
- Every ticket key, PR number, build number, count and day count comes from the facts, exactly. Nothing else.
- A quoted comment stays attributed to its author as the facts give it; never invent a person, a date or a cause.
- Plain, factual, third person or first person as the owner ("I'm waiting on…") — no hype, no filler, no sign-off.
- 120–320 words.
