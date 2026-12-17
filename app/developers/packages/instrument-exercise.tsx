"use client";

import { useEffect, useState } from "react";
import { localizeAfterHydration, useLanguage } from "@/app/ui/language-provider";
import { CopyCodeButton } from "./copyable-code";
import { lookupExample, type ExampleProduct, type ExampleVenue } from "./instrument-lookup";
import styles from "./package-directory.module.css";

const snapshot = "bb459ee68f8089e15aa0f7e755aef77740dd6025";
const instructions = [
  "git clone --filter=blob:none --no-checkout https://github.com/TidelightOrg/tidelight.git tidelight-mcp-demo",
  "cd tidelight-mcp-demo",
  "git checkout --detach " + snapshot,
  "npm ci --ignore-scripts --omit=dev --omit=optional",
  "node scripts/demo-instrument-mcp.mjs",
].join(" &&\n");
const source = "https://github.com/TidelightOrg/tidelight/blob/" + snapshot + "/docs/packages/README.md#try-a-multi-venue-lookup-without-a-key";

export function InstrumentExercise() {
  const zh = useLanguage().language === "zh-CN";
  const [venue, setVenue] = useState<ExampleVenue>("north");
  const [product, setProduct] = useState<ExampleProduct>("SPOT");
  const { query, match, related } = lookupExample(venue, product);
  const title = venue === "north" ? "North" : "South";
  const asset = match?.underlying?.assetId;
  useEffect(() => {
    if (window.location.hash !== "#instrument-lookup") return;
    const frame = window.requestAnimationFrame(() => {
      if (window.location.hash === "#instrument-lookup") {
        document.getElementById("instrument-lookup")?.scrollIntoView({ block: "start", behavior: "instant" });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const answer = !match
    ? zh ? "North 没有这笔掉期合约，查询返回 null，不会改用 South 的合约。"
      : "No swap at North. You get null, not a contract from South."
    : !asset
      ? zh ? "找到了 South 掉期合约，但无法证实它关联的标的，不能将其与现货归为一组。"
        : "South has a swap, but no verified link to the asset behind the spot listings."
      : zh ? title + " 的现货有对应记录。两个场所都关联同一标的，但产品不能互换。"
        : title + " spot matches. Both venues link to the same asset, but the listings are not interchangeable.";

  return <section className={styles.exercise} id="instrument-lookup" aria-labelledby="instrument-lookup-title" {...localizeAfterHydration}>
    <div className={styles.explanation}>
      <h2 id="instrument-lookup-title">{zh ? "代码相同，产品不同。" : "Same ticker. Different products."}</h2>
      <p>{zh ? "使用 0.1.4 版源码在两个虚构场所查询 XYZ/USD。不使用实时数据。"
        : "Look up XYZ/USD across two fictional venues using the 0.1.4 source. No live data."}</p>
      <a href="https://dev.tidelight.app/#research-answers">{zh ? "查看研究 API" : "Read the research API contract"} <span aria-hidden="true">↗</span></a>
    </div>
    <div className={styles.terminal}>
      <div className={styles.switches}>
        <fieldset>
          <legend>{zh ? "交易场所" : "Venue"}</legend>
          {(["north", "south"] as const).map(option => <label key={option}>
            <input name="example-venue" type="radio" checked={venue === option} value={option} onChange={() => setVenue(option)} />
            <span>{option === "north" ? "North" : "South"}</span>
          </label>)}
        </fieldset>
        <fieldset>
          <legend>{zh ? "产品" : "Product"}</legend>
          {(["SPOT", "SWAP"] as const).map(option => <label key={option}>
            <input name="example-product" type="radio" checked={product === option} value={option} onChange={() => setProduct(option)} />
            <span>{option === "SPOT" ? zh ? "现货" : "Spot" : zh ? "掉期" : "Swap"}</span>
          </label>)}
        </fieldset>
      </div>
      <div className={styles.resolution} role="status" aria-atomic="true">
        <div className={styles.path} aria-hidden="true">
          <span>XYZ/USD</span><i/><span>{title}</span><i/><span>{product}</span>
        </div>
        <p>{answer}</p>
      </div>
      <details>
        <summary>{zh ? "查看查询和匹配结果" : "Inspect the lookup"}</summary>
        <pre tabIndex={0} aria-label={zh ? "本地匹配记录" : "Local match record"}><code>{JSON.stringify({
          query,
          result: match ? {
            id: match.id,
            underlying: asset ?? null,
            evidence: match.evidence,
          } : null,
          related,
        }, null, 2)}</code></pre>
      </details>
      <details>
        <summary>{zh ? "在本地运行 MCP 示例" : "Run the MCP example locally"}</summary>
        <p>{zh ? "示例仅在内存中运行，无需密钥，不调用托管 MCP，也不包含在已发布的 0.1.3 版本中。"
          : "The example runs in memory. No key or hosted MCP calls. Not part of the 0.1.3 release."}</p>
        <p>{zh ? "请在 Bash 中使用 Git 和 Node 22.18 或更新版本。命令会创建 tidelight-mcp-demo 文件夹。安装完成后可离线运行。"
          : "Run in Bash with Git and Node 22.18+. This creates a new tidelight-mcp-demo folder. After setup, the example runs offline."}</p>
        <div className={styles.sourceRow}>
          <a href={source}>{zh ? "查看源码说明" : "Source instructions"} <span aria-hidden="true">↗</span></a>
          <CopyCodeButton code={instructions}/>
        </div>
        <pre><code>{instructions}</code></pre>
      </details>
    </div>
  </section>;
}
