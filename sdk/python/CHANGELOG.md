# Changelog

## 0.1.4

- Add an offline, read-only instrument index with venue-specific IDs, source clocks and explicit underlying mappings.
- Expose optional source-linked answers on completed jobs and accept a prior research job ID when submitting a question.

## 0.1.3

- Add synchronous AgentKey research with tool and source provenance and no automatic retry.
- Add unauthenticated public Decision Capsule retrieval and local SHA-256 verification.
- Add a read-only public capsule method to the authenticated client.
- Retry interrupted public capsule response downloads and normalize string error responses.

## 0.1.2

- Publish the current tested Python client with aligned installation and API availability guidance.

## 0.1.1

- Publish the coordinated package set at `0.1.1` with no API contract changes.

## 0.1.0

- Add the `tidelight` Python distribution for supported Tidelight API v1 market, research job, and webhook operations.
- Add typed results, bounded retries, request timeouts, pagination, and request ID handling.
- Keep credentials caller supplied and server side.
