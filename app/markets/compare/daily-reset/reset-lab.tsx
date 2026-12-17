"use client";

import Link from "next/link";
import { useState } from "react";
import { useLanguage } from "@/app/ui/language-provider";
import { calculateDailyReset, MAX_RESET_DAYS, type DailyTarget, type ResetValues } from "@/lib/etf-daily-reset";
import styles from "./reset-lab.module.css";

const scenarios: { en: string; zh: string; days: string[]; target?: DailyTarget }[] = [
  { en: "Down, then back", zh: "下跌后收复", days: ["-20", "25"] },
  { en: "Flat", zh: "持平", days: ["0", "0"] },
  { en: "Steady rise", zh: "连续上涨", days: ["10", "10"] },
  { en: "SEC example", zh: "SEC 示例", days: ["-10", "10"], target: 2 },
];

function samePath(days: string[], reference: string[]) {
  return reference.length === days.length && reference.every((day, index) => day === days[index]);
}

const series = ["asset", "long", "inverse"] as const;
const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });
const axisFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function display(value: string, sign = false) {
  const numeric = Number(value);
  if (sign && numeric <= -99.99995 && value.startsWith("-99.")) return ">−100";
  const prefix = numeric < 0 ? "−" : sign && numeric > 0 ? "+" : "";
  const magnitude = Math.abs(numeric);
  if (magnitude > 0 && magnitude < 0.0001) return prefix + magnitude.toExponential(1);
  return prefix + numberFormat.format(magnitude);
}

function dayLabel(day: number, zh: boolean) {
  if (!day) return zh ? "起点" : "Start";
  return zh ? `第 ${day} 天` : `Day ${day}`;
}

function PathChart({ path, zh }: { path: ResetValues[]; zh: boolean }) {
  const values = path.flatMap(point => series.map(key => Number(point[key])));
  const high = Math.max(...values);
  const low = Math.min(...values);
  const extra = high === low ? 1 : (high - low) * 0.1;
  const top = high + extra;
  const bottom = Math.max(0, low - extra);
  const x = (index: number) => index / (path.length - 1) * 500;
  const y = (value: number) => 200 * (top - value) / (top - bottom);
  const grid = [0, 1, 2, 3, 4];
  const scaleFormat = top - bottom < 0.1 ? numberFormat : axisFormat;
  const center = Math.floor((path.length - 1) / 2);
  return <div className={styles.plot} aria-hidden="true">
    <div className={styles.scale}>{grid.map(i => <span key={i}>{scaleFormat.format(top - i * (top - bottom) / 4)}</span>)}</div>
    <div className={styles.lines}>
      <svg viewBox="0 0 500 200" preserveAspectRatio="none" fill="none">
        {grid.map(i => <line key={i} x1="0" x2="500" y1={i * 50} y2={i * 50} stroke="var(--line)" vectorEffect="non-scaling-stroke" />)}
        {path.map((_, i) => <line key={i} x1={x(i)} x2={x(i)} y1="0" y2="200" stroke="var(--line)" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />)}
        {series.map(key => <polyline key={key} className={styles[key]} stroke="currentColor" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round"
          strokeDasharray={key === "long" ? "8 5" : key === "inverse" ? "1 5" : undefined}
          points={path.map((point, i) => `${x(i)},${y(Number(point[key]))}`).join(" ")} />)}
      </svg>
      <span>{dayLabel(0, zh)}</span>
      {center > 0 && <span style={{ left: `${x(center) / 5}%` }}>{dayLabel(center, zh)}</span>}
      <span>{dayLabel(path.length - 1, zh)}</span>
    </div>
  </div>;
}

