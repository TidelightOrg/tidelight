"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { localizeAfterHydration, useLanguage } from "@/app/ui/language-provider";
import {
  calculateConcentration, CONCENTRATION_UNITS, MAX_HOLDINGS,
  type Allocation, type Holding, type HoldingIssue,
} from "@/lib/portfolio-concentration";
import styles from "./concentration.module.css";

const messages: Record<HoldingIssue, [string, string]> = {
  length: ["Enter 2 to 12 holdings.", "请输入 2 到 12 个持仓。"],
  label: ["Give the holding a name with a letter or number.", "持仓名称需包含文字或数字。"],
  duplicate: ["Use a different name for each holding.", "每个持仓的名称不能重复。"],
  value: ["Enter a positive number with up to 12 digits before the decimal and 8 after. No commas or symbols.", "请输入正数，整数最多 12 位，小数最多 8 位。不含逗号或符号。"],
  unit: ["Select a currency from the list.", "请从列表中选择币种。"],
  mixed: ["Use the same currency for all holdings. USD, USDT and USDC are different units.", "所有持仓必须使用相同币种。USD、USDT 和 USDC 为不同单位。"],
  group: ["Give the group a name with a letter or number, or leave it blank.", "组名需包含文字或数字，也可以留空。"],
};

function blank(id: number, unit = "USD") {
  return { id, label: "", value: "", unit, group: "" };
}

function amount(value: string) {
  const [whole, fraction] = value.split(".");
  return Number(whole).toLocaleString("en-US") + (fraction ? "." + fraction : "");
}

function Breakdown({ rows, unit, total, zh }: { rows: Allocation[]; unit: string; total: string; zh: boolean }) {
  const largest = rows[0];
  const ties = rows.filter(row => row.value === largest.value).length;
  return <>
    <div className={styles.summary}>
      <strong>{largest.percentage}</strong>
      <span>{ties > 1
        ? zh ? `${ties} 项并列第一` : `Each of the ${ties} largest entries`
        : <>{largest.members.length > 0 && (zh ? "分组：" : "Group: ")}<bdi translate="no"><code>{largest.label}</code></bdi></>}</span>
    </div>
    <p className={styles.total}>{zh ? "输入总值" : "Total entered"} <bdi>{amount(total)} {unit}</bdi></p>
    <ol className={styles.list}>
      {rows.map((row, index) => <li key={index}>
        <div><strong>{row.members.length > 0 && (zh ? "分组：" : "Group: ")}<bdi translate="no"><code>{row.label}</code></bdi></strong><b>{row.percentage}</b></div>
        <div aria-hidden="true" className={styles.track}><span style={{ width: row.width + "%" }} /></div>
        <p><bdi>{amount(row.value)} {unit}</bdi></p>
        {row.members.length > 0 && <p>{row.members.map((member, i) => <bdi key={member} translate="no">{i > 0 && " · "}<code>{member}</code></bdi>)}</p>}
      </li>)}
    </ol>
  </>;
}

function focus(id: string) {
  requestAnimationFrame(() => {
    const target = document.getElementById(id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: id === "concentration-result" ? "start" : "nearest", behavior: "instant" });
  });
}

