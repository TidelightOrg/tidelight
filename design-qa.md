# Landing page design QA

**Reviewed:** 8 December 2026
**Concept:** blended first and second homepage options
**Build:** local production build of `codex/landing-editorial-evidence-blend`

## Visual checks

| Viewport | Theme | Result |
| --- | --- | --- |
| 1440 × 1000 | Dark | Editorial hero, illustrative evidence card, three starting paths, and live market links fit without horizontal overflow. |
| 1440 × 1000 | White | White page background and dark evidence card retain clear contrast and the same hierarchy. |
| 390 × 844 | Dark | No horizontal overflow; the mobile card uses a two-column source/context layout. |
| 390 × 844 | White | No horizontal overflow; the card fits within the first viewport with its illustrative disclosure visible. |
| 320 × 844 | Dark | No horizontal overflow; the headline wraps naturally and the card remains scrollable. |
| 320 × 844 | White | No horizontal overflow; the headline wraps to three lines and source labels remain readable. |

## Interaction and content checks

- The primary action points to the existing Simple research path with the encoded NVIDIA question.
- The secondary action opens `/use-cases`; the three promoted paths open `/research`, `/markets`, and `/strategies`.
- The dark card is labelled **Illustrative example · no live data**. It contains no prices or dates and is not clickable as though its source rows were real citations.
- The dynamic market strip and existing research/developer sections remain separate from the illustrative card.
- The Simplified Chinese headline, description, source labels, and starting paths render translated.
- The market-context image loads. Chromium reported no browser page errors.

## Verification limits

These are local production-build checks, not a production deployment check or an automated accessibility audit. The production market strip and deployment will be checked after PR review and merge.
