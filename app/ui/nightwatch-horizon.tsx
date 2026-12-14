"use client";

import { useLanguage } from "./language-provider";
import "./nightwatch-horizon.css";

function Observatory() {
  return <svg aria-hidden="true" viewBox="0 0 420 190" fill="none">
    <g stroke="#91d9ce" opacity=".38">
      {[54, 72, 90, 108, 126].map(r => <circle key={r} cx="238" cy="132" r={r} strokeDasharray={r === 108 ? "2 5" : undefined} />)}
      <path d="M238 0V132M96 132H385M144 38L332 226M333 37L220 150"/>
    </g>
    <path fill="#ffd592" d="M168 32a24 24 0 1 0 25 34 29 29 0 0 1-25-34"/>
    <path fill="#295562" d="M0 160L67 107 97 124 140 91 204 138 300 99 323 110 368 70 420 105V190H0Z"/>
    <path fill="#173a48" d="M0 123L94 158 152 126 224 162 335 122 354 127 420 94V190H0Z"/>
    <path fill="#9cebd7" opacity=".21" d="M262 101L394 8 420 54Z"/>
    <g stroke="#adecd9" strokeWidth="2" fill="#102932">
      <path d="M206 152V122a32 32 0 0 1 64 0v30M199 122H277M228 91Q247 101 247 122M213 132H261"/>
      <path d="M246 97l32-18 5 9-28 17Z"/>
    </g>
    <path fill="#ffd592" d="M215 137h8v6h-8zm14 0h8v6h-8zm14 0h8v6h-8z"/>
    <path fill="#081e29" d="M0 180L106 165 198 146 276 146 323 158 420 130V190H0Z"/>
    {[[83,70],[310,34],[238,24],[122,22],[360,62],[68,34]].map(([x,y]) =>
      <path key={x} transform={`translate(${x} ${y})`} fill="#e4fffa" d="M0-5L1-1 5 0 1 1 0 5-1 1-5 0-1-1Z"/>)}
  </svg>;
}

export default function NightwatchHorizon({ mini = false }: { mini?: boolean }) {
  const zh = useLanguage().language === "zh-CN";
  const links = [
    ["controls", zh ? "复核设置" : "Review controls"],
    ["market", zh ? "市场复核" : "Market review"],
    ["risk", zh ? "风险控制" : "Risk controls"],
    ["history", zh ? "决策历史" : "Decision history"],
  ];
  return <header className={mini ? "nw-horizon nw-mini" : "nw-horizon"}>
    <div>
      <span>{zh ? "模拟交易 · 4 小时" : "Paper mode · 4H"}</span>
      <h1 id={mini ? "mode-gate-title" : undefined}>Nightwatch</h1>
      <p>{mini
        ? (zh ? "切换至完整视图，查看已收盘的四小时 K 线、风控规则和模拟决策。切换不会启动检查。" : "Open Full to inspect completed four-hour candles, risk rules and simulated decisions. Switching views won’t run a check.")
        : (zh ? "查看已收盘的四小时 K 线，核对风险限制并追踪模拟成交。" : "Inspect completed four-hour candles, check risk limits and trace simulated fills.")}</p>
    </div>
    <Observatory />
    {!mini && <nav aria-label={zh ? "夜间观察导航" : "Nightwatch sections"}>
      {links.map(([id,label]) => <a key={id} href={`#nw-${id}`}>{label}<span aria-hidden="true">↓</span></a>)}
    </nav>}
  </header>;
}
