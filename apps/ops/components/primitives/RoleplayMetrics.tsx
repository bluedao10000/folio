"use client";

import React, { useEffect, useState } from "react";
import { roleplayReport, type RoleplayReport } from "../../src/contracts/roleplay-metrics";
import { formatDate, formatNumber, formatRate } from "../site/ops-data";

type Metric = RoleplayReport["rows"][number];
const seconds = (ms: number | null) => ms === null ? "—" : (ms / 1000).toFixed(1) + " 秒";

export function RoleplaySummary({ row }: { row: Metric }) {
  const ratio = (label: string, n: number, base: number) => (
    <div className="ops-kpi">
      <span>{label}</span><strong>{base ? formatRate(n, base) : "—"}</strong>
      <p>{base ? formatNumber(n) + " / " + formatNumber(base) : "暂无可计算样本"}</p>
    </div>
  );
  return <>
    <div className="ops-insight-grid">
      <div className="ops-kpi"><span>首轮请求</span><strong>{formatNumber(row.attempts)}</strong>
        <p>过期未确认 {row.expired}</p></div>
      <div className="ops-kpi"><span>首答 P50</span><strong>{seconds(row.p50Ms)}</strong><p>仅首次成功</p></div>
      <div className="ops-kpi"><span>首答 P95</span><strong>{seconds(row.p95Ms)}</strong><p>仅首次成功</p></div>
      {ratio("首轮失败率", row.failed, row.attempts - row.expired)}
      {ratio("重试成功率", row.recovered, row.retried)}
      {ratio("次日复聊", row.dayReturns, row.dayBase)}
      {ratio("7 天内同角色", row.roleReturns, row.roleBase)}
      {ratio("14 天内下一集", row.episodeReturns, row.episodeBase)}
    </div>
    <details>
      <summary>统计口径 · {formatNumber(row.readers)} 位完成对话的读者</summary>
      <p>首轮按会话尚无回答时受理的发言统计。同一请求按保留记录中的首次结算日归组。耗时从服务端受理到回复入库，不含客户端网络耗时。过期未确认单列。失败后以相同请求重试，多次只算一次。重刷、退出及并发重复不计。</p>
      <p>按北京时间，以所选范围内每位读者首次完成回复的日期为起点。只纳入已过完整观察期的读者。次日看任意角色，第 1–7 天看同作品同角色，第 1–14 天看同作品集数加一，包含下一集尚未上线的情况。游客过期或换设备可能漏计，登录认领在同平台合并。</p>
    </details>
  </>;
}

export function RoleplayMetrics({ demo }: { demo: boolean }) {
  const [platform, setPlatform] = useState<RoleplayReport["platform"]>("web");
  const [index, setIndex] = useState(0);
  const [reload, refresh] = useState(0);
  const [report, setReport] = useState<RoleplayReport | "not_configured" | null>();
  useEffect(() => {
    if (demo) return;
    const abort = new AbortController();
    setReport(undefined);
    setIndex(0);
    void fetch("/api/roleplay-metrics?platform=" + platform, { cache: "no-store", signal: abort.signal })
      .then(async response => {
        if (!response.ok) {
          const error = await response.json().catch(() => null);
          if (!abort.signal.aborted) setReport(error?.code === "not_configured" ? "not_configured" : null);
          return;
        }
        const data = roleplayReport.parse(await response.json());
        if (data.platform !== platform) throw new Error();
        if (!abort.signal.aborted) setReport(data);
      }).catch(() => { if (!abort.signal.aborted) setReport(null); });
    return () => abort.abort();
  }, [platform, reload, demo]);

  if (demo) return null;
  const active = report !== "not_configured" && report?.platform === platform ? report : undefined;
  const row = active?.rows[index];
  return <section className="ops-chart-card ops-roleplay-report" aria-label="角色对话质量和复聊">
    <div className="ops-chart-head">
      <div><h2>角色对话质量和复聊</h2>
        <p>近 28 天 · 全站参与统计的读者，独立于推广包筛选</p></div>
      <button type="button" className="ops-text-button" onClick={() => refresh(n => n + 1)}>刷新</button>
    </div>
    <div className="ops-report-filters">
      <select aria-label="统计平台" value={platform} onChange={e => setPlatform(e.target.value === "ios" ? "ios" : "web")}>
        <option value="web">国内 H5</option><option value="ios">iOS · 自愿开启</option>
      </select>
      {active && <select aria-label="统计角色" value={index} onChange={e => setIndex(Number(e.target.value))}>
        {active.rows.map((r, i) => <option key={i} value={i}>{i ? r.character + " · " + r.work : "全部角色"}</option>)}
      </select>}
    </div>
    {active && row ? <>
      <p>截至 {formatDate(active.asOf)} · 北京时间</p>
      {!row.readers && !row.attempts ? <p>暂无已结算的角色对话样本</p> : <RoleplaySummary row={row} />}
    </> : <p role="status">{report === "not_configured" ? "未接入读者站指标，请核对指标地址和访问令牌。"
      : report === null ? "暂时无法读取复聊数据，请检查指标服务或重试。" : "正在读取复聊数据…"}</p>}
  </section>;
}
