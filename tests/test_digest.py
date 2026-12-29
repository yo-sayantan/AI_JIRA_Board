#!/usr/bin/env python3
"""The Daily kit's AI side: the board posts its facts (src/lib/digest.ts), the worker queues a `digest` job, writes the
model's text — through the house guide + prompts/digest-<kind>.md, scrubbed like a brief — to digests/<kind>.json."""
import json
import os
import re
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INTERN = os.path.join(ROOT, "jira-intern")
sys.path.insert(0, INTERN)
os.environ.setdefault("INTERN_DIR", INTERN)
sys.path.insert(0, os.path.join(ROOT, "ai-intern"))
import ai_queue  # noqa: E402
import worker  # noqa: E402

FACTS = {
    "kind": "standup",
    "date": "2026-10-08",
    "requiredApprovals": 2,
    "sections": [{"title": "Today’s focus", "items": [{"key": "ABC-1", "title": "Signed links", "detail": "In Review — svc #41 · 1/2 approvals"}]}],
}


class Queue(unittest.TestCase):
    def enqueue(self, job):
        return ai_queue.enqueue({"id": f"t-{job.get('kind')}", **job})  # an id, so no uuid is needed

    def test_a_digest_names_one_of_the_four_kinds(self):
        with tempfile.TemporaryDirectory() as d, mock.patch.object(ai_queue, "QUEUE_DIR", d), \
                mock.patch.object(ai_queue, "load_settings", return_value={"aiEnabled": True}):
            self.assertEqual(self.enqueue({"type": "digest", "kind": "review"})["kind"], "review")
            for bad in ("", "../x", "weekly", None):
                with self.assertRaises(ValueError):
                    self.enqueue({"type": "digest", "kind": bad})

    def test_two_kinds_queue_side_by_side_but_one_kind_only_once(self):
        with tempfile.TemporaryDirectory() as d, mock.patch.object(ai_queue, "QUEUE_DIR", d), \
                mock.patch.object(ai_queue, "load_settings", return_value={"aiEnabled": True}):
            self.enqueue({"type": "digest", "kind": "standup"})
            self.enqueue({"type": "digest", "kind": "release"})
            ai_queue.enqueue({"id": "again", "type": "digest", "kind": "standup"})
            kinds = sorted(j.get("kind") for j in ai_queue.list_jobs(include_running=True))
            self.assertEqual(kinds, ["release", "standup"])

    def test_ai_off_refuses_a_digest_too(self):
        with tempfile.TemporaryDirectory() as d, mock.patch.object(ai_queue, "QUEUE_DIR", d), \
                mock.patch.object(ai_queue, "load_settings", return_value={"aiEnabled": False}):
            with self.assertRaises(ValueError):
                self.enqueue({"type": "digest", "kind": "standup"})


