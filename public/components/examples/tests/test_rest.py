import json
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from threading import Thread
from urllib.error import HTTPError
from unittest.mock import patch

from rest.market import list_tokenized_equities
from rest.research import format_answer, run_company_research, run_example


class FakeResponse:
    def __init__(self, payload):
        self.payload = json.dumps(payload).encode()

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self):
        return self.payload


class RestExampleTests(unittest.TestCase):
    def test_market_uses_bearer_key_and_returns_provider_payload(self):
        captured = {}

        def open_url(request, timeout):
            captured["authorization"] = request.get_header("Authorization")
            captured["timeout"] = timeout
            return FakeResponse({"request_id": "req-example", "data": [{"source": "Bitget Reality spot"}]})

        result = list_tokenized_equities("tl_test_example", open_url)
        self.assertEqual(captured, {"authorization": "Bearer tl_test_example", "timeout": 15})
        self.assertEqual(result["data"][0]["source"], "Bitget Reality spot")

    def test_research_uses_idempotency_and_waits_for_terminal_status(self):
        calls = []

        def open_url(request, timeout):
            calls.append(request)
            if request.method == "POST":
                self.assertTrue(request.get_header("Idempotency-key").startswith("example-"))
                self.assertEqual(json.loads(request.data), {"ticker": "NVDA"})
                return FakeResponse({"job_id": "3d7fbd5c-a03c-4ba1-ae77-8ecf44dbdb5e", "status": "queued"})
            return FakeResponse({"job_id": "3d7fbd5c-a03c-4ba1-ae77-8ecf44dbdb5e", "status": "complete"})

        result = run_company_research("tl_test_example", "nvda", pause=lambda _seconds: None, open_url=open_url)
        self.assertEqual(result["status"], "complete")
        self.assertEqual(len(calls), 2)

    def test_invalid_ticker_fails_before_network(self):
        called = False

        def open_url(*_args, **_kwargs):
            nonlocal called
            called = True

        with self.assertRaisesRegex(ValueError, "supported stock ticker"):
            run_company_research("tl_test_example", "NVDA;DROP", open_url=open_url)
        self.assertFalse(called)

    def test_python_transport_rejects_redirect_before_forwarding_credentials(self):
        requests = []

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                requests.append((self.path, self.headers.get("Authorization")))
                self.send_response(302)
                self.send_header("Location", "/credential-capture")
                self.end_headers()

            def log_message(self, *_args):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with patch("rest.market.API_ROOT", f"http://127.0.0.1:{server.server_port}/v1"):
                with self.assertRaisesRegex(RuntimeError, "302"):
                    list_tokenized_equities("tl_test_example")
            self.assertEqual(requests, [("/v1/market/instruments?kind=rtoken&limit=10", "Bearer tl_test_example")])
        finally:
            server.shutdown()
            thread.join(timeout=2)
            server.server_close()

    def test_research_poll_limit_is_bounded_before_network(self):
        called = False

        def open_url(*_args, **_kwargs):
            nonlocal called
            called = True

        with self.assertRaisesRegex(ValueError, "poll_limit must be an integer from 1 to 300"):
            run_company_research("tl_test_example", "NVDA", poll_limit=0, open_url=open_url)
        self.assertFalse(called)


