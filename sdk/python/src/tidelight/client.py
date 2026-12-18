"""Read-only Tidelight API client; requires Python 3.10 or later."""

from __future__ import annotations

import json
import hashlib
from http.client import IncompleteRead
import math
import re
import time
from dataclasses import dataclass
from decimal import Decimal
from typing import Any, Callable, Iterator, Literal, TypedDict, cast
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener


_ECMASCRIPT_WHITESPACE = re.compile(r"[\t-\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+")


class _NoRedirect(HTTPRedirectHandler):
    """Keep bearer credentials on the configured API origin."""

    def redirect_request(self, request, response, code, message, headers, new_url):
        return None


@dataclass(frozen=True)
class Instrument:
    symbol: str
    instrument_type: str
    underlying_ticker: str
    issuer_name: str
    quote_currency: str
    last_price: float
    change_24h: float | None
    provider_timestamp: int | None
    market_session_status: str
    source: str


@dataclass(frozen=True)
class InstrumentPage:
    data: list[Instrument]
    next_cursor: str | None
    generated_at: int
    request_id: str


class ResearchAnswerSection(TypedDict):
    ticker: str
    text: str
    sourceUrls: list[str]


class _RequiredResearchAnswer(TypedDict):
    status: Literal["answered", "partial", "unavailable"]
    sections: list[ResearchAnswerSection]


class ResearchAnswer(_RequiredResearchAnswer, total=False):
    limitation: str


@dataclass(frozen=True)
class ResearchJob:
    job_id: str
    ticker: str
    status: str
    attempts: int
    max_attempts: int
    result: dict[str, Any] | None
    error: dict[str, str] | None
    created_at: str
    started_at: str | None
    completed_at: str | None
    retry_at: str | None
    request_id: str


    @property
    def answer(self) -> ResearchAnswer | None:
        value = self.result.get("answer") if self.result else None
        if not isinstance(value, dict) or value.get("status") not in ("answered", "partial", "unavailable"):
            return None
        if not isinstance(value.get("sections"), list):
            return None
        for section in value["sections"]:
            if not isinstance(section, dict) or not isinstance(section.get("ticker"), str) or not isinstance(section.get("text"), str):
                return None
            urls = section.get("sourceUrls")
            if not isinstance(urls, list) or not all(isinstance(url, str) for url in urls):
                return None
        if "limitation" in value and not isinstance(value["limitation"], str):
            return None
        return cast(ResearchAnswer, value)


def _canonical_json(value: Any) -> str:
    if value is None or isinstance(value, (str, bool)):
        return _canonical_json_string(value)
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        if not math.isfinite(value):
            raise ValueError("Public capsule snapshots must contain finite numbers.")
        if value == 0:
            return "0"
        raw = repr(value).lower()
        magnitude = abs(value)
        if 1e-6 <= magnitude < 1e21:
            fixed = format(Decimal(raw), "f")
            return fixed.rstrip("0").rstrip(".") if "." in fixed else fixed
        mantissa, _, exponent = raw.partition("e")
        if mantissa.endswith(".0"):
            mantissa = mantissa[:-2]
        exponent_value = int(exponent or "0")
        return f"{mantissa}e{'+' if exponent_value >= 0 else ''}{exponent_value}"
    if isinstance(value, list):
        return "[" + ",".join(_canonical_json(item) for item in value) + "]"
    if isinstance(value, dict) and all(isinstance(key, str) for key in value):
        return "{" + ",".join(
            _canonical_json_string(key) + ":" + _canonical_json(value[key])
            for key in sorted(value)
        ) + "}"
    raise ValueError("Public capsule snapshots must contain JSON values only.")


def _canonical_json_string(value: str | bool | None) -> str:
    rendered = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    result: list[str] = []
    index = 0
    while index < len(rendered):
        codepoint = ord(rendered[index])
        if 0xD800 <= codepoint <= 0xDBFF and index + 1 < len(rendered):
            low = ord(rendered[index + 1])
            if 0xDC00 <= low <= 0xDFFF:
                result.append(chr(0x10000 + ((codepoint - 0xD800) << 10) + low - 0xDC00))
                index += 2
                continue
        if 0xD800 <= codepoint <= 0xDFFF:
            result.append(f"\\u{codepoint:04x}")
        else:
            result.append(rendered[index])
        index += 1
    return "".join(result)