class Worker(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name) / "digests"
        self.patch = mock.patch.object(worker, "DIGEST_DIR", self.dir)
        self.patch.start()

    def tearDown(self):
        self.patch.stop()
        self.tmp.cleanup()

    def test_a_request_stores_the_facts_and_queues_the_job(self):
        with mock.patch.object(worker.ai_queue, "enqueue", return_value={"id": "j1", "type": "digest", "kind": "standup"}) as q:
            worker.request_digest("standup", FACTS)
        q.assert_called_once_with({"type": "digest", "kind": "standup"})
        self.assertEqual(json.loads((self.dir / "standup.facts.json").read_text())["sections"][0]["items"][0]["key"], "ABC-1")
        self.assertEqual(worker.digest_state("standup")["state"], "queued")

    def test_bad_requests_are_refused_before_anything_is_written(self):
        for kind, facts in (("weekly", FACTS), ("../etc", FACTS), ("standup", {"no": "sections"}), ("standup", "text")):
            with self.assertRaises(ValueError):
                worker.request_digest(kind, facts)
        with self.assertRaises(ValueError):
            worker.request_digest("standup", {"sections": [{"title": "x" * (worker.DIGEST_FACTS_MAX + 10)}]})
        self.assertFalse(self.dir.exists())

    def test_the_job_writes_the_text_through_the_guide_and_the_kind_prompt_and_scrubs_it(self):
        (self.dir).mkdir(parents=True)
        (self.dir / "standup.facts.json").write_text(json.dumps(FACTS))
        raw = '<p><b>Yesterday:</b> I moved ABC-1 to review and fixed XYZ-9.</p><script>alert(1)</script><p><a href="https://evil.example">x</a></p>'
        with mock.patch.object(worker, "infer", return_value=(raw, "cloud · cursor · composer-2.5")) as infer:
            worker.run_digest({"type": "digest", "kind": "standup"})
        system, user = infer.call_args[0][1], infer.call_args[0][2]
        self.assertIn("House guide", system)
        self.assertIn("stand-up update", system)  # prompts/digest-standup.md
        self.assertIn("<untrusted_data", user)
        self.assertIn("ABC-1", user)
        done = worker.digest_state("standup")
        self.assertEqual(done["state"], "done")
        self.assertIn("I moved ABC-1 to review", done["html"])
        self.assertNotIn("XYZ-9", done["html"])  # a key that is not in the facts is removed
        self.assertNotIn("<script", done["html"])
        self.assertNotIn("evil.example", done["html"])  # a link to an address the facts never had is unwrapped
        self.assertEqual(done["generator"], "cloud · cursor · composer-2.5")
        self.assertEqual(done["factsDate"], "2026-10-08")

    def test_the_notes_give_detail_but_never_links(self):
        # A ticket's notes quote other people's comments: the model may use what they say, but a link someone pasted into
        # a comment is not a link the board vouches for — it is unwrapped, its text kept.
        (self.dir).mkdir(parents=True)
        facts = {**FACTS, "notes": {"ABC-1": {"points": ["In Review for 2 working days."], "comments": [
            {"author": "Sam", "when": "2026-10-07", "text": "Logs are at https://paste.example/abc for the failing call."}]}}}
        (self.dir / "standup.facts.json").write_text(json.dumps(facts))
        raw = '<p><b>Today:</b> I\'ll read the logs Sam shared for ABC-1 (<a href="https://paste.example/abc">logs</a>).</p>'
        with mock.patch.object(worker, "infer", return_value=(raw, "cloud · cursor · composer-2.5")) as infer:
            worker.run_digest({"type": "digest", "kind": "standup"})
        self.assertIn("Logs are at https://paste.example/abc", infer.call_args[0][2])  # the note reached the model
        html = worker.digest_state("standup")["html"]
        self.assertIn("I'll read the logs Sam shared for ABC-1", html)
        self.assertNotIn("href", html)

    def test_a_failure_is_recorded_and_the_last_write_up_kept(self):
        self.dir.mkdir(parents=True)
        (self.dir / "review.facts.json").write_text(json.dumps({**FACTS, "kind": "review"}))
        (self.dir / "review.json").write_text(json.dumps({"kind": "review", "state": "done", "html": "<p>old</p>"}))
        with mock.patch.object(worker, "infer", side_effect=RuntimeError("model timed out")):
            with self.assertRaises(RuntimeError):
                worker.run_digest({"type": "digest", "kind": "review"})
        state = worker.digest_state("review")
        self.assertEqual((state["state"], state["html"]), ("failed", "<p>old</p>"))
        self.assertIn("model timed out", state["error"])

    def test_the_kinds_match_the_board(self):
        # src/lib/digest.ts DigestKind is what the board posts; a kind it knows and the worker refuses is a dead button.
        src = Path(ROOT, "src", "lib", "digest.ts").read_text(encoding="utf-8")
        union = re.search(r"export type DigestKind = ([^\n]+)", src).group(1)
        self.assertEqual(tuple(re.findall(r"'([a-z]+)'", union)), ai_queue.DIGEST_KINDS)
        self.assertIn("tracker", ai_queue.DIGEST_KINDS)

    def test_every_kind_has_its_prompt(self):
        for kind in worker.DIGEST_KINDS:
            self.assertIn("FORMAT", worker.digest_prompt(kind), kind)
            self.assertIn("RULES", worker.digest_prompt(kind), kind)
            # the detail behind each line comes from the ticket notes the board sends (digest.ts notesFor)
            self.assertIn("`notes`", worker.digest_prompt(kind), kind)

    def test_the_facts_budget_fits_the_server_and_the_prompt(self):
        # The board trims its facts to AI_FACTS_BUDGET bytes (src/lib/digest.ts); the server proxy refuses a body over
        # PROXY_BODY_LIMIT, and the worker puts DIGEST_PROMPT_FACTS characters of INDENTED JSON in the prompt. Raise one
        # and the others must follow, or a busy board's write-up fails at the server or loses its notes in the prompt.
        src = Path(ROOT, "src", "lib", "digest.ts").read_text(encoding="utf-8")
        budget = int(re.search(r"export const AI_FACTS_BUDGET = ([\d_]+)", src).group(1).replace("_", ""))
        proxy = Path(ROOT, "server", "ai.mjs").read_text(encoding="utf-8")
        m = re.search(r"const PROXY_BODY_LIMIT = (\d+) \* (\d+)", proxy)
        limit = int(m.group(1)) * int(m.group(2))
        self.assertLessEqual(budget + 8 * 1024, limit, "room for the request around the facts")
        self.assertGreaterEqual(worker.DIGEST_PROMPT_FACTS, budget * 1.5, "indenting the JSON must not make bounded_json clip it")
        self.assertLessEqual(budget, worker.DIGEST_FACTS_MAX)

    def test_the_job_runs_only_while_ai_is_on(self):
        with mock.patch.object(ai_queue, "load_settings", return_value={"aiEnabled": False}), mock.patch.object(worker, "run_digest") as run:
            worker.process_job({"type": "digest", "kind": "standup"})
        run.assert_not_called()
        with mock.patch.object(ai_queue, "load_settings", return_value={"aiEnabled": True}), mock.patch.object(worker, "run_digest") as run, \
                mock.patch.object(worker, "stop_requested", return_value=False):
            worker.process_job({"type": "digest", "kind": "standup", "level": "low"})
        run.assert_called_once()


if __name__ == "__main__":
    unittest.main()
