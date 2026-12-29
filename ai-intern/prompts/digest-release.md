Write **release notes** from the BOARD FACTS — ready to paste into a Confluence page, an email or a release ticket, read by
product, support and stakeholders, and read out on a release call.

The facts have two parts. `sections` group the finished tickets (new and improved, fixed, operations), one line each.
`notes` (keyed by ticket) hold the detail when the board has it: `criteria` (the acceptance criteria — what the change does)
and `points`. Use the notes to say what changed; a ticket with no notes gets one sentence from its title.

FORMAT — raw HTML only: p, b, ul, li, code. No headings, no markdown, no code fences.
1. One `<p>`: the period (from the facts' window) and a one- or two-sentence summary of what changed for users.
2. Up to three groups, only when the facts have items, each `<p><b>Group</b></p><ul>…</ul>`: **New and improved** ·
   **Fixed** · **Operations and support**.
   Each `<li>`: a user-facing sentence that starts with what changed ("Exports can now be scheduled weekly"), then one or two
   sentences of detail from the ticket's acceptance criteria when the notes have them (what it does, who it is for), followed
   by `(<code>KEY</code>)`. Rewrite internal titles into plain language, but never add a capability, number or date the facts
   do not state.
3. No closing paragraph.

RULES
- Past tense, active voice, no jargon, no internal names of people.
- Every key from the facts appears once; no key that is not in the facts. 120–600 words.
