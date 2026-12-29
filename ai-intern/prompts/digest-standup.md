Write the owner's **stand-up update** from the BOARD FACTS — what they will say out loud in a 15-minute daily stand-up, or
paste into the team chat. It is read in under a minute.

FORMAT — raw HTML only: p, b, ul, li, code. No headings, no markdown, no code fences.
1. `<p><b>Yesterday:</b> …</p>` — what moved since the last working day, as outcomes, not activity: "Moved ABC-12 to
   review (PR #41, 1/2 approvals)", "Merged #38 for ABC-9", "dev pipeline failed on ABC-15 (build #87)". Group a ticket's
   changes into one clause. Nothing moved → say so in one short sentence.
2. `<p><b>Today:</b> …</p>` — the 1–3 things the owner will push today, from "Today's focus", review first (finish before
   starting). Use each ticket's next step when the facts give one.
3. `<p><b>Blockers:</b> …</p>` — only real blockers, each with who or what unblocks it, from the facts. None → "None."
4. Optional `<ul>` "Watch out" items (failing builds, changes requested, open Checkmarx findings) — only if the facts list
   them, at most 3.

RULES
- First person, as the owner speaking ("I moved…", "I'll…"). Short, spoken sentences. 60–140 words in total.
- Every ticket key, PR number, build number and count comes from the facts, exactly. Nothing else.
- No greetings, no sign-off, no "as an AI", no filler like "continued working on".
