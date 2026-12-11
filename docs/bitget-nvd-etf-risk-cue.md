# GraniteShares NVD risk cue

This is a source-labeled underlying ETF risk cue for one Bitget futures product. It does not change the Bitget instrument's identity, listing classification, eligibility, or execution behavior.

## Bitget product identity

The read-only `GET /api/v3/market/instruments?category=USDT-FUTURES&symbol=NVDUSDT` response returned `code=00000` and `requestTime=1797005314419` (`2026-12-11T16:08:34.419Z`). Its row identifies `symbol=NVDUSDT`, `category=USDT-FUTURES`, `baseCoin=NVD`, `fullName=GraniteShares 2x Short NVDA Daily ETF`, `instrumentType=etf`, `marketRegion=US`, `isin=US38747R6291`, `isRwa=YES`, `type=perpetual`, `status=online`, `minLeverage=1`, and `maxLeverage=20`.

The adapter keys the issuer cue to the exact tuple `USDT-FUTURES:NVDUSDT:US38747R6291`. The existing Bitget descriptor remains `us_etf_perpetual`, keeps `nativeInstrumentId=NVDUSDT` and the venue-supplied underlying symbol `NVD`, reports Bitget's contract `maxLeverage=20`, and leaves `contract.isInverse=null`.

## Issuer exposure

GraniteShares' [NVD product page](https://graniteshares.com/etfs/nvd/) identifies the **GraniteShares 2x Short NVDA Daily ETF**, names NVDA common stock as the exposure underlying, and describes a daily target of -2x NVDA's daily performance. The catalog records this separately as `underlyingExposure.dailyTarget=−2x daily` and `direction=inverse`.

The supplied official [NVD prospectus summary](https://graniteshares.com/media/xvuletzc/graniteshares-etf-trust-nvd-prospectus-summary-20230803.pdf) is cited as a further issuer reference. Its contents were not independently retrievable in this environment, so this record does not claim that the prospectus confirms the Bitget ISIN. The ISIN above comes only from the live Bitget response.

The verified [NVDL counterpart](https://graniteshares.com/etfs/nvdl/) remains a separate `NVDLUSDT` product with ISIN `US38747R8271`, a positive `2x daily` long exposure, and its own Bitget-reported contract max leverage. The UI labels Bitget contract max leverage and underlying ETF daily exposure separately.

No ANDD or ANUU Bitget product IDs or ISINs are asserted or mapped here; they remain unknown until an exact venue row and source match are available.
