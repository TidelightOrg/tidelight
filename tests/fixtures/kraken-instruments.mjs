export const syntheticKrakenOnlinePair = {
  altname: "SIMxUSD",
  wsname: "SIMx/USD",
  aclass_base: "tokenized_asset",
  base: "SIMx",
  aclass_quote: "currency",
  quote: "ZUSD",
  status: "online",
  execution_venue: "international",
};

export const syntheticKrakenCancelOnlyPair = {
  ...syntheticKrakenOnlinePair,
  status: "cancel_only",
};

export const syntheticKrakenDelistedPair = {
  ...syntheticKrakenOnlinePair,
  status: "delisted",
};

export function syntheticKrakenAssetPairsEnvelope(result) {
  return { error: [], result };
}
