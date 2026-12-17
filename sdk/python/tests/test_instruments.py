import copy
from dataclasses import FrozenInstanceError
import json
from pathlib import Path
import unittest
from unittest.mock import patch

from tidelight.instruments import MarketInstrumentIdentity, MarketInstrumentIndex, market_instrument_id


FIXTURES = json.loads(Path(__file__).with_name("instrument-cases.json").read_text(encoding="utf-8"))


def sample(position=0, **overrides):
    return {**copy.deepcopy(FIXTURES["common"]), **FIXTURES["identities"][position], **overrides}


class InstrumentTests(unittest.TestCase):
    def test_shared_identity_vectors(self):
        with patch("socket.socket", side_effect=AssertionError("Must work offline")):
            rows = [sample(i) for i in range(len(FIXTURES["identities"]))]
            catalog = MarketInstrumentIndex(rows)
            self.assertEqual(len(catalog), len(rows))
            for row in rows:
                identity = MarketInstrumentIdentity.from_descriptor(row)
                self.assertEqual(market_instrument_id(identity), row["id"])
                self.assertEqual(catalog.get(identity).id, row["id"])
            self.assertEqual([ref.id for ref in catalog.for_underlying("example:issuer-42")], [row["id"] for row in rows])

    def test_exact_and_underlying_lookups_are_different(self):
        catalog = MarketInstrumentIndex([
            sample(), sample(1), sample(2, underlying=None), sample(3, riskFlags=["underlying_unverified"]),
        ])
        key = MarketInstrumentIdentity("EXAMPLE", " north ", " SPOT ", "XYZ/USD")
        self.assertEqual(catalog.get(key).id, sample()["id"])
        self.assertIsNone(catalog.get(MarketInstrumentIdentity("example", "north", "SPOT", "xyz/usd")))
        self.assertIsNone(catalog.get(MarketInstrumentIdentity("example", "north", None, "XYZ/USD")))
        self.assertIsNone(catalog.get(MarketInstrumentIdentity.from_descriptor(sample(2))).underlying)
        self.assertEqual(len(catalog.for_underlying("example:issuer-42")), 2)
        self.assertEqual(catalog.for_underlying("example:ISSUER-42"), ())
        self.assertEqual(len(MarketInstrumentIndex([])), 0)
        for bad in ["XYZ", "example: ", "example:issuer-42 ", "\ufeffexample:issuer-42"]:
            with self.assertRaises(ValueError):
                catalog.for_underlying(bad)

    def test_rejects_conflicting_or_partial_descriptors(self):
        for invalid in [None, {}, {"symbol": "XYZ"}, *[sample(**item) for item in FIXTURES["invalid"]]]:
            with self.subTest(value=repr(invalid)[:70]), self.assertRaises(ValueError):
                MarketInstrumentIndex([invalid])
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            MarketInstrumentIndex([sample(), sample(venueId="NORTH")])

    def test_invalid_metadata_does_not_echo_source_input(self):
        bad = [*FIXTURES["invalidEvidence"], {"sourceUrl": "https://user@venue.example"},
               {"sourceUrl": "https://venue.example:99999"}, {"observedAt": "２０２６-12-11T12:00Z"}]
        for item in bad:
            evidence = {**FIXTURES["common"]["evidence"][0], **item}
            with self.subTest(item=item):
                with self.assertRaises(ValueError) as error:
                    MarketInstrumentIndex([sample(evidence=[evidence])])
                self.assertNotIn(evidence["sourceUrl"], str(error.exception))
        for key in ["providerTimestamp", "effectiveAt", "observedAt", "sourceUrl"]:
            row = sample()
            del row["evidence"][0][key]
            with self.assertRaises(ValueError):
                MarketInstrumentIndex([row])

    def test_valid_instrument_source_hosts_are_preserved(self):
        for url in ["https://venue.example:8443/data", "https://[2001:db8::1]/", "https://192.0.2.1/",
                    "https://éxample.test/abc", "https://%65xample.test/"]:
            row = sample()
            row["evidence"][0]["sourceUrl"] = url
            ref = MarketInstrumentIndex([row]).get(MarketInstrumentIdentity.from_descriptor(row))
            self.assertEqual(ref.evidence[0].source_url, url)

    def test_references_are_frozen_projections_with_distinct_clocks(self):
        raw = sample(lastPrice=123, rawProviderRecord={"private": True})
        raw["evidence"][0]["memo"] = "not projected"
        index = MarketInstrumentIndex([raw])
        result = index.get(MarketInstrumentIdentity.from_descriptor(raw))
        raw["evidence"][0]["sourceUrl"] = "https://edited.example"
        raw["riskFlags"].clear()
        raw["underlying"]["symbol"] = "changed"
        self.assertEqual(result.underlying.symbol, "XYZ")
        self.assertEqual(result.risk_flags, ("tokenized", "eligibility_unverified"))
        first, second = result.evidence
        self.assertEqual(first.source_url, "https://venue.example/listings")
        self.assertIsNone(first.provider_timestamp)
        self.assertIsNone(first.effective_at)
        self.assertEqual(second.observed_at, "2026-12-15T09:30Z")
        self.assertEqual(second.provider_timestamp, "2026-12-15T10:29:59.123456789+01:00")
        self.assertEqual(second.effective_at, "2026-12-17T02:30:00-05:00")
        self.assertEqual(second.content_digest, "a" * 64)
        self.assertFalse(hasattr(first, "memo") or hasattr(result, "lastPrice") or hasattr(result, "rawProviderRecord"))
        with self.assertRaises(FrozenInstanceError):
            first.source_url = "https://override.example"