export default function ResetLab() {
  const zh = useLanguage().language === "zh-CN";
  const [days, setDays] = useState(scenarios[0].days);
  const [target, setTarget] = useState<DailyTarget>(2);
  const result = calculateDailyReset(days, target);
  const labels = { asset: zh ? "标的" : "Underlying", long: `${target}×`, inverse: `−${target}×` };
  const dayCount = days.length;
  const roundTrip = result.status === "calculated" && result.returns.asset === "0" && Number(result.returns.long) < 0 && Number(result.returns.inverse) < 0;
  const invalid = result.status === "invalid";
  const problem = invalid && result.reason === "limit_reached"
    ? (zh ? "其中一个目标当天会亏损至少 100%，模型在此停止。请缩小变动幅度。" : "One daily target would lose 100% or more. This model stops here. Try a smaller move.")
    : (zh ? "请输入百分比数字，最多保留四位小数，如 −2.5。" : "Enter a percent like −2.5, with up to four decimal places.");

  return <div className={styles.lab}>
    <Link href="/markets/compare" className={styles.back}>{zh ? "← 市场对比" : "← Market comparisons"}</Link>
    <h1 id="daily-reset-title">{zh ? "ETF 为何每日重置？" : "How daily ETF resets work"}</h1>
    <p>{zh ? "每日重置的杠杆 ETF 的目标是单日涨跌幅的倍数，而非整个期间的倍数。试着改变标的每天的涨跌幅。" : "A daily leveraged ETF targets one day at a time. Change the daily moves to see why the full return can differ."}</p>
    <div className={styles.frame}>
      <div className={styles.presets} role="group" aria-label={zh ? "假设情景" : "Hypothetical scenarios"}>
        {scenarios.map(scenario => <button key={scenario.en} type="button" aria-pressed={samePath(days, scenario.days) && (!scenario.target || scenario.target === target)}
          onClick={() => { setDays(scenario.days); if (scenario.target) setTarget(scenario.target); }}>{zh ? scenario.zh : scenario.en}</button>)}
      </div>
      <section className={styles.inputs} aria-labelledby="daily-inputs">
        <h2 id="daily-inputs">{zh ? "标的每日涨跌幅" : "Daily moves"}</h2>
        <div className={styles.targets} role="group" aria-label={zh ? "每日目标倍数" : "Daily target"}>
          {([2, 3] as const).map(value => <button type="button" key={value} aria-pressed={target === value} onClick={() => setTarget(value)}>±{value}×</button>)}
        </div>
        <div className={styles.fields}>
          {days.map((day, index) => {
            const issue = invalid && result.index === index;
            return <label key={index}>{dayLabel(index + 1, zh)}
              <span><input type="text" autoComplete="off" spellCheck={false} value={day} aria-invalid={issue} aria-describedby={issue ? "daily-error" : undefined}
                onChange={event => setDays(days.map((prior, i) => i === index ? event.target.value : prior))} /><i>%</i></span>
            </label>;
          })}
        </div>
        {invalid && <p id="daily-error" role="alert" className={styles.error}>{result.index !== null && dayLabel(result.index + 1, zh) + ": "}{problem}</p>}
        <div className={styles.edit}>
          <button type="button" disabled={dayCount >= MAX_RESET_DAYS} onClick={() => setDays([...days, "0"])}>{zh ? "+ 添加一天" : "+ Add day"}</button>
          <button type="button" disabled={dayCount <= 1} onClick={() => setDays(days.slice(0, -1))}>{zh ? "移除最后一天" : "Remove last"}</button>
        </div>
      </section>

      <section className={styles.result} aria-label={zh ? "模拟结果" : "Hypothetical results"}>
        {invalid ? <p>{zh ? "修正输入后即可比较三个走势。" : "Correct the daily move to compare all three paths."}</p> : <>
          <div role="status" aria-atomic="true">
            <h2>{roundTrip
              ? (zh ? "标的回到起点，两只基金却都亏损了。" : "The underlying broke even. Both funds lost money.")
              : zh ? `${dayCount} 天后的回报` : `Returns after ${dayCount} ${dayCount === 1 ? "day" : "days"}`}</h2>
            <dl className={styles.totals} data-wide={series.some(key => display(result.returns[key], true).length > 8)}>{series.map(key => <div key={key} className={styles[key]}>
              <dt>{labels[key]}{key !== "asset" && (zh ? " 每日" : " daily")}</dt>
              <dd>{display(result.returns[key], true)}%</dd>
            </div>)}</dl>
          </div>
          <p>{zh ? "模拟净值，起点为 100" : "Hypothetical value, starting at 100"}</p>
          <PathChart path={result.path} zh={zh} />
          {samePath(days, scenarios[0].days)
            ? <p className={styles.annotation}>{zh
              ? `第 1 天，${target}× 基金跌到 ${result.path[1].long}。次日的 ${25 * target}% 涨幅以 ${result.path[1].long} 为起点，最终只回到 ${result.path[2].long}。`
              : `The ${target}× fund falls to ${result.path[1].long} on day 1. Its ${25 * target}% gain on day 2 starts from ${result.path[1].long}, so it only recovers to ${result.path[2].long}.`}</p>
            : <p className={styles.annotation}>{zh
              ? `直接把标的累计涨跌幅乘以 ${target}，结果为 ${display(result.simple.long, true)}%。逐日重置后的实际模拟结果为 ${display(result.returns.long, true)}%。`
              : `Multiplying the total underlying return by ${target} gives ${display(result.simple.long, true)}%. Applying the same target one day at a time gives ${display(result.returns.long, true)}%.`}</p>}
        </>}
      </section>
    </div>

    {!invalid && <details className={styles.detail}>
      <summary>{zh ? "逐日数值与复利差异" : "Day-by-day values and compounding"}</summary>
      <div className={styles.tableWrap} role="region" tabIndex={0} aria-label={zh ? "逐日数值" : "Daily values"}>
        <table>
          <caption>{zh ? "按 100 为起点的每日期末值" : "End-of-day values from 100"}</caption>
          <thead><tr><th scope="col">{zh ? "日期" : "Day"}</th>{series.map(key => <th scope="col" key={key}>{labels[key]}</th>)}</tr></thead>
          <tbody>{result.path.map((point, index) => <tr key={index}><th scope="row">{index || dayLabel(0, zh)}</th>{series.map(key => <td key={key}>{display(point[key])}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <div className={styles.tableWrap} role="region" tabIndex={0} aria-label={zh ? "回报差值" : "Return differences"}>
        <table>
          <caption>{zh ? "逐日重置与简单倍数" : "Daily reset vs. simple multiplication"}</caption>
          <thead><tr><th scope="col">{zh ? "计算方式" : "Method"}</th><th scope="col">{labels.long}</th><th scope="col">{labels.inverse}</th></tr></thead>
          <tbody>
            <tr><th scope="row">{zh ? "逐日重置" : "Daily reset"}</th><td>{display(result.returns.long, true)}%</td><td>{display(result.returns.inverse, true)}%</td></tr>
            <tr><th scope="row">{zh ? "简单倍数" : "Simple multiple"}</th><td>{display(result.simple.long, true)}%</td><td>{display(result.simple.inverse, true)}%</td></tr>
            <tr><th scope="row">{zh ? "差值（百分点）" : "Gap (percentage points)"}</th><td>{display(result.differencePoints.long, true)}</td><td>{display(result.differencePoints.inverse, true)}</td></tr>
          </tbody>
        </table>
      </div>
      <p>{zh ? "简单倍数仅为算术对比，不是基金回报。计算过程中不四舍五入，展示时取近似值。" : "A simple multiple is only an arithmetic comparison, not a fund return. Figures are rounded for display, not during the calculation."}</p>
    </details>}
    <details className={styles.detail}>
      <summary>{zh ? "每日重置的计算方法与来源" : "How the reset works and what’s excluded"}</summary>
      <p>{zh ? "每天用前一天的期末值乘以（1 + 每日涨跌幅 × 目标倍数）。反向 ETF 使用负倍数。连续同向或反复波动的走势可能产生不同的复利效果。" : "Each day starts from the previous close. Multiply that value by one plus the day’s return times the target. Inverse funds use a negative target. Compounding can help or hurt over several days."}</p>
      <p>{zh ? "这是数学演示，没有使用实际行情。假设每天都准确达到目标，不考虑费用、跟踪误差、盘中调整、永续合约的额外杠杆、资金费或清算。" : "This example assumes exact daily tracking. It uses no market quotes and ignores fees, tracking differences and intraday adjustments. It doesn’t model extra leverage, funding or liquidation on a perpetual contract."}</p>
      <div className={styles.sources}>
        <a href="https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-alerts/sec" target="_blank" rel="noreferrer">{zh ? "美国 SEC 投资者公告" : "SEC investor bulletin"} ↗</a>
        <a href="https://graniteshares.com/etfs/nvd/" target="_blank" rel="noreferrer">{zh ? "GraniteShares 每日反向目标" : "GraniteShares inverse daily objective"} ↗</a>
      </div>
    </details>
  </div>;
}
