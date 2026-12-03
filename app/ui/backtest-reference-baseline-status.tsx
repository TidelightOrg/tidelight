export default function BacktestReferenceBaselineStatus({ value, verification, className }: { value: unknown; verification: boolean | null; className: string }) {
  if (value == null) return null;
  if (verification === true) return <p className={className} role="status">Both reference baselines reproduce from the verified candle archive.</p>;
  if (verification === false) return <p className={className} role="alert">The stored reference baselines differ from a fresh calculation; treat them as unverified.</p>;
  return <p className={className} role="status">The reference baselines are stored, but this archive cannot be independently reproduced by the current evaluator.</p>;
}