def verify_public_decision_capsule(publication: dict[str, Any]) -> bool:
    """Check the disclosed snapshot digest; this does not establish source truth or authorship."""
    if not isinstance(publication, dict) or not isinstance(publication.get("snapshot"), dict):
        return False
    if publication.get("hashAlgorithm") != "sha256":
        return False
    expected = publication.get("integrityHash")
    if not isinstance(expected, str) or not re.fullmatch(r"[a-f0-9]{64}", expected):
        return False
    try:
        actual = hashlib.sha256(_canonical_json(publication.get("snapshot")).encode("utf-8")).hexdigest()
    except (TypeError, ValueError, OverflowError):
        return False
    return actual == expected


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, request_id: str | None = None):
        super().__init__(message)
        self.status = status
        self.code = code
        self.request_id = request_id


def get_public_decision_capsule(token: str, *, public_base_url: str = "https://tidelight.app", timeout: float = 10, max_retries: int = 2, opener: Callable[..., Any] | None = None, sleeper: Callable[[float], None] = time.sleep) -> dict[str, Any]:
    if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        raise ValueError("Invalid public capsule token.")
    public = urlparse(public_base_url)
    local_public = public.scheme == "http" and public.hostname in {"localhost", "127.0.0.1"}
    if (public.scheme != "https" and not local_public) or (public.scheme == "https" and not public.hostname) or (public.scheme == "https" and public.port not in (None, 443)) or public.path not in ("", "/") or public.username or public.password or public.query or public.fragment:
        raise ValueError("The public capsule URL must use HTTPS or a local development origin.")
    if not 0.1 <= timeout <= 120 or not isinstance(max_retries, int) or not 0 <= max_retries <= 5:
        raise ValueError("Public capsule timeout or retry limit is out of range.")
    transport = opener or build_opener(_NoRedirect()).open
    pause = sleeper
    request = Request(f"{public_base_url.rstrip('/')}/api/decision-capsules/public/{token}", headers={"Accept": "application/json"})
    for attempt in range(max_retries + 1):
        try:
            with transport(request, timeout=timeout) as response:
                try:
                    payload = json.load(response)
                except ValueError:
                    raise ApiError(getattr(response, "status", 0), "invalid_response", "The public capsule response is invalid.") from None
        except HTTPError as error:
            try:
                body = json.load(error)
                details = body.get("error", {}) if isinstance(body, dict) else {}
                if isinstance(details, str):
                    details = {"message": details}
                if not isinstance(details, dict):
                    details = {}
            except (ValueError, AttributeError, OSError, IncompleteRead):
                details = {}
            if error.code in {429, 502, 503, 504} and attempt < max_retries:
                pause(min(5.0, float(error.headers.get("Retry-After", 0) or 0)) if str(error.headers.get("Retry-After", "")).isdigit() else min(2.0, 0.25 * 2 ** attempt))
                continue
            raise ApiError(error.code, details.get("code", "public_capsule_error"), details.get("message", "Public capsule request failed."), details.get("request_id") or error.headers.get("X-Request-Id")) from None
        except (URLError, TimeoutError, OSError, IncompleteRead):
            if attempt >= max_retries:
                raise ApiError(0, "network_error", "The public capsule could not be reached.") from None
            pause(min(2.0, 0.25 * 2 ** attempt))
            continue
        if not isinstance(payload, dict) or payload.get("schemaVersion") != 1 or not isinstance(payload.get("snapshot"), dict) or payload.get("integrity") != "valid" or not verify_public_decision_capsule(payload):
            raise ApiError(409, "integrity_verification_failed", "Public capsule integrity verification failed.")
        return payload
    raise RuntimeError("Unreachable retry state")


