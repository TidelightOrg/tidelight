"""Ask a Tidelight question, start a snapshot, or inspect a previous research job."""

import argparse

import json
import os
import re
import sys
import time
import uuid
from urllib.error import HTTPError, URLError
from urllib.request import Request

try:
    from ._http import open_api_url
except ImportError:
    from _http import open_api_url

API_ROOT = "https://api.tidelight.app/v1"
JOB_ID = re.compile(r"[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}", re.I)
TERMINAL = {"complete", "failed", "cancelled"}


def request_json(api_key, path, method="GET", body=None, idempotency_key=None, open_url=None):
    headers = {"Authorization": f"Bearer {api_key}", "Accept": "application/json"}
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body, ensure_ascii=False).encode()
    if idempotency_key:
        headers["Idempotency-Key"] = idempotency_key
    request = Request(f"{API_ROOT}{path}", data=data, headers=headers, method=method)
    try:
        with (open_url or open_api_url)(request, timeout=15) as response:
            return json.loads(response.read())
    except HTTPError as error:
        try:
            payload = json.loads(error.read())
        except (ValueError, OSError):
            payload = {}
        detail = payload.get("error") if isinstance(payload, dict) else None
        if not isinstance(detail, dict):
            detail = {}
        raise RuntimeError(
            f"Tidelight API {error.code}: {detail.get('code', 'request_failed')} "
            f"(request {detail.get('request_id', 'unavailable')})"
        ) from None
    except (URLError, TimeoutError) as error:
        raise RuntimeError(f"Tidelight API is unreachable: {type(error).__name__}") from None


def validate(api_key, poll_limit):
    if not api_key:
        raise ValueError("Set TIDELIGHT_API_KEY in your environment.")
    if type(poll_limit) is not int or not 1 <= poll_limit <= 300:
        raise ValueError("poll_limit must be an integer from 1 to 300.")


def read_research_job(api_key, job_id, poll_limit=60, pause=time.sleep, open_url=None):
    validate(api_key, poll_limit)
    if not isinstance(job_id, str) or not JOB_ID.fullmatch(job_id):
        raise ValueError("Provide a valid research job ID.")
    for attempt in range(poll_limit):
        try:
            job = request_json(api_key, f"/research/jobs/{job_id}", open_url=open_url)
        except (RuntimeError, ValueError) as error:
            raise RuntimeError(f"{error} Check the same job with --job {job_id}.") from None
        if not isinstance(job, dict) or str(job.get("job_id")).lower() != job_id.lower():
            raise RuntimeError("Tidelight returned an unexpected research job.")
        if not isinstance(job.get("status"), str):
            raise RuntimeError(f"Tidelight returned an invalid job status. Check the same job with --job {job_id}.")
        if job.get("status") in TERMINAL:
            return job
        if attempt + 1 < poll_limit:
            pause(2)
    raise TimeoutError(f"Research is still running after bounded polling. Resume with --job {job_id}.")


def run_company_research(api_key, ticker, poll_limit=60, pause=time.sleep, open_url=None,
                         *, question=None, context_job_id=None):
    validate(api_key, poll_limit)
    if not isinstance(ticker, str) or not re.fullmatch(r"[A-Za-z][A-Za-z0-9.]{0,9}", ticker):
        raise ValueError("Provide a supported stock ticker.")
    body = {"ticker": ticker.upper()}
    if question is not None:
        clean = " ".join(question.split()) if isinstance(question, str) else ""
        if not 5 <= len(clean) <= 500 or any(ord(char) < 32 or 0xD800 <= ord(char) <= 0xDFFF for char in clean):
            raise ValueError("Provide a question in 5 to 500 characters.")
        body["question"] = clean
    if context_job_id is not None:
        if not question or not isinstance(context_job_id, str) or not JOB_ID.fullmatch(context_job_id):
            raise ValueError("Use --context-job with a question and a valid previous job ID.")
        body["context_job_id"] = context_job_id
    started = request_json(
        api_key,
        "/research/answers" if question is not None else "/research/jobs",
        method="POST",
        body=body,
        idempotency_key=f"example-{uuid.uuid4()}",
        open_url=open_url,
    )
    job_id = started.get("job_id") if isinstance(started, dict) else None
    return read_research_job(api_key, job_id, poll_limit, pause, open_url)


def plain(value):
    return re.sub(r"[\x00-\x1f\x7f-\x9f]", " ", value).strip() if isinstance(value, str) else ""


def format_answer(job):
    result = job.get("result")
    answer = result.get("answer") if isinstance(result, dict) else None
    paragraphs = []
    if job["status"] != "complete":
        paragraphs.append(f"Research {job['status']}.")
    elif isinstance(answer, dict) and answer.get("status") in ("answered", "partial", "unavailable"):
        sections = answer.get("sections")
        for section in sections if isinstance(sections, list) else []:
            text = plain(section.get("text")) if isinstance(section, dict) else ""
            if text:
                paragraphs.append(text)
        limitation = plain(answer.get("limitation"))
        if limitation:
            paragraphs.append(limitation)
        elif answer["status"] == "unavailable":
            paragraphs.append("No supported research answer was available.")
        elif answer["status"] == "partial":
            paragraphs.append("Only part of this question could be verified.")
    if not paragraphs:
        paragraphs.append("No supported research answer was available.")
    paragraphs.append(f"Inspect this job: python rest/research.py --job {job['job_id']} --json")
    return "\n\n".join(paragraphs)


def run_example(args, api_key, **options):
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("ticker", nargs="?")
    parser.add_argument("question", nargs="?")
    parser.add_argument("--context-job", help="Completed job ID for the same ticker and project")
    parser.add_argument("--job", help="Read a job without starting a new one")
    parser.add_argument("--json", action="store_true", help="Inspect the complete response, including evidence")
    parsed = parser.parse_args(args)
    if parsed.job is not None:
        if parsed.ticker is not None or parsed.context_job is not None:
            raise ValueError("Use --job without a ticker, question or --context-job.")
        job = read_research_job(api_key, parsed.job, **options)
    else:
        job = run_company_research(api_key, parsed.ticker, question=parsed.question,
                                   context_job_id=parsed.context_job, **options)
    if parsed.json:
        return json.dumps(job, indent=2)
    if parsed.job is not None or parsed.question is not None:
        return format_answer(job)
    return json.dumps({key: job.get(key) for key in ("job_id", "ticker", "status", "request_id", "result", "error")}, indent=2)


if __name__ == "__main__":
    try:
        print(run_example(sys.argv[1:], os.environ.get("TIDELIGHT_API_KEY")))
    except (RuntimeError, ValueError, TimeoutError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