export default function ConcentrationTool() {
  const zh = useLanguage().language === "zh-CN";
  const [rows, setRows] = useState(() => [blank(1), blank(2)]);
  const nextId = useRef(3);
  const [submitted, setSubmitted] = useState(false);
  const [grouped, setGrouped] = useState(false);
  const result = calculateConcentration(rows);
  const error = submitted && result.status === "invalid" ? result : null;
  const ready = submitted && result.status === "calculated" ? result : null;

  function edit(index: number, field: keyof Holding, value: string) {
    setRows(current => current.map((row, i) => i === index ? { ...row, [field]: value } : row));
  }

  function fieldProps(i: number, field: keyof Holding) {
    const invalid = error?.index === i && error.field === field;
    return {
      id: `holding-${rows[i].id}-${field}`,
      value: rows[i][field],
      "aria-invalid": invalid || undefined,
      "aria-describedby": invalid ? "holding-error" : undefined,
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => edit(i, field, event.target.value),
    };
  }

  function clear() {
    setRows([blank(1), blank(2)]);
    setSubmitted(false);
    setGrouped(false);
    focus("holding-1-label");
  }

  return <div className={styles.tool} {...localizeAfterHydration}>
    <Link className={styles.back} href="/markets/compare" prefetch={false}>{zh ? "← 比较工具" : "← Comparison tools"}</Link>
    <h1 id="concentration-title">{zh ? "投资组合集中度" : "Portfolio concentration"}</h1>
    <p>{zh ? "输入各持仓在同一时间的总市值，而非数量。所有计算均在此页面完成。" :
      "Enter the full value of each holding on the same date, not the number of shares. Calculations stay on this page."}</p>
    <div className={styles.frame}>
      <form autoComplete="off" onSubmit={event => {
        event.preventDefault();
        setSubmitted(true);
        focus(result.status === "invalid" ? `holding-${rows[result.index].id}-${result.field}` : "concentration-result");
      }}>
        <div className={styles.heading}>
          <h2>{zh ? "持仓" : "Holdings"}</h2>
          <button type="button" onClick={clear}>{zh ? "全部清空" : "Clear all"}</button>
        </div>
        {rows.map((row, i) => <fieldset key={row.id}>
          <legend>{zh ? `持仓 ${i + 1}` : `Holding ${i + 1}`}</legend>
          <div className={styles.fields}>
            <label>{zh ? "名称" : "Name"}
              <input {...fieldProps(i, "label")} dir="auto" maxLength={40} spellCheck={false} />
            </label>
            <label>{zh ? "分组（选填）" : "Group (optional)"}
              <input {...fieldProps(i, "group")} dir="auto" maxLength={40} spellCheck={false} />
            </label>
            <label>{zh ? "市值" : "Value"}
              <input {...fieldProps(i, "value")} inputMode="decimal" spellCheck={false} />
            </label>
            <label>{zh ? "币种" : "Currency"}
              <select {...fieldProps(i, "unit")}>
                {CONCENTRATION_UNITS.map(unit => <option key={unit} value={unit}>{unit}</option>)}
              </select>
            </label>
          </div>
          {rows.length > 2 && <button className={styles.remove} type="button" aria-label={zh ? `移除持仓 ${i + 1}` : `Remove holding ${i + 1}`} onClick={() => {
            const remaining = rows.filter(r => r.id !== row.id);
            setRows(remaining);
            focus(`holding-${remaining[Math.min(i, remaining.length - 1)].id}-label`);
          }}>{zh ? "移除" : "Remove"}</button>}
          {error?.index === i && <p id="holding-error" className={styles.error} role="alert">{messages[error.issue][zh ? 1 : 0]}</p>}
        </fieldset>)}
        <div className={styles.actions}>
          <button type="button" disabled={rows.length >= MAX_HOLDINGS} onClick={() => {
            const row = blank(nextId.current++, rows[0].unit);
            setRows([...rows, row]);
            setSubmitted(false);
            focus(`holding-${row.id}-label`);
          }}>{zh ? "＋ 添加持仓" : "+ Add holding"}</button>
          <button className={styles.submit} type="submit">{zh ? "查看占比" : "See breakdown"}</button>
        </div>
      </form>
      <section aria-labelledby="concentration-result">
        <h2 id="concentration-result" tabIndex={-1}>{zh ? "各项占比" : "Share of total"}</h2>
        {ready ? <>
          {ready.groups && <div className={styles.switch} role="group" aria-label={zh ? "查看方式" : "Breakdown"}>
            <button type="button" aria-pressed={!grouped} onClick={() => setGrouped(false)}>{zh ? "按持仓" : "By holding"}</button>
            <button type="button" aria-pressed={grouped} onClick={() => setGrouped(true)}>{zh ? "按分组" : "By group"}</button>
          </div>}
          <Breakdown rows={grouped && ready.groups ? ready.groups : ready.positions} unit={ready.unit} total={ready.total} zh={zh} />
        </> : <p>{zh ? "输入 2 到 12 项持仓的市值并统一币种，查看各项占比。" :
          "Enter 2 to 12 holdings in one currency to see how much of the total each one represents."}</p>}
        <p className={styles.groupNote}>{zh ? "相关持仓可填写完全相同的组名（区分大小写）。未填写组名的持仓将单独列示。" :
          "Use the same group name for related holdings. Names are case-sensitive. Blank groups stay separate."}</p>
        <details>
          <summary>{zh ? "计算方法和局限" : "Calculation and limits"}</summary>
          <p>{zh ? "占比 = 持仓或分组市值 ÷ 输入的全部市值。每项只计入一次。百分比经单独四舍五入，总和可能不等于 100%。" :
            "Share = holding or group value ÷ total value entered. Each holding counts once. Rounded shares may not add to 100%."}</p>
          <p>{zh ? "仅适用于正值多头持仓。不会换汇、读取账户、识别基金重叠持仓或计算杠杆敞口。" :
            "Positive, long-only values. No currency conversion, account import, fund look-through or leverage adjustment. Overlap inside funds may not be visible."}</p>
          <a href="https://www.finra.org/investors/insights/concentration-risk" target="_blank" rel="noreferrer">{zh ? "FINRA：集中度风险 ↗" : "FINRA on concentration risk ↗"}</a>
        </details>
      </section>
    </div>
  </div>;
}
