"use client";

import { GraphUp, NavArrowRight, Sparks } from "iconoir-react";
import { Liveline } from "liveline";
import { useState } from "react";
import type { Pack } from "@/src/contracts/ops-types";
import { publishedPacks, recommendation, type Recommendation } from "@/src/contracts/funnel";
import { RoleplayMetrics } from "./RoleplayMetrics";
import { channelLabels, formatDate, formatNumber, formatRate, summarize } from "../site/ops-data";

const stageLabels = ["有效访问", "完成首轮", "聊满两轮", "两轮后认领"];

export function InsightCards({ packs: results, filtered, demo, dark, onOpen, onClear, onUse }: {
  packs: Pack[]; filtered: boolean; demo: boolean; dark: boolean;
  onOpen(pack: Pack): void; onClear(): void; onUse(target: NonNullable<Recommendation["target"]>): void;
}) {
  const packs = publishedPacks(results);
  const [anchor] = useState(() => Date.now() / 1_000);
  const [stage, setStage] = useState<number | null>(null);
  const { totals, reported } = summarize(packs);
  const counts = [totals.clicks, totals.guestTurn1Users, totals.guestTurn2Users, totals.registeredUsers];
  const rates = ["按推广包和访问会话去重", `开聊率 ${formatRate(counts[1], counts[0])}`, `占首轮 ${formatRate(counts[2], counts[1])}`, `占有效访问 ${formatRate(counts[3], counts[0])}`];
  const tracked = packs.filter(({ link }) => link.syncedAt);
  const last = tracked.map(({ link }) => link.syncedAt ?? "").sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  const points = counts.map((value, i) => ({ time: anchor - (3 - i) * 20, value }));
  const { text, target } = recommendation(packs);

  return (
    <div className="ops-insights" data-testid="insights">
      <div className="ops-insights-head">
        <h1>进站试聊漏斗</h1>
        <div><span className="ops-tag" data-tone={demo ? "orange" : "blue"}>{demo ? "演示数据" : filtered ? "查询结果" : "已发布图文包"}</span>
          {filtered && <button type="button" className="ops-text-button" onClick={onClear}>查看全部</button>}</div>
      </div>
      <div className="ops-insight-grid">
        {stageLabels.map((label, i) => (
          <div key={label} className="ops-kpi" data-selected={stage === i}>
            <span>{label}</span><strong>{reported ? formatNumber(counts[i]) : "—"}{reported > 0 && <small> 次</small>}</strong>
            <p>{reported ? rates[i] : "暂无数据"}</p>
          </div>
        ))}
      </div>
      {reported > 0 && <p className="ops-stage-summary">
        聊满三轮 {totals.guestTurn3Users === undefined ? "—" : formatNumber(totals.guestTurn3Users) + " 次 · 占首轮 " + formatRate(totals.guestTurn3Users, totals.guestTurn1Users)}
        {"　"}开聊后登录保存 {totals.claimedUsers === undefined ? "—" : formatNumber(totals.claimedUsers) + " 次 · 占首轮 " + formatRate(totals.claimedUsers, totals.guestTurn1Users)}
        {"　"}认领含已有账号，轮数表示对话深度。
      </p>}
      <section className="ops-chart-card" aria-label="进站到认领各环节访问会话数">
        <div className="ops-chart-head"><div><h2>分阶段转化</h2><p>{reported ? `${reported} 个追踪包 · 更新于 ${formatDate(last)}` : "等待归因回执"}</p></div>
          {reported > 0 && <span className="ops-chart-legend"><i />累计转化</span>}</div>
        {reported ? (
          <>
            <div className="ops-chart" aria-hidden="true">
              <Liveline data={points} value={counts[3]} paused window={62} lineWidth={2.4} color={dark ? "#83acff" : "#356bdf"}
                theme={dark ? "dark" : "light"} grid fill scrub={false} pulse={false} momentum={false} badge={false} cursor="default"
                formatTime={() => ""} formatValue={(v) => formatNumber(Math.round(v))} padding={{ top: 18, right: 48, bottom: 9, left: 14 }} />
            </div>
            <div className="ops-stage-labels">
              {stageLabels.map((label, i) => <button key={label} type="button" aria-pressed={stage === i} onPointerEnter={() => setStage(i)}
                onPointerLeave={() => setStage(null)} onClick={() => setStage(stage === i ? null : i)}>{label}</button>)}
            </div>
          </>
        ) : <div className="ops-chart-empty"><GraphUp width={26} height={26} /><p>暂无可归因的开聊数据</p></div>}
      </section>
      <section className="ops-recommendation">
        <Sparks width={20} height={20} aria-hidden="true" />
        <div><h2>选题建议</h2><p>{text}</p>
          {target && <button type="button" className="ops-button ops-secondary" onClick={() => onUse(target)}>带入创作室 <NavArrowRight width={14} height={14} /></button>}</div>
      </section>
      <RoleplayMetrics demo={demo} />
      {packs.length > 0 && (
        <section className="ops-insight-packs">
          <h2>图文快照</h2>
          {packs.slice(0, 20).map((pack) => (
            <button type="button" key={pack.id} onClick={() => onOpen(pack)}>
              <span>{pack.title}<small>{channelLabels[pack.link.channel]}</small></span>
              <strong>{pack.link.syncedAt ? formatRate(pack.link.guestTurn1Users, pack.link.clicks) : "—"}</strong>
              <NavArrowRight width={14} height={14} aria-hidden="true" />
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
