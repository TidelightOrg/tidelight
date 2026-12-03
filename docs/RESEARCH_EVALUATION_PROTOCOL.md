# Tidelight research evaluation protocol

## Purpose

Measure whether Tidelight helps a reviewer move from a question to a defensible, source-grounded note. This is a measurement plan, not a result report. The product owner reports that independent benchmark labels/adjudication and source-fit review are complete. The current report and denominators are not linked in this repository snapshot; no benchmark score is claimed here, and the owner's 9/10 overall assessment is not a research metric. See [`OWNER_COMPLETION_ATTESTATION_2026-12-03.md`](OWNER_COMPLETION_ATTESTATION_2026-12-03.md).

## Benchmark set

Start with 10–20 dated, public events covering at least three issuer or macro categories. For each event, preserve:

- the original question and the timestamp at which it is asked;
- one official source or filing and one independently edited publisher source when available;
- a relevant supporting passage and any counter-evidence passage;
- the expected affected issuer or market and a short human-authored reference note;
- the source publication time, capture time, URL, and whether the page was fully accessible.

Use events with a clear public record. Exclude rumors, paywalled claims that cannot be independently checked, and examples chosen only because they make the model look good. Freeze the event set before scoring a prompt revision.

## Reviewer labels

Before review, preserve the exact complete Tidelight output for each frozen event in `brief.displayedText`, including claim wording, citations, counter-evidence, and limitations. Copy each reviewed claim's `text` verbatim from that captured output. The scorer rejects missing output text and claims that cannot be found in it. Keep the capture separate from the human-authored reference note; the note is not a substitute for the output.

Two reviewers label each displayed claim independently:

1. **Quote match:** exact, substantially exact, or unsupported.
2. **Claim entailment:** supported, contradicted, context only, or not established by the quote.
3. **Source fit:** primary, independent reporting, other known publisher, or user-supplied / unverified.
4. **Counter-evidence:** present, absent from the captured set, or not applicable.
5. **Interpretation boundary:** sourced fact, analyst inference, or unsupported assertion.

Resolve disagreements before calculating the event score. Record both initial labels and the resolution so a prompt change cannot erase reviewer disagreement.

## Metrics

| Metric | Definition |
|---|---|
| Citation coverage | Displayed factual claims with a valid source and quote ÷ all displayed factual claims. |
| Unsupported-claim rate | Claims labeled unsupported or not established ÷ all displayed factual claims. |
| Quote fidelity | Claims whose quoted passage matches captured source text ÷ all displayed factual claims. |
| Counter-evidence coverage | Events where captured opposing or qualifying evidence appears in the brief ÷ events where reviewers found such evidence in the captured sources. |
| Source diversity | Number of distinct publisher domains and source classes per event. Domain count is not proof of editorial independence. |
| Task time | Time from opening the question to saving a reviewed note, reported as median and range. |

Report raw numerator and denominator with every rate. Segment official, publisher, and user-pasted evidence. A blank counter-evidence denominator is “not measured,” not 0% or 100%.

## Separate operational observations from quality scores

Each event may include a `run_capture` object copied from a dated production or fixture record. Captures that do not match the frozen event are listed separately as `unmatched_run_captures` and do not count toward event coverage. Record `confidenceOrigin` as `model_reported` or `application_fallback`; use `null` when no displayed confidence was captured. Only `model_reported` values contribute to the model-confidence distribution. The scorer reports capture coverage, observed synthesis status, known source counts, quote-freshness labels, handoff observations, and UI elapsed seconds under `operationalObservations`, even when human claim review is incomplete. It reports model-attributed confidence separately from UI confidence values that may be application fallbacks. It does not infer correctness, completeness, freshness, provider latency, or task time from these fields. Unknown values remain absent or `null`; source counts and handoff states include measured/unmeasured counts.

The top-level `complete` flag means the benchmark has enough independently reviewed and adjudicated data to calculate claim-quality metrics. It does not mean Tidelight passed the benchmark. `metrics` remains `null` until that review gate is met. The 95% quality-gated completion objective is reported only after the quality gate has been explicitly adjudicated for each frozen run; provider availability or a completed UI stream alone cannot count as a quality pass. The reproducible operational-only snapshot at `docs/benchmarks/research-benchmark-operational-observations-2026-10-24.json` records the ten documented production captures while the claim-quality benchmark remains pending.

## Operating procedure

1. Capture a baseline from the current production prompt and supported sources.
2. Review claims against the exact stored source passages, not model summaries.
3. Freeze the labels and baseline report.
4. Change one source or prompt behavior at a time and rerun the same cases.
5. Publish aggregate metrics alongside known limitations and at least one failure case.

Current implementation supports up to three fetched public sources in Mini and up to five user-pasted passages in Pro. Fetching is restricted to the selected issuer, SEC.gov, and a curated publisher allowlist. Domain identity is not independent verification; richer source discovery and source-level benchmark outcomes remain future work.

## Reproducible scoring

Copy `docs/benchmarks/research-benchmark-template.json`, replace the example with the frozen event set, preserve the exact displayed output, and retain two independent reviewer labels plus the resolved adjudication for every claim. Include exact captured source passages when accessible. The scorer verifies that each claim text occurs verbatim in the captured output, rejects incomplete review sets, and does not convert an empty denominator into a 0% score.

Reviewer identifiers must be nonempty and distinct after trimming whitespace. Each resolution must also identify its adjudicator in a nonempty `adjudicatorId`; this may be one of the reviewers. An adjudicated `exact` quote must appear verbatim in the accessible captured source text; use a different reviewer label where the passage is paraphrased or unavailable. These checks validate the record, but cannot establish reviewers' real-world independence or verify a source's truth.

Run it with:

```sh
node scripts/score-research-benchmark.mjs path/to/research-benchmark.json
```

The JSON report includes raw counts, rates, source-class totals, distinct-domain/source-class averages, task-time median and range when measured, operational observations, and a review-completion gate. Use `null` for `askedAt` or `taskTimeSeconds` only when the value was not recorded; the report labels task time `not_measured` when no valid measurements are present. A complete claim-quality score requires at least 10 events from three categories, valid source capture metadata, and two reviewers plus adjudication for each displayed claim. Missing task-time data is reported as a limitation and does not block the claim-quality score. Keep the benchmark input private if it contains unpublished review notes; publish only the resolved report and methodology.

## Deterministic contract scenarios

`docs/benchmarks/research-contract-scenarios-v1.json` and `tests/research-contract-scenarios.test.mjs` exercise deterministic product contracts for issuer earnings source-only behavior, macro question classification, common-stock/rToken/perpetual identity, quote freshness, future-dated evidence, contradictory evidence, unsupported citations, malformed assessments, and provider/source failures. Run them with:

```sh
node --test tests/research-contract-scenarios.test.mjs
```

These are explicitly synthetic fixture checks, not independently reviewed production answers and not a research-quality score. They verify policy behavior against constructed inputs; they do not establish factual correctness, citation support across live retrieval, or a 95% quality-gated completion rate. The frozen production benchmark remains human-review-pending until actual displayed claims receive two independent labels and adjudication.