class Client:
    def __init__(self, api_key: str, *, base_url: str = "https://api.tidelight.app/v1", public_base_url: str = "https://tidelight.app", timeout: float = 10, max_retries: int = 2, opener: Callable[..., Any] | None = None, sleeper: Callable[[float], None] = time.sleep):
        if not re.fullmatch(r"tl_(test|live)_[A-Za-z0-9_-]{43}", api_key):
            raise ValueError("A valid Tidelight API key is required.")
        parsed = urlparse(base_url)
        if parsed.scheme != "https" and not (parsed.scheme == "http" and parsed.hostname in {"localhost", "127.0.0.1"}):
            raise ValueError("The API URL must use HTTPS.")
        if parsed.scheme == "https" and (parsed.hostname != "api.tidelight.app" or parsed.port not in (None, 443)):
            raise ValueError("The API URL must use api.tidelight.app over HTTPS.")
        if parsed.username or parsed.password or parsed.query or parsed.fragment:
            raise ValueError("The API URL cannot contain credentials, query, or fragment.")
        public = urlparse(public_base_url)
        local_public = public.scheme == "http" and public.hostname in {"localhost", "127.0.0.1"}
        if (public.scheme != "https" and not local_public) or (public.scheme == "https" and not public.hostname) or (public.scheme == "https" and public.port not in (None, 443)) or public.path not in ("", "/") or public.username or public.password or public.query or public.fragment:
            raise ValueError("The public capsule URL must use HTTPS or a local development origin.")
        if not 0.1 <= timeout <= 120:
            raise ValueError("timeout must be 0.1 to 120 seconds.")
        if not isinstance(max_retries, int) or not 0 <= max_retries <= 5:
            raise ValueError("max_retries must be 0 to 5.")
        self._api_key = api_key
        self._base_url = base_url.rstrip("/")
        self._public_base_url = public_base_url.rstrip("/")
        self._timeout = timeout
        self._max_retries = max_retries
        self._opener = opener or build_opener(_NoRedirect()).open
        self._sleeper = sleeper

    def get_public_decision_capsule(self, token: str) -> dict[str, Any]:
        return get_public_decision_capsule(token, public_base_url=self._public_base_url, timeout=self._timeout, max_retries=self._max_retries, opener=self._opener, sleeper=self._sleeper)

    def list_tokenized_equities(self, *, limit: int = 20, cursor: str | None = None, underlying_ticker: str | None = None) -> InstrumentPage:
        if not isinstance(limit, int) or not 1 <= limit <= 100:
            raise ValueError("limit must be 1 to 100.")
        if cursor is not None and not re.fullmatch(r"[A-Z0-9]{2,32}", cursor):
            raise ValueError("Invalid instrument cursor.")
        if underlying_ticker is not None and not re.fullmatch(r"[A-Z][A-Z0-9.]{0,9}", underlying_ticker.upper()):
            raise ValueError("Invalid underlying_ticker.")
        params = {"kind": "rtoken", "limit": str(limit)}
        if cursor is not None:
            params["cursor"] = cursor
        if underlying_ticker is not None:
            params["underlying_ticker"] = underlying_ticker.upper()
        url = f"{self._base_url}/market/instruments?{urlencode(params)}"
        request = Request(url, headers={"Authorization": f"Bearer {self._api_key}", "Accept": "application/json"})
        for attempt in range(self._max_retries + 1):
            try:
                with self._opener(request, timeout=self._timeout) as response:
                    payload = json.load(response)
                    if not isinstance(payload, dict) or not isinstance(payload.get("data"), list):
                        raise ApiError(response.status, "invalid_response", "The Tidelight API returned an invalid response.", response.headers.get("X-Request-Id"))
                    return InstrumentPage(
                        data=[Instrument(**item) for item in payload["data"]],
                        next_cursor=payload.get("next_cursor"),
                        generated_at=payload["generated_at"],
                        request_id=payload["request_id"],
                    )
            except HTTPError as error:
                try:
                    details = json.load(error).get("error", {})
                except (ValueError, AttributeError):
                    details = {}
                if error.code in {429, 502, 503, 504} and details.get("code") != "provider_terms_unconfirmed" and attempt < self._max_retries:
                    self._pause(attempt, error.headers.get("Retry-After"))
                    continue
                raise ApiError(error.code, details.get("code", "api_error"), details.get("message", "Tidelight API request failed."), details.get("request_id") or error.headers.get("X-Request-Id")) from None
            except (URLError, TimeoutError, OSError):
                if attempt >= self._max_retries:
                    raise ApiError(0, "network_error", "The Tidelight API could not be reached.") from None
                self._pause(attempt, None)
        raise RuntimeError("Unreachable retry state")

    def tokenized_equities(self, *, limit: int = 20) -> Iterator[Instrument]:
        cursor = None
        checkpoint = None
        stride = 1
        distance = 0
        while True:
            page = self.list_tokenized_equities(limit=limit, cursor=cursor)
            yield from page.data
            if page.next_cursor is None:
                return
            # Brent-style checkpointing detects longer cursor cycles without retaining every page.
            if page.next_cursor == cursor or page.next_cursor == checkpoint:
                raise ApiError(0, "invalid_response", "The API returned a repeated pagination cursor.", page.request_id)
            cursor = page.next_cursor
            distance += 1
            if distance == stride:
                checkpoint = cursor
                stride *= 2
                distance = 0

    def start_company_research(self, ticker: str, idempotency_key: str) -> dict[str, Any]:
        if not isinstance(ticker, str) or not re.fullmatch(r"[A-Za-z][A-Za-z0-9.]{0,9}", ticker):
            raise ValueError("ticker must be a supported stock symbol.")
        if not isinstance(idempotency_key, str) or not re.fullmatch(r"[A-Za-z0-9._:-]{8,128}", idempotency_key):
            raise ValueError("idempotency_key must be 8 to 128 valid characters.")
        return self._job_request("/research/jobs", "POST", {"ticker": ticker}, idempotency_key)

    def submit_research_answer(self, ticker: str, question: str, idempotency_key: str, *, context_job_id: str | None = None) -> dict[str, Any]:
        if not isinstance(ticker, str) or not re.fullmatch(r"[A-Za-z][A-Za-z0-9.]{0,9}", ticker):
            raise ValueError("ticker must be a supported stock symbol.")
        if not isinstance(idempotency_key, str) or not re.fullmatch(r"[A-Za-z0-9._:-]{8,128}", idempotency_key):
            raise ValueError("idempotency_key must be 8 to 128 valid characters.")
        normalized = _ECMASCRIPT_WHITESPACE.sub(" ", question).strip(" ") if isinstance(question, str) else ""
        if not 5 <= len(normalized) <= 500 or any(ord(char) < 32 or 0xD800 <= ord(char) <= 0xDFFF for char in normalized):
            raise ValueError("question must be 5 to 500 characters.")
        if context_job_id is not None and (not isinstance(context_job_id, str) or not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", context_job_id, re.I)):
            raise ValueError("Invalid context research job ID.")
        body = {"ticker": ticker, "question": normalized}
        if context_job_id is not None:
            body["context_job_id"] = context_job_id
        return self._job_request("/research/answers", "POST", body, idempotency_key)

    def research_with_agentkey(self, query: str, *, ticker: str | None = None) -> dict[str, Any]:
        if not isinstance(query, str) or not 5 <= len(query.strip()) <= 500:
            raise ValueError("query must be 5 to 500 characters.")
        if ticker is not None and (not isinstance(ticker, str) or not re.fullmatch(r"[A-Za-z][A-Za-z0-9.]{0,9}", ticker)):
            raise ValueError("ticker must be a valid stock symbol.")
        body: dict[str, Any] = {"query": " ".join(query.split())}
        if ticker is not None:
            body["ticker"] = ticker.upper()
        return self._job_request("/research/agentkey", "POST", body, retry_safe=False, timeout=45)

    def get_research_job(self, job_id: str) -> ResearchJob:
        if not isinstance(job_id, str) or not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", job_id, re.I):
            raise ValueError("Invalid research job ID.")
        return ResearchJob(**self._job_request(f"/research/jobs/{job_id}", "GET"))

    def cancel_research_job(self, job_id: str) -> dict[str, Any]:
        if not isinstance(job_id, str) or not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", job_id, re.I):
            raise ValueError("Invalid research job ID.")
        return self._job_request(f"/research/jobs/{job_id}", "DELETE")

    def wait_for_research_job(self, job_id: str, *, interval: float = 2, timeout: float = 120) -> ResearchJob:
        if not 0.25 <= interval <= 30 or not interval <= timeout <= 600:
            raise ValueError("Polling interval or timeout is out of range.")
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            job = self.get_research_job(job_id)
            if job.status in {"complete", "failed", "cancelled"}:
                return job
            self._sleeper(min(interval, max(0, deadline - time.monotonic())))
        raise ApiError(0, "poll_timeout", "The research job did not finish before the polling timeout.")

    def list_webhooks(self) -> dict[str, Any]:
        return self._job_request("/webhooks", "GET")

    def create_webhook(self, *, name: str, url: str, events: list[str]) -> dict[str, Any]:
        self._validate_webhook_input(name, url, events)
        return self._job_request("/webhooks", "POST", {"name": name, "url": url, "events": events}, retry_safe=False)

    def update_webhook(self, endpoint_id: str, **changes: Any) -> dict[str, Any]:
        self._validate_webhook_id(endpoint_id)
        allowed = {"name", "url", "events", "enabled", "rotate_secret"}
        if not changes or set(changes) - allowed:
            raise ValueError("Provide at least one supported webhook change.")
        if "name" in changes and (not isinstance(changes["name"], str) or not 2 <= len(changes["name"].strip()) <= 80):
            raise ValueError("Webhook name must be 2 to 80 characters.")
        if "url" in changes:
            self._validate_webhook_url(changes["url"])
        if "events" in changes:
            self._validate_webhook_events(changes["events"])
        if "enabled" in changes and not isinstance(changes["enabled"], bool):
            raise ValueError("enabled must be a boolean.")
        if "rotate_secret" in changes and changes["rotate_secret"] is not True:
            raise ValueError("rotate_secret can only be true.")
        return self._job_request(f"/webhooks/{endpoint_id}", "PATCH", changes, retry_safe=False)

    def disable_webhook(self, endpoint_id: str) -> dict[str, Any]:
        self._validate_webhook_id(endpoint_id)
        return self._job_request(f"/webhooks/{endpoint_id}", "DELETE", retry_safe=False)

    def list_webhook_deliveries(self) -> dict[str, Any]:
        return self._job_request("/webhooks/deliveries", "GET")

    @staticmethod
    def _validate_webhook_id(endpoint_id: str) -> None:
        if not isinstance(endpoint_id, str) or not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", endpoint_id, re.I):
            raise ValueError("Invalid webhook endpoint ID.")

    @staticmethod
    def _validate_webhook_url(url: str) -> None:
        if not isinstance(url, str) or len(url) > 2048:
            raise ValueError("Webhook URL must be a valid public HTTPS URL.")
        parsed = urlparse(url)
        if parsed.scheme != "https" or parsed.port not in (None, 443) or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment:
            raise ValueError("Webhook URL must use public HTTPS on port 443 without credentials, query, or fragment.")

    @staticmethod
    def _validate_webhook_events(events: list[str]) -> None:
        allowed = {"research.job.completed", "research.job.failed"}
        if not isinstance(events, list) or not 1 <= len(events) <= 2 or any(not isinstance(event, str) or event not in allowed for event in events) or len(set(events)) != len(events):
            raise ValueError("Choose one or more supported webhook events.")

    @classmethod
    def _validate_webhook_input(cls, name: str, url: str, events: list[str]) -> None:
        if not isinstance(name, str) or not 2 <= len(name.strip()) <= 80:
            raise ValueError("Webhook name must be 2 to 80 characters.")
        cls._validate_webhook_url(url)
        cls._validate_webhook_events(events)

    def _job_request(self, path: str, method: str, body: dict[str, Any] | None = None, idempotency_key: str | None = None, *, retry_safe: bool = True, timeout: float | None = None) -> dict[str, Any]:
        headers = {"Authorization": f"Bearer {self._api_key}", "Accept": "application/json"}
        data = None
        if body is not None:
            data = json.dumps(body, ensure_ascii=path != "/research/answers").encode("utf-8")
            headers["Content-Type"] = "application/json"
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key
        url = f"{self._base_url}{path}"
        retry_limit = self._max_retries if retry_safe else 0
        request_timeout = self._timeout if timeout is None else timeout
        for attempt in range(retry_limit + 1):
            request = Request(url, data=data, headers=headers, method=method)
            try:
                with self._opener(request, timeout=request_timeout) as response:
                    payload = json.load(response)
                    if not isinstance(payload, dict):
                        raise ApiError(response.status, "invalid_response", "The Tidelight API returned an invalid response.", response.headers.get("X-Request-Id"))
                    expected = re.fullmatch(r"/research/jobs/([^/]+)", path) if method in {"GET", "DELETE"} else None
                    if expected and (not isinstance(payload.get("job_id"), str) or payload["job_id"].lower() != expected.group(1).lower()):
                        raise ApiError(response.status, "invalid_response", "The research response does not match the requested job.", response.headers.get("X-Request-Id"))
                    return payload
            except HTTPError as error:
                try:
                    details = json.load(error).get("error", {})
                except (ValueError, AttributeError):
                    details = {}
                if error.code in {429, 502, 503, 504} and details.get("code") != "provider_terms_unconfirmed" and attempt < retry_limit:
                    self._pause(attempt, error.headers.get("Retry-After")); continue
                raise ApiError(error.code, details.get("code", "api_error"), details.get("message", "Tidelight API request failed."), details.get("request_id") or error.headers.get("X-Request-Id")) from None
            except (URLError, TimeoutError, OSError):
                if attempt >= retry_limit:
                    raise ApiError(0, "network_error", "The Tidelight API could not be reached.") from None
                self._pause(attempt, None)
        raise RuntimeError("Unreachable retry state")

    def _pause(self, attempt: int, retry_after: str | None) -> None:
        delay = min(2.0, 0.25 * 2**attempt)
        if retry_after and retry_after.isdigit():
            delay = min(5.0, float(retry_after))
        self._sleeper(delay)
