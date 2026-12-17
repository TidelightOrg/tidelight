<div align="center">
  <img src="https://tidelight.app/tidelight-mark.svg" alt="Tidelight" width="56" height="56" />
  <h1>Tidelight Python SDK</h1>
  <p><strong>Typed access to Tidelight Intelligence Cloud API v1.</strong></p>
  <p><a href="https://tidelight.app">Product</a> · <a href="https://dev.tidelight.app/api">API guide</a> · <a href="https://github.com/TidelightOrg/tidelight">canonical repository</a></p>
  <p><a href="README.zh-CN.md">简体中文版本 / Chinese README</a></p>
</div>

---

The official Python client supports tokenized-equity market listings, asynchronous company research jobs, synchronous AgentKey research, research webhooks, and read-only public Decision Capsule verification. It preserves provider provenance, stable error codes, and request IDs while applying bounded timeouts and retries.

## Install

```sh
python -m pip install tidelight==0.1.3
```

Keep the project API key in trusted server code. Market calls require `market:read`; research calls require `research:run`; webhook calls require `alerts:manage`.

## Quickstart

```python
import os
from tidelight import Client

client = Client(os.environ["TIDELIGHT_API_KEY"])
page = client.list_tokenized_equities(limit=20, underlying_ticker="AAPL")

for instrument in page.data:
    print(instrument.symbol, instrument.underlying_ticker)
```

## Supported workflows

| Workflow | Scope | Client methods |
| --- | --- | --- |
| Tokenized-equity spot listings and pagination | `market:read` | `list_tokenized_equities`, `tokenized_equities` |
| Company research snapshots | `research:run` | `start_company_research`, `get_research_job`, `cancel_research_job`, `wait_for_research_job` |
| AgentKey research across discovered read-only tools | `research:run` | `research_with_agentkey` |
| Research webhooks and delivery history | `alerts:manage` | `create_webhook`, `update_webhook`, `list_webhooks`, `list_webhook_deliveries` |
| Public Decision Capsule copies | Public bearer link | `get_public_decision_capsule`, `verify_public_decision_capsule` |

A tokenized-equity spot instrument is not a direct share or a stock perpetual. When provider terms block a market response, the SDK surfaces `provider_terms_unconfirmed` without retrying or substituting data.

AgentKey research is synchronous and is never automatically retried because upstream tools may consume credits:

```python
result = client.research_with_agentkey(
    "Explain NVIDIA's stock reaction to its latest earnings using Yahoo Finance and Google News.",
    ticker="NVDA",
)
print(result["tools"], result["sources"])
```

The server selects and describes up to two relevant read-only AgentKey tools and returns cost and source provenance. Treat AgentKey data as untrusted external input. Your project key needs `research:run`; the AgentKey master key remains server-side.

## Reliability and security

The default request timeout is 10 seconds. Network errors, `429`, and transient `5xx` responses receive at most two bounded retries. Webhook mutations are not automatically retried because the API does not accept webhook idempotency keys. The default transport rejects redirects and restricts bearer credentials to `api.tidelight.app`.

Public capsule links are fetched from `tidelight.app` without an API key and are verified locally against the disclosed snapshot's SHA-256 digest. `public_base_url` can be overridden only for a trusted HTTPS origin or local development. Digest verification detects changed bytes relative to the supplied digest; it does not prove authorship, source authenticity, or research quality.

Use the standalone helper to retrieve a shared capsule without creating an authenticated client:

```python
import os
from tidelight import get_public_decision_capsule

capsule = get_public_decision_capsule(os.environ["TIDELIGHT_PUBLIC_CAPSULE_TOKEN"])
print(capsule["integrityHash"], capsule["snapshot"])
```

Webhook creation and secret rotation return a one-time signing secret. **TODO: Persist** it in your approved secret manager immediately. Do not print it; it cannot be recovered by listing the endpoint.

## Build and test from source

```sh
python -m pip install -e ./sdk/python
PYTHONPATH=sdk/python/src python -m unittest discover -s sdk/python/tests -v
```

Canonical source lives in [`sdk/python`](https://github.com/TidelightOrg/tidelight/tree/main/sdk/python) in the canonical repository. The standalone [Python repository](https://github.com/TidelightOrg/tidelight-python) is a synchronized source mirror. Make source changes in the canonical repository.

## Further reading

- [API reference](https://dev.tidelight.app/api)
- [OpenAPI contract](https://github.com/TidelightOrg/tidelight/blob/main/docs/tic-openapi.yaml)
- [Changelog](./CHANGELOG.md)
- [Security policy](https://github.com/TidelightOrg/tidelight/security/policy)

## Free-form research questions (0.1.4 candidate)

This example requires the 0.1.4 build and a server with free-form research enabled. The published install instructions above do not install the candidate. Submission returns a job ID, not a finished answer. Poll the job and check its status; an answer may be partial or unavailable. Any follow-up must reference a completed job in the same project and for the same ticker. Use a new idempotency key for a new question, and reuse that exact key only when retrying the same submission.

Use a server-side client with a scoped key.

```python
import os
from uuid import uuid4
from tidelight import Client

client = Client(os.environ["TIDELIGHT_API_KEY"])
first = client.submit_research_answer("NVDA", "What changed after earnings?", str(uuid4()))
completed = client.wait_for_research_job(first["job_id"])
if completed.status == "complete":
    print(completed.answer)
    if completed.answer and completed.answer["sections"]:
        follow_up = client.submit_research_answer(
            "NVDA", "What could change that assessment?", str(uuid4()), context_job_id=first["job_id"]
        )
        print(follow_up["job_id"])
```

## Offline multi-venue lookup (0.1.4 source, not in 0.1.3)

Two venues can use the same symbol for different instruments. From the Python SDK source directory, try these synthetic records without an API key or network connection:

```sh
PYTHONPATH=src python - <<'PY'
import json
from pathlib import Path
from tidelight.instruments import MarketInstrumentIdentity, MarketInstrumentIndex

fixture = json.loads(Path("tests/instrument-cases.json").read_text(encoding="utf-8"))
rows = [{**fixture["common"], **item} for item in fixture["identities"][:2]]
catalog = MarketInstrumentIndex(rows)
for item in catalog.for_underlying("example:issuer-42"):
    print(item.id, item.evidence[0].provider_timestamp)

north = catalog.get(MarketInstrumentIdentity("example", "north", "SPOT", "XYZ/USD"))
assert north is not None and north.id == "example:north:SPOT:XYZ%2FUSD"
PY
```

You should see two IDs, one for `north` and one for `south`. Each provider timestamp is `None`: the observation time does not substitute for a missing source clock.

Use only reconciled `tidelight.market-instrument/v1` descriptors you have permission to process. The index rejects duplicate IDs. Exact lookup preserves product case and every native ID character; an absent match returns `None`. Grouping accepts a namespaced asset ID, not a ticker. It skips missing and explicitly unverified mappings. Group membership does not establish equivalence or trading eligibility. This helper does not fetch prices or change `list_tokenized_equities()`.
