"use client";

import { useLanguage } from "@/app/ui/language-provider";
import ResearchResult from "./research-result";
import { ConsoleState } from "./state";

export type ResearchJob = {
  id: string;
  project_id: string;
  ticker: string;
  status: string;
  attempt_count: number;
  max_attempts: number;
  result: unknown;
  error_code: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  next_attempt_at: string | null;
  cancel_requested_at: string | null;
};

const stages: Record<string, [string, string]> = {
  queued: ["Queued", "排队中"],
  running: ["Running", "执行中"],
  retry_wait: ["Waiting to retry", "等待重试"],
  complete: ["Complete", "已完成"],
  failed: ["Failed", "失败"],
  cancelled: ["Cancelled", "已取消"],
  cancelling: ["Cancelling", "取消中"],
};

export default function ResearchJobs({ jobs, busy, writableProjectIds, onRefresh, onOpenExplorer, onCancel }: {
  jobs: ResearchJob[];
  busy: boolean;
  writableProjectIds: ReadonlySet<string>;
  onRefresh: () => void;
  onOpenExplorer: () => void;
  onCancel: (id: string) => void;
}) {
  const { language } = useLanguage();
  const chinese = language === "zh-CN";
  const text = (en: string, zh: string) => chinese ? zh : en;
  const time = new Intl.DateTimeFormat(chinese ? "zh-CN" : "en-US", { dateStyle: "short", timeStyle: "short" });
  const title = text("Research jobs", "研究任务");
  const recent = text("Recent jobs", "近期任务");

  return <>
    <h1>{title}</h1>
    <section className="tic-panel" aria-label={title}>
      <div className="tic-job-toolbar">
        <h2>{recent}</h2>
        <button type="button" className="tic-button" onClick={onRefresh}>{text("Refresh", "刷新")}</button>
      </div>
      {jobs.length ? <div className="tic-table-wrap tic-research-jobs" tabIndex={0} role="region" aria-label={recent}>
        <table>
          <thead><tr>
            <th scope="col">{text("Ticker", "股票代码")}</th>
            <th scope="col">{text("Status", "状态")}</th>
            <th scope="col">{text("Attempts", "尝试次数")}</th>
            <th scope="col">{text("Submitted", "提交时间")}</th>
            <th scope="col">{text("Result", "结果")}</th>
            <th scope="col">{text("Actions", "操作")}</th>
          </tr></thead>
          <tbody>{jobs.map(job => {
            const stage = job.cancel_requested_at && job.status === "running" ? "cancelling" : job.status;
            const label = stages[stage]?.[chinese ? 1 : 0] ?? text("Status unavailable", "状态不可用");
            const retryAt = job.status === "retry_wait" ? job.next_attempt_at : null;
            return <tr key={job.id}>
              <th scope="row">{job.ticker}</th>
              <td>
                <span className={`tic-job-status is-${job.status}`}>{label}</span>
                {retryAt && <small>{text("Retry after", "重试时间")} <time dateTime={retryAt}>{time.format(new Date(retryAt))}</time></small>}
                {job.status === "running" && job.started_at && <small>
                  {text("First started", "首次开始")} <time dateTime={job.started_at}>{time.format(new Date(job.started_at))}</time>
                </small>}
                {job.completed_at && <small>
                  {text("Finished", "结束时间")} <time dateTime={job.completed_at}>{time.format(new Date(job.completed_at))}</time>
                </small>}
                {job.error_code && <small>{job.error_code}</small>}
              </td>
              <td>{job.attempt_count}/{job.max_attempts}</td>
              <td><time dateTime={job.created_at}>{time.format(new Date(job.created_at))}</time></td>
              <td>{job.status === "complete" && job.result !== null && typeof job.result === "object" && <ResearchResult result={job.result} />}</td>
              <td>{["queued", "retry_wait", "running"].includes(job.status) && writableProjectIds.has(job.project_id) &&
                <button type="button" className="tic-button tic-secondary" disabled={busy || !!job.cancel_requested_at} onClick={() => onCancel(job.id)}>
                  {text("Cancel", "取消")}
                </button>}
              </td>
            </tr>;
          })}</tbody>
        </table>
      </div> : <ConsoleState
        eyebrow={title}
        title={text("No research jobs yet", "暂无研究任务")}
        description={text("Submit a company snapshot in the API explorer.", "在 API 浏览器中提交公司快照。")}
        action={{ label: text("Open API explorer", "打开 API 浏览器"), onClick: onOpenExplorer }}
      />}
    </section>
  </>;
}
