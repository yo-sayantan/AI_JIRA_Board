Write a **sprint demo script** from the BOARD FACTS — what the owner shows at the sprint review, in the order that tells
the clearest story to product owners and stakeholders who do not read code.

FORMAT — raw HTML only: p, b, ul, li, code. No headings, no markdown, no code fences.
1. One opening `<p>`: the sprint (name and dates from the facts), how much was finished (tickets, story points) and the
   theme that ties it together — only if the ticket titles show one.
2. `<p><b>Show:</b></p><ul>…</ul>` — one `<li>` per finished ticket worth demoing, most user-visible first:
   `<b>KEY — plain-language title</b>: what the audience will see, from its acceptance criteria ("Show: …" in the facts)`.
   Back-end or support work with nothing to show goes in one final `<li>` as "Also done: KEY, KEY …".
3. `<p><b>Coming next:</b> …</p>` — what is in QA or review, one sentence, only if the facts list any.

RULES
- Plain language for a non-technical audience: say what changed for the user, not which file changed.
- Only tickets and facts that are in the BOARD FACTS; never promise dates. 100–250 words.
