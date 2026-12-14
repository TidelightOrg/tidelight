export const syntheticOkxCurrentFundingRow = (nowMs) => ({
  formulaType: "withRate",
  fundingRate: "0.001234",
  fundingTime: String(nowMs + 60 * 60 * 1000),
  impactValue: "",
  instId: "SYNTH-USD-SWAP",
  instType: "SWAP",
  interestRate: "",
  maxFundingRate: "0.00375",
  method: "current_period",
  minFundingRate: "-0.00375",
  nextFundingRate: "",
  nextFundingTime: String(nowMs + 2 * 60 * 60 * 1000),
  premium: "",
  prevFundingTime: String(nowMs - 60 * 60 * 1000),
  settFundingRate: "0.001111",
  settState: "settled",
  ts: String(nowMs),
  unknownProviderField: "retained exactly",
});

export const syntheticOkxHistoryRow = (nowMs) => ({
  formulaType: "withRate",
  fundingRate: "0.000101",
  fundingTime: String(nowMs - 60 * 60 * 1000),
  instId: "SYNTH-USD-SWAP",
  instType: "SWAP",
  method: "current_period",
  realizedRate: "0.000099",
});

export const syntheticOkxFundingEnvelope = (data) => ({ code: "0", msg: "", data });