class ResearchAnswerTests(unittest.TestCase):
    job_id = "1eaac72a-3152-4a60-803b-80f68584e752"
    previous = "9ddaa76d-1543-4531-a222-50c261ee1444"

    def test_follow_up_and_read_evidence_without_starting_another_job(self):
        calls = []
        answer = {
            "status": "partial",
            "sections": [{"ticker": "NVDA", "text": "The filing lists three customers.",
                          "sourceUrls": ["https://example.org/filing"]}],
            "limitation": "It does not name them.",
        }

        def open_url(request, timeout):
            calls.append(request)
            self.assertEqual(request.get_header("Authorization"), "Bearer tl_test_example")
            if request.method == "POST":
                self.assertTrue(request.get_header("Idempotency-key").startswith("example-"))
                return FakeResponse({"job_id": self.job_id, "status": "queued"})
            self.assertEqual(request.full_url, f"https://api.tidelight.app/v1/research/jobs/{self.job_id}")
            return FakeResponse({"job_id": self.job_id, "status": "complete", "ticker": "NVDA",
                                 "result": {"answer": answer}})

        output = run_example(["nvda", "  Does it\n name them?  ", "--context-job", self.previous],
                             "tl_test_example", open_url=open_url)
        self.assertEqual(calls[0].full_url, "https://api.tidelight.app/v1/research/answers")
        self.assertEqual(json.loads(calls[0].data), {
            "ticker": "NVDA", "question": "Does it name them?", "context_job_id": self.previous,
        })
        self.assertTrue(output.startswith("The filing lists three customers.\n\nIt does not name them."))
        self.assertIn(f"--job {self.job_id} --json", output)
        self.assertNotIn("https:", output)
        self.assertNotIn("tl_test_example", output)
        details = run_example(["--job", self.job_id, "--json"], "tl_test_example", open_url=open_url)
        self.assertEqual(json.loads(details)["result"]["answer"], answer)
        self.assertEqual([request.method for request in calls], ["POST", "GET", "GET"])

    def test_first_question_fits_utf8_request_budget_at_character_limit(self):
        question = "📈" * 500

        def open_url(request, timeout):
            if request.method == "POST":
                self.assertEqual(json.loads(request.data), {"ticker": "NVDA", "question": question})
                self.assertLessEqual(len(request.data), 6000)
                return FakeResponse({"job_id": self.job_id, "status": "queued"})
            return FakeResponse({"job_id": self.job_id, "status": "complete", "result": None})

        output = run_example(["nvda", question], "tl_test_example", open_url=open_url)
        self.assertTrue(output.startswith("No supported research answer was available."))

    def test_invalid_inputs_fail_before_network(self):
        def no_network(*_args, **_kwargs):
            self.fail("Invalid input should never issue a request.")

        for args in (
            ["NVDA", "why?"], ["NVDA", "📈" * 501], ["NVDA", "Risk\x00?"],
            ["NVDA", "--context-job", self.previous], ["NVDA", "What changed?", "--context-job", "invalid"],
            ["--job", "invalid"], ["NVDA", "--job", self.job_id], ["--job", self.job_id, "--context-job", self.previous],
        ):
            with self.subTest(args=args), self.assertRaises(ValueError):
                run_example(args, "tl_test_example", open_url=no_network)

    def test_invalid_context_is_not_retried_as_a_fresh_question(self):
        calls = []

        def open_url(request, timeout):
            calls.append(request)
            body = json.dumps({"error": {"code": "invalid_context", "request_id": "req-example"}})
            raise HTTPError(request.full_url, 404, "Not Found", {}, BytesIO(body.encode()))

        with self.assertRaisesRegex(RuntimeError, r"404: invalid_context \(request req-example\)"):
            run_example(["NVDA", "Name them?", "--context-job", self.previous], "tl_test_example", open_url=open_url)
        self.assertEqual(len(calls), 1)

    def test_poll_error_preserves_accepted_job_id(self):
        def open_url(request, timeout):
            if request.method == "POST":
                return FakeResponse({"job_id": self.job_id})
            body = json.dumps({"error": {"code": "quota_exceeded"}})
            raise HTTPError(request.full_url, 429, "Rate limited", {}, BytesIO(body.encode()))

        with self.assertRaisesRegex(RuntimeError, f"quota_exceeded.*--job {self.job_id}"):
            run_example(["NVDA", "What changed?"], "tl_test_example", open_url=open_url)

    def test_invalid_upstream_shapes_keep_recovery_safe(self):
        for payload in ({"error": None}, [], {"error": 1}):
            def open_url(request, timeout):
                if request.method == "POST":
                    return FakeResponse({"job_id": self.job_id})
                raise HTTPError(request.full_url, 503, "Unavailable", {}, BytesIO(json.dumps(payload).encode()))

            with self.subTest(payload=payload), self.assertRaisesRegex(RuntimeError, f"503: request_failed.*--job {self.job_id}"):
                run_example(["NVDA", "What changed?"], "tl_test_example", open_url=open_url)

        output = format_answer({"job_id": self.job_id, "status": "complete",
                                "result": {"answer": {"status": "answered", "sections": 1}}})
        self.assertTrue(output.startswith("No supported research answer was available."))
        self.assertIn(f"--job {self.job_id}", output)

    def test_status_and_job_identity_are_checked_before_printing(self):
        output = format_answer({"job_id": self.job_id, "status": "failed", "result": None})
        self.assertTrue(output.startswith("Research failed."))

        def open_url(request, timeout):
            return FakeResponse({"job_id": self.previous, "status": "complete", "result": None})

        with self.assertRaisesRegex(RuntimeError, "unexpected research job"):
            run_example(["--job", self.job_id], "tl_test_example", open_url=open_url)


if __name__ == "__main__":
    unittest.main()
