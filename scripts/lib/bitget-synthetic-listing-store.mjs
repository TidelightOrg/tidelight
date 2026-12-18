import { DatabaseSync } from "node:sqlite";
import { runBitgetHostedListingObservation } from "../../lib/bitget-hosted-listing-observation.mjs";

export function openSyntheticListingCanary(path, clock, leaseMs, observationClock = clock, connection, initialize = true) {
  if (!Number.isSafeInteger(leaseMs) || leaseMs <= 0) throw new TypeError("Invalid synthetic lease");
  const db = connection ?? new DatabaseSync(path);
  if (initialize) db.exec(`
    CREATE TABLE IF NOT EXISTS listing_canary (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      lease_epoch INTEGER NOT NULL DEFAULT 0,
      lease_until INTEGER NOT NULL DEFAULT 0,
      revision INTEGER NOT NULL DEFAULT 0,
      body TEXT,
      report_at INTEGER
    );
    INSERT INTO listing_canary (id) VALUES (1) ON CONFLICT(id) DO NOTHING;
  `);
  const acquire = db.prepare(`UPDATE listing_canary SET lease_epoch=lease_epoch+1, lease_until=?
    WHERE id=1 AND lease_until<=? RETURNING lease_epoch`);
  const release = db.prepare("UPDATE listing_canary SET lease_until=0 WHERE id=1 AND lease_epoch=?");
  const save = db.prepare(`UPDATE listing_canary SET revision=revision+1, body=?, report_at=?
    WHERE id=1 AND lease_epoch=? AND lease_until>? AND revision=?`);
  const query = db.prepare("SELECT revision, body FROM listing_canary WHERE id=1");
  const prune = db.prepare(`UPDATE listing_canary SET revision=revision+1,
      body=json_remove(body,'$.report'), report_at=NULL
    WHERE id=1 AND lease_until<=? AND report_at<? AND json_valid(body)`);

  function time() {
    const value = clock();
    if (!Number.isSafeInteger(value) || value <= 0 || !Number.isSafeInteger(value + leaseMs)) {
      throw new TypeError("Invalid synthetic clock");
    }
    return value;
  }

  function read() {
    const row = query.get();
    if (row.body === null && row.revision === 0) return null;
    const value = JSON.parse(row.body);
    return { revision: String(row.revision), value };
  }

  return {
    read,
    close: () => db.close(),
    retainReportsFrom(cutoff) {
      if (!Number.isSafeInteger(cutoff) || cutoff < 0 || cutoff > time()) throw new TypeError("Invalid synthetic cutoff");
      return prune.run(time(), cutoff).changes === 1;
    },
    async observe({ enabled = false, loadCatalog } = {}) {
      if (enabled !== true) return { status: "disabled" };
      const tick = time();
      const lease = acquire.get(tick + leaseMs, tick);
      if (!lease) return { status: "leased" };
      const epoch = lease.lease_epoch;
      try {
        return await runBitgetHostedListingObservation({
          enabled: true, loadCatalog, now: observationClock,
          store: { read, compareAndSwap(revision, value) {
            const expected = revision === null ? 0 : Number(revision);
            if (!Number.isSafeInteger(expected) || expected < 0 || (revision !== null && revision !== String(expected))) return false;
            const now = time();
            return save.run(JSON.stringify(value), now, epoch, now, expected).changes === 1;
          } },
        });
      } finally {
        release.run(epoch);
      }
    },
  };
}
