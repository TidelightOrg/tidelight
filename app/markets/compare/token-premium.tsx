"use client";

import { useState } from "react";
import { useLanguage } from "@/app/ui/language-provider";
import { calculateTokenPriceGap, isTokenPriceAmount, type TokenPriceInputs } from "@/lib/token-price-gap";
import styles from "./token-premium.module.css";

const initial: TokenPriceInputs = {
  tokenPrice: "", sharePrice: "", sharesPerToken: "", tokenCurrency: "USD", shareCurrency: "USD",
};
const currencies = ["USD", "USDT", "USDC", "EUR", "GBP", "HKD", "JPY", "NGN"];
const number = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 12 });
const percent = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function TokenPremium() {
  const zh = useLanguage().language === "zh-CN";
  const [values, setValues] = useState(initial);
  const gap = calculateTokenPriceGap(values);
  const mismatch = values.shareCurrency !== values.tokenCurrency;
  const fields = [
    { id: "tokenPrice", label: zh ? "代币价格" : "Token price", currency: "tokenCurrency" },
    { id: "sharePrice", label: zh ? "每股价格" : "Share price", currency: "shareCurrency" },
    { id: "sharesPerToken", label: zh ? "每枚代币对应的股数" : "Shares per token", currency: null },
  ] as const;
  const invalid = fields.filter(({ id }) => values[id] !== "" && !isTokenPriceAmount(values[id]));
  const direction = gap.status === "calculated" ? gap.direction : null;
  const percentage = gap.status === "calculated" ? Math.abs(gap.differenceBps) / 100 : 0;
  const result = direction === "premium" ? (zh ? "溢价" : "Premium")
    : direction === "discount" ? (zh ? "折价" : "Discount")
    : direction === "parity" ? (zh ? "平价" : "At parity")
    : zh ? "价差" : "Price gap";

  return <section className={styles.tool} aria-labelledby="token-premium">
    <h2 id="token-premium">{zh ? "代币溢价与折价" : "Token premium or discount"}</h2>
    <p>{zh ? "输入同一标的、同一时点和相同报价口径的价格。仅在本机计算，不使用实时报价。" : "Enter your own prices for the same underlying, time and quote type. This calculator uses no live quotes."}</p>
    <div className={styles.workbench}>
      <div className={styles.inputs}>
        {fields.map(({ id, label, currency }) => {
          const bad = invalid.some(field => field.id === id);
          return <div className={styles.field} key={id}>
            <label htmlFor={id}>{label}</label>
            <div className={styles.entry}>
              <input id={id} inputMode="decimal" maxLength={40} autoComplete="off" spellCheck={false}
                aria-invalid={bad} aria-describedby={bad ? "amount-error" : id === "sharesPerToken" ? "ratio-note" : undefined}
                value={values[id]} onChange={event => setValues({ ...values, [id]: event.target.value })} />
              {currency && <select aria-label={zh ? label + "货币" : label + " currency"}
                aria-invalid={mismatch} aria-describedby={mismatch ? "currency-error" : undefined}
                value={values[currency]} onChange={event => setValues({ ...values, [currency]: event.target.value })}>
                {currencies.map(value => <option key={value} value={value}>{value}</option>)}
              </select>}
            </div>
          </div>;
        })}
        <p id="ratio-note">{zh ? "请使用发行人当前公布的比例，不要默认一枚代币等于一股。" : "Use the issuer’s current ratio. Don’t assume one token equals one share."}</p>
        {invalid.length > 0 && <p role="alert" id="amount-error" className={styles.error}>{zh ? "请输入正数，整数和小数部分各不超过 18 位，不含逗号。" : "Use positive numbers without commas, up to 18 digits on each side of the decimal point."}</p>}
        {mismatch && <p role="alert" id="currency-error" className={styles.error}>{zh ? "两种报价必须使用同一货币。此处不进行汇率换算。" : "Use the same currency for both prices. No exchange rate is applied."}</p>}
      </div>
      <div className={styles.readout}>
        <div className={styles.row}>
          <h3 id="gap-title">{result}</h3>
          <button type="button" disabled={values === initial} onClick={() => setValues(initial)}>{zh ? "清空" : "Clear"}</button>
        </div>
        <div role="status" aria-live="polite" aria-atomic="true">
          {gap.status === "calculated" ? <>
            <strong>
              <span className="sr-only">{result} </span>
              {percentage > 0 && percentage < .01 ? "<0.01"
                : direction === "discount" && percentage > 99.99 ? ">99.99" : percent.format(percentage)}%
            </strong>
            <p>{direction === "parity" ? (zh ? "代币和对应股票的价格相同。" : "The two prices match after adjusting for the share ratio.")
              : <>{number.format(Math.abs(gap.differencePerToken))} {gap.currency} {direction === "premium"
                ? (zh ? "高于每枚代币对应的股票价值" : "above the share value per token")
                : (zh ? "低于每枚代币对应的股票价值" : "below the share value per token")}</>}</p>
            <dl>
              {([["tokenPrice", zh ? "代币价格" : "Token price"], ["referencePerToken", zh ? "对应股票价值" : "Share value per token"]] as const).map(([key, label]) =>
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{number.format(gap[key])} {gap.currency}</dd>
                  <dd aria-hidden="true" className={styles.bar}><i style={{width: (gap[key] / Math.max(gap.referencePerToken, gap.tokenPrice)) * 100 + "%"}} /></dd>
                </div>
              )}
            </dl>
          </> : <>
            <strong aria-hidden="true">—</strong>
            <p>{mismatch || invalid.length ? (zh ? "请先修正输入。" : "Check your inputs to compare.")
              : (zh ? "填写两种价格和股数比例，即可查看价差。" : "Add both prices and the share ratio to see the difference.")}</p>
          </>}
        </div>
      </div>
    </div>
    <details><summary>{zh ? "计算方式" : "How it’s calculated"}</summary>
      <p>{zh ? "每股价格乘以每枚代币对应的股数，得到参考价值。将代币价格与参考价值的差额除以参考价值，即为溢价或折价比例。不计费用，也不代表所有权或赎回权。" : "Multiply the share price by the shares per token. The gap is the token price minus that value, divided by that value. This excludes fees and doesn’t establish ownership or redemption rights."}</p>
    </details>
  </section>;
}
