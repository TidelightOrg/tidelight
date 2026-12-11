# Stock Options desk readiness · 11 December 2026

## Decision

The read-only Stock Options desk remains off. No live chain, expiry, quote, implied-volatility, or volume data is available to Tidelight from the verified read-only checks. No Greeks endpoint or Greek fields were found in the documented Stock+ options response. The Stock+ API is not mapped to the separate Bitget Stock Options product or to rToken-settled exposure.

## Official product and API evidence

- [Bitget Stock+ Options Quotes API](https://www.bitget.com/docs/catalog/stock-plus/options-quotes) documents four GET endpoints: `option-expiry-date`, `option-chain-info`, `option-quote`, and `option-volume`. The quote response example includes latest trade time, volume, implied and historical volatility, open interest, expiry, strike, contract terms, call/put side, and underlying symbol. The chain/expiry/volume endpoints use a response-level `requestTime`. The docs do not describe Greeks or explain whether these endpoints serve Bitget's later rToken-delivered Stock Options product.
- The Stock+ quote documentation says real-time option quotes require claiming the **OPRA US Stock Option Market Data (API)** market-data card, and says API market data is limited to whitelisted users. Its documented rate limit is 10 calls per second per UID, with at most five concurrent requests.
- [Bitget's Stock+ API launch notice](https://www.bitget.com/support/articles/12560603890720), published 31 July 2026, announces Stock+ API trading for U.S. stocks and options. It does not establish that the Stock+ quote routes correspond to the later rToken-delivered product.
- [Bitget Stock Options FAQ](https://www.bitget.com/support/articles/12560603902020), published 4 December 2026, describes U.S.-listed options whose quotes and liquidity come from the U.S. options market. It says contracts are USD denominated and settled (with USDT converted at the current rate to open positions); on physical exercise the OCC delivers shares and Bitget converts those shares to rTokens. This establishes the described Stock Options exercise flow, but it does not connect that product to the Stock+ API routes.

The product relationship remains **unverified**. The two official pages describe related U.S. options capabilities, but neither page states that Stock+ API chain/quote responses are the chain and quotes for the Stock Options contracts that deliver rTokens. Do not infer that relationship from shared branding or underlying symbols.

## Read-only API observations

On 11 December 2026, the following documented GET routes were requested through Context.dev without providing a Tidelight or Bitget credential:

| Endpoint | Read-only request | Provider response |
|---|---|---|
| Expiry dates | `GET /api/v3/stockplus/market/option-expiry-date?symbol=NVDA.US` | `40006 Invalid ACCESS_KEY`, `data: null` |
| Option chain | `GET /api/v3/stockplus/market/option-chain-info?symbol=NVDA.US&expiryDate=20261218` | `40006 Invalid ACCESS_KEY`, `data: null` |
| Option quote | `GET /api/v3/stockplus/market/option-quote?symbol=NVDA261218C200000.US` | `40006 Invalid ACCESS_KEY`, `data: null` |
| Call/put volume | `GET /api/v3/stockplus/market/option-volume?symbol=NVDA.US` | `40006 Invalid ACCESS_KEY`, `data: null` |

The provider `requestTime` values were between `2026-12-11T10:52:50.534Z` and `2026-12-11T10:53:09.823Z`. The exact expiry/option symbols above were request parameters only, not confirmed listings. The raw first error response is preserved in `tests/fixtures/stock-options/bitget-invalid-access-key.json`. Direct shell requests were blocked by the environment's outbound CONNECT proxy with HTTP 403, so Context.dev's observed provider responses are the only API responses collected for this track.

## Release blockers

1. A valid read-only Bitget API key and the required OPRA API data-card/whitelist access are not available in this environment. The observed API response is an access-key error, so no live listing or quote has been validated.
2. Bitget's official documentation does not establish that the Stock+ routes serve the December Stock Options contracts whose physical exercise delivers rTokens. A primary-source product mapping is required before canonical instrument identities or rToken equivalence are recorded.
3. Greek values are not documented on the inspected Stock+ options page. Do not derive Greeks from implied volatility or the contract chain.
4. Data licensing/redistribution scope has not been verified for displaying options data in Tidelight.
5. The documented Stock Options FAQ gives general U.S. options hours, with an ETF exception, but not per-venue holidays or effective-dated transitions. No off-hours label is produced until the venue-specific session source is verified and integrated.

## Safe implementation boundary

`lib/stock-options-readiness.ts` only classifies an envelope as authentication-required, provider-error, stale, empty, invalid, or needing review. It always returns `displayable: false` and never returns contract rows, IV, volume, or a product mapping. Tests use the captured access-key error plus synthetic empty, stale, and successful-shape fixtures; these are readiness tests, not market-data acceptance tests. No API route, options page, order path, or account access was added.

To unblock the desk, obtain the authorized API scope and data-rights confirmation, capture successful read-only responses for expiry/chain/quote/volume, and get an official Bitget statement linking the endpoints to the Stock Options contract product. Then review the payload contract, timestamp semantics, venue sessions, and supported risk fields before enabling any display.
