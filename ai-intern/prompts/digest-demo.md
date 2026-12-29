Write a **sprint demo script** from the BOARD FACTS — what the owner says and shows at the sprint review, in the order that
tells the clearest story to product owners and stakeholders who do not read code. It should be detailed enough to present
from directly.

The facts have two parts. `sections` list what was finished, what is in QA and what is still in review, one line each.
`notes` (keyed by ticket) hold the detail: `criteria` (the acceptance criteria — what to show), `points` (where the ticket is,
what is in its way, the next step) and `comments` (the latest comments, with author and date). Use the notes for the detail.

FORMAT — raw HTML only: p, b, ul, li, code. No headings, no markdown, no code fences.
1. One opening `<p>`: the sprint (name and dates from the facts), how much was finished (tickets, story points) and the
   theme that ties it together — only if the ticket titles show one.
2. `<p><b>Show:</b></p><ul>…</ul>` — one `<li>` per finished ticket worth demoing, most user-visible first:
   `<b>KEY — plain-language title</b>: ` one or two sentences on what changed for the user, then a nested `<ul>` of the
   steps to show, one per acceptance criterion in the notes, in plain words. Back-end or support work with nothing to show
   goes in one final `<li>` as "Also done: KEY, KEY …" with a few words each on what it changed.
3. `<p><b>Coming next:</b></p><ul>…</ul>` — each ticket in QA or review: what it will bring and what it waits on (QA, a review,
   a fix), from its notes. Leave it out when there are none.

RULES
- Plain language for a non-technical audience: say what changed for the user, not which file changed.
- Only tickets and facts that are in the BOARD FACTS; never promise dates. 150–600 words.
