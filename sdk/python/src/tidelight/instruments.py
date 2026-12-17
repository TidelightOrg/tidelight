"""Read-only, offline projections of Tidelight v1 market instrument descriptors."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date
from ipaddress import IPv4Address, IPv6Address
import re
from types import MappingProxyType
from urllib.parse import quote, unquote, urlsplit


_TYPES = (
    "us_equity", "us_etf", "reality_token", "stock_token", "us_stock_perpetual", "us_etf_perpetual",
    "crypto_spot", "crypto_perpetual", "stock_option", "index", "unknown",
)
_ASSET_CLASSES = ("equity", "etf", "crypto", "index", "other", "unknown")
_FLAGS = (
    "leveraged", "inverse", "tokenized", "synthetic", "limited_liquidity", "settlement_uncertain",
    "underlying_unverified", "eligibility_unverified", "session_unverified",
)
_KINDS = ("catalog", "quote", "reference", "session", "corporate_action", "options_chain")
# Match JavaScript trim(), not Python's broader whitespace definition.
_TRIM = "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
_CLOCK = re.compile(
    r"\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?"
    r"(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)", re.ASCII,
)


def _record(value: object, *required: str) -> Mapping[str, object]:
    if not isinstance(value, Mapping) or any(key not in value for key in required):
        raise ValueError("Expected an instrument record with all required fields.")
    return value


def _text(value: object) -> str:
    if not isinstance(value, str) or not value.strip(_TRIM):
        raise ValueError("Expected a nonempty instrument field.")
    return value


def _nullable(value: object) -> str | None:
    return None if value is None else _text(value)


def _member(value: object, choices: tuple[str, ...]) -> str:
    if not isinstance(value, str) or value not in choices:
        raise ValueError("Expected a recognized v1 instrument field.")
    return value


@dataclass(frozen=True, slots=True)
class MarketInstrumentIdentity:
    provider_id: str
    venue_id: str | None
    venue_product_id: str | None
    native_instrument_id: str

    @classmethod
    def from_descriptor(cls, descriptor: object) -> MarketInstrumentIdentity:
        row = _record(descriptor, "venueId", "venueProductId")
        return cls(_text(row.get("providerId")), _nullable(row["venueId"]),
                   _nullable(row["venueProductId"]), _text(row.get("nativeInstrumentId")))


def market_instrument_id(identity: MarketInstrumentIdentity) -> str:
    """Build an exact v1 ID. Product case and every native ID character matter."""
    if not isinstance(identity, MarketInstrumentIdentity):
        raise ValueError("Expected a market instrument identity.")
    parts = (
        _text(identity.provider_id).strip(_TRIM).lower(),
        (_nullable(identity.venue_id) or "").strip(_TRIM).lower(),
        (_nullable(identity.venue_product_id) or "").strip(_TRIM),
        _text(identity.native_instrument_id),
    )
    try:
        return ":".join(quote(part, safe="-_.!~*'()") for part in parts)
    except UnicodeEncodeError:
        raise ValueError("Instrument identity must be valid Unicode.") from None


def _asset_id(value: object) -> str:
    key = _text(value)
    if key != key.strip(_TRIM) or not re.fullmatch(r"[A-Za-z][A-Za-z0-9._-]*:[^\r\n\u2028\u2029]+", key):
        raise ValueError("Expected a namespaced asset ID, not a ticker.")
    return key


def _clock(value: object) -> str:
    stamp = _text(value)
    if _CLOCK.fullmatch(stamp):
        try:
            date.fromisoformat(stamp[:10])
            return stamp  # Preserve source precision and original timezone.
        except ValueError:
            pass
    raise ValueError("Expected a dated source clock with a timezone.")


def _source_url(value: object) -> str:
    address = _text(value)
    try:
        parsed = urlsplit(address)
        host = parsed.hostname
        if (address[:8].lower() != "https://" or not host or parsed.username is not None
                or parsed.password is not None or parsed.port is not None and not 0 <= parsed.port <= 65535):
            raise ValueError
        # urlsplit separates components, but permits malformed escapes and
        # forbidden host characters that the browser's URL parser rejects.
        if parsed.netloc.startswith("["):
            if "%" in host or parsed.netloc.partition("]")[2][:1] not in ("", ":"):
                raise ValueError
            IPv6Address(host)
        else:
            domain = unquote(host, errors="strict").encode("idna").decode("ascii").removesuffix(".")
            if not domain or re.search(r"[\x00-\x20\x7f#%/:<>?@\[\\\]\^|]", domain):
                raise ValueError
            if re.fullmatch(r"[0-9]+|0[xX][a-fA-F0-9]*", domain.rsplit(".", 1)[-1]):
                IPv4Address(domain)
        return address
    except ValueError:
        raise ValueError("Expected an HTTPS source URL without credentials.") from None


@dataclass(frozen=True, slots=True)
class MarketInstrumentSource:
    kind: str
    source_url: str
    observed_at: str
    provider_timestamp: str | None
    effective_at: str | None
    publisher: str | None
    record_id: str | None
    content_digest: str | None


def _source(value: object) -> MarketInstrumentSource:
    raw = _record(value, "providerTimestamp", "effectiveAt")
    digest = raw.get("contentDigest")
    if digest is not None and (not isinstance(digest, str) or not re.fullmatch(r"[a-fA-F0-9]{64}", digest)):
        raise ValueError("Expected a SHA-256 source digest.")
    return MarketInstrumentSource(
        kind=_member(raw.get("kind"), _KINDS),
        source_url=_source_url(raw.get("sourceUrl")),
        observed_at=_clock(raw.get("observedAt")),
        provider_timestamp=None if raw["providerTimestamp"] is None else _clock(raw["providerTimestamp"]),
        effective_at=None if raw["effectiveAt"] is None else _clock(raw["effectiveAt"]),
        publisher=_nullable(raw.get("publisher")),
        record_id=_nullable(raw.get("recordId")),
        content_digest=digest,
    )


@dataclass(frozen=True, slots=True)
class MarketInstrumentUnderlying:
    asset_id: str
    symbol: str
    asset_class: str


@dataclass(frozen=True, slots=True)
class MarketInstrumentReference:
    id: str
    identity: MarketInstrumentIdentity
    instrument_type: str
    underlying: MarketInstrumentUnderlying | None
    quote_currency: str | None
    settlement_currency: str | None
    base_unit: str | None
    price_unit: str | None
    venue_status: str | None
    risk_flags: tuple[str, ...]
    evidence: tuple[MarketInstrumentSource, ...]


def _project(value: object) -> MarketInstrumentReference:
    row = _record(value, "underlying", "quoteCurrency", "settlementCurrency", "venueStatus")
    identity = MarketInstrumentIdentity.from_descriptor(row)
    key = market_instrument_id(identity)
    if row.get("schemaVersion") != "tidelight.market-instrument/v1" or row.get("id") != key:
        raise ValueError("Expected a v1 descriptor with a matching instrument ID.")
    underlying = None
    if row["underlying"] is not None:
        asset = _record(row["underlying"])
        underlying = MarketInstrumentUnderlying(
            _asset_id(asset.get("assetId")), _text(asset.get("symbol")), _member(asset.get("assetClass"), _ASSET_CLASSES),
        )
    flags, evidence = row.get("riskFlags"), row.get("evidence")
    if not isinstance(flags, list) or not isinstance(evidence, list) or not evidence:
        raise ValueError("Expected a list of risk flags and at least one evidence record.")
    checked_flags = tuple(_member(flag, _FLAGS) for flag in flags)
    if len(set(checked_flags)) != len(checked_flags):
        raise ValueError("Expected distinct risk flags.")
    return MarketInstrumentReference(
        id=key, identity=identity, instrument_type=_member(row.get("instrumentType"), _TYPES),
        underlying=underlying, quote_currency=_nullable(row["quoteCurrency"]),
        settlement_currency=_nullable(row["settlementCurrency"]), base_unit=_nullable(row.get("baseUnit")),
        price_unit=_nullable(row.get("priceUnit")), venue_status=_nullable(row["venueStatus"]),
        risk_flags=checked_flags, evidence=tuple(_source(entry) for entry in evidence),
    )


class MarketInstrumentIndex:
    """Index caller-supplied descriptors without fetching, pricing or ranking instruments."""

    __slots__ = ("_by_id", "_by_asset")

    def __init__(self, descriptors: list[object] | tuple[object, ...]) -> None:
        if not isinstance(descriptors, (list, tuple)):
            raise ValueError("Expected a list or tuple of instrument descriptors.")
        by_id: dict[str, MarketInstrumentReference] = {}
        by_asset: dict[str, list[MarketInstrumentReference]] = {}
        for descriptor in descriptors:
            ref = _project(descriptor)
            if ref.id in by_id:
                raise ValueError("Duplicate market instrument ID. Resolve conflicting snapshots before indexing.")
            by_id[ref.id] = ref
            if ref.underlying and "underlying_unverified" not in ref.risk_flags:
                by_asset.setdefault(ref.underlying.asset_id, []).append(ref)
        self._by_id = MappingProxyType(by_id)
        self._by_asset = MappingProxyType({key: tuple(group) for key, group in by_asset.items()})

    def __len__(self) -> int:
        return len(self._by_id)

    def get(self, identity: MarketInstrumentIdentity) -> MarketInstrumentReference | None:
        """Return an exact match or None. No ticker or other-venue fallback."""
        return self._by_id.get(market_instrument_id(identity))

    def for_underlying(self, asset_id: str) -> tuple[MarketInstrumentReference, ...]:
        """Group by exact asset ID, excluding missing and explicitly unverified mappings."""
        return self._by_asset.get(_asset_id(asset_id), ())
