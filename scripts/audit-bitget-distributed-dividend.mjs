import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { auditBitgetDistributedDividendTranscript, MAX_DISTRIBUTED_DIVIDEND_CAPTURE_BYTES } from "../lib/bitget-distributed-dividend-audit.ts";

const usage = "Usage: node scripts/audit-bitget-distributed-dividend.mjs --contract EWYUSDT --capture local.json --sha256 <lowercase hex> --as-of YYYY-MM-DDTHH:mm:ss.sssZ";
const flags = ["--contract", "--capture", "--sha256", "--as-of"];
const args = process.argv.slice(2);
const named = Object.fromEntries(args.filter((_, index) => index % 2 === 0).map((flag, index) => [flag, args[2 * index + 1]]));
const at = Date.parse(named["--as-of"]);
if (args.length !== 8 || !flags.every(flag => typeof named[flag] === "string" && named[flag].length > 0)
  || !/^[A-Z0-9._-]{1,40}$/.test(named["--contract"]) || !named["--capture"].endsWith(".json")
  || !/^[a-f\d]{64}$/.test(named["--sha256"]) || !Number.isSafeInteger(at) || at <= 0 || new Date(at).toISOString() !== named["--as-of"]) {
  console.error(usage);
  process.exitCode = 2;
} else {
  try {
    const handle = await open(named["--capture"], constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
    let transcript;
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size < 1 || stat.size > MAX_DISTRIBUTED_DIVIDEND_CAPTURE_BYTES) throw new Error("Invalid file size or type");
      const bytes = Buffer.alloc(MAX_DISTRIBUTED_DIVIDEND_CAPTURE_BYTES + 1);
      let length = 0;
      while (length < bytes.length) {
        const { bytesRead } = await handle.read(bytes, length, bytes.length - length);
        if (!bytesRead) break;
        length += bytesRead;
      }
      transcript = bytes.subarray(0, length);
    } finally {
      await handle.close();
    }
    const result = auditBitgetDistributedDividendTranscript({ transcript, expectedSha256: named["--sha256"], contract: named["--contract"], asOfMs: at });
    console.log(JSON.stringify(result, null, 2));
    if (result.status !== "matched_reviewed_transcript") process.exitCode = 1;
  } catch {
    console.error("Could not read a bounded local dividend transcript.");
    process.exitCode = 1;
  }
}
