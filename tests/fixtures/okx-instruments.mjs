export const syntheticOkxSpotRow = {
  instId: "ZXQ-USD",
  instType: "SPOT",
  baseCcy: "ZXQ",
  quoteCcy: "USD",
  state: "live",
  listTime: "1797200000000",
  unknownProviderField: { retained: true },
};

export const syntheticOkxSwapRow = {
  instId: "ZXQ-USD-SWAP",
  instType: "SWAP",
  instFamily: "ZXQ-USD",
  settleCcy: "USD",
  ctVal: "1",
  ctValCcy: "ZXQ",
  ctMult: "1",
  ctType: "linear",
  state: "live",
  listTime: "1797200000000",
};

export const syntheticOkxEnvelope = (data) => ({ code: "0", msg: "", data });
