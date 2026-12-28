"use client";

import Link from "next/link";
import { ArrowRight, Refresh } from "iconoir-react";
import "./harness.css";
import { planRollback } from "@/src/server/harness/rollback";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  HarnessSummary,
  HarnessTaskFamily,
  ReleasePointer,
  StoredEvalRun,
} from "@/src/server/harness";
import {
  STOP_REASON_LABELS,
  aggregateHoldoutDeltas,
  aggregateTrainingDeltas,
  evaluatePromotionEligibility,
  explainEvolutionFocus,
  getMetricLabel,
  getOrderedFamilyMetrics,
  summarizePromotionBlock,
} from "@/src/server/harness/evolution";

const families = ["role-dialogue", "story-qa"] as const;

const familyTitle: Record<HarnessTaskFamily, string> = {
  "role-dialogue": "角色对话",
  "story-qa": "剧情问答",
};

function stateLabel(pointer: ReleasePointer) {
  if (pointer.state === "rolled_back") {
    return pointer.activeCandidateId === "baseline" ? "已回滚至基线" : "已回滚至上一方案";
  }
  if (pointer.state === "active") return "全量配置";
  if (pointer.state === "canary") return `灰度 ${pointer.canaryPercent}%`;
  return "使用基线";
}

function assessment(run: StoredEvalRun) {
  const eligible = evaluatePromotionEligibility(run).allowed;
  const stop = run.traceSummary.evolution?.stopReason;
  if (run.source !== "staging") return { eligible, label: "仅供参考", hint: "请先完成预发环境评测，再考虑调整灰度。" };
  if (eligible) return { eligible, label: "评测通过", hint: "核对样本、耗时和当前配置后，再决定是否调整灰度。" };
  if (stop && stop !== "passed") {
    const hint = {
      validation: "训练已达标，但新方案未通过独立样本复核。先看哪些指标下降，再调整方案。",
      plateau: "训练样本上基线已满分，未进入独立复核。可补充更有区分度的样本后再评。",
      budget: "已用完本次优化轮数。查看未达标的指标，调整方案后再评。",
      duplicate: "新方案与已有方案重复。请调整方案后重新评测。",
      technical: "评测中断。请先排查运行异常，再重新评测。",
    }[stop];
    return { eligible, label: STOP_REASON_LABELS[stop].badge, hint };
  }
  return { eligible, label: "暂不可放量", hint: summarizePromotionBlock(run) + "。请查看评测详情。" };
}

function holdoutScore(run: StoredEvalRun) {
  const result = aggregateHoldoutDeltas(run);
  if (result.status === "not_run") return "未复核";
  if (result.status === "incomplete") return "明细不全";
  return fmtDelta(result.compositeDelta);
}

const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});

function runTime(run: StoredEvalRun) {
  return <time dateTime={run.createdAt}>{dateFormat.format(new Date(run.createdAt))}</time>;
}

function fmtScore(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return value.toFixed(3);
}

function fmtDelta(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(3)}`;
}

function fmtMs(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return `${Math.round(value)}ms`;
}

function fmtPct(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(1)}%`;
}

function formatOrderedMetrics(
  family: HarnessTaskFamily,
  values?: Record<string, number>,
  asDelta = false,
): string {
  const ordered = getOrderedFamilyMetrics(family, values);
  if (ordered.length === 0) return asDelta ? "暂无分差" : "暂无分数";
  return ordered
    .map(([k, v]) => `${getMetricLabel(k)} ${asDelta ? fmtDelta(v) : fmtScore(v)}`)
    .join(" · ");
}

function overallScopeLabel(run: StoredEvalRun): string {
  return run.candidateSummary.holdoutTotal > 0 ? "训练+留出" : "仅训练";
}

function formatRoundStatus(r: { delta: Record<string, number>; blockers?: string[] }): string {
  if (Object.keys(r.delta).length === 0) return "技术故障未完成评分";
  if (r.blockers && r.blockers.length > 0) return `未达标 ${r.blockers.map(getMetricLabel).join("、")}`;
  return "训练达标";
}

function RunHistory({ runs, onInspect }: { runs: StoredEvalRun[]; onInspect(run: StoredEvalRun): void }) {
  const [filter, setFilter] = useState<"all" | HarnessTaskFamily>("all");
  const visible = runs.filter(run => filter === "all" || run.taskFamily === filter);
  return (
    <section className="harness-history" data-testid="harness-records" aria-label="最近评测记录">
      <div className="harness-line">
        <h2>最近评测 <span>{visible.length}</span></h2>
        <select aria-label="按任务族筛选" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
          <option value="all">全部任务</option>
          {families.map(f => <option value={f} key={f}>{familyTitle[f]}</option>)}
        </select>
      </div>
      {!visible.length ? <p className="harness-empty">{runs.length ? "近期没有该任务的评测记录，请切换筛选条件。" : "暂无评测记录。完成预发评测并导入结果后，点击刷新。"}</p> : (
        <table>
          <thead>
            <tr><th>任务 / 北京时间</th><th>评测结果</th><th>综合分</th><th>复核分差</th><th>首字 / 全程 P95</th><th>操作</th></tr>
          </thead>
          <tbody>
            {visible.map(run => {
              const result = assessment(run);
              return (
                <tr key={run.runId} data-testid="harness-record">
                  <th scope="row">{familyTitle[run.taskFamily]}{runTime(run)}</th>
                  <td><span className="harness-result" data-tone={result.eligible ? "green" : "neutral"}>{result.label}</span></td>
                  <td data-label="综合分">{run.candidateSummary.completed ? <span>{fmtScore(run.metrics.candidateComposite)} <small>({fmtDelta(run.metrics.compositeDelta)})</small></span> : "无评分"}</td>
                  <td data-label="复核分差">{holdoutScore(run)}</td>
                  <td data-label="首字 / 全程 P95">{fmtMs(run.latency.candidate.ttft.p95Ms)} / {fmtMs(run.latency.candidate.total.p95Ms)}</td>
                  <td><button type="button" className="ops-text-button" onClick={() => onInspect(run)}>详情</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

function RunDialog({ run, onClose }: { run: StoredEvalRun; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const evo = run.traceSummary.evolution;
  const holdout = aggregateHoldoutDeltas(run);
  const training = aggregateTrainingDeltas(run);
  const result = assessment(run);
  return (
    <dialog className="harness-dialog" ref={dialog} onClose={onClose} aria-labelledby="harness-dialog-title" data-testid="harness-run-detail">
      <header className="harness-line">
        <h2 id="harness-dialog-title">{familyTitle[run.taskFamily]} · 评测详情</h2>
        <button type="button" className="ops-button ops-secondary" onClick={() => dialog.current?.close()}>关闭</button>
      </header>
      <div className="harness-body">
        <div>
          <h3>{result.label}</h3>
          <p>{result.hint}</p>
          <p>质量检查 {run.qualityGateStatus} · 预发检查 {run.stagingStatus} · {runTime(run)}</p>
        </div>
        <section data-testid="holdout-detail">
          <h3>独立样本复核</h3>
          {run.fixtureSetId === "role-dialogue-v2" && <p>共情均值须提升，其他四项均值和每条样本的综合分均不能下降。</p>}
          {holdout.status === "not_run" ? <p>本次未进行独立样本复核。</p>
            : holdout.status === "complete" ? <>
              <p>共 {holdout.actualHoldoutCases} 条 · 相对基线的综合分差 <b>{fmtDelta(holdout.compositeDelta)}</b></p>
              <p>{formatOrderedMetrics(run.taskFamily, holdout.metricDelta, true)}</p>
            </> : <p>明细不全或有异常，暂不展示复核分差。已记录 {holdout.actualHoldoutCases}/{holdout.expectedHoldout} 条，候选方案异常 {run.candidateSummary.holdoutErrors} 条。</p>}
        </section>
        <section data-testid="overall-detail">
          <h3>整体评分（{overallScopeLabel(run)}）</h3>
          <p>已完成 {run.candidateSummary.completed}/{run.candidateSummary.total} 条 · 提升 {run.pairwise.casesImproved} · 持平 {run.pairwise.casesTied} · 回退 {run.pairwise.casesRegressed}</p>
          {run.candidateSummary.completed === 0 ? <p>候选样本全部失败，无有效评分。</p> : <>
            <p>综合分 {fmtScore(run.metrics.candidateComposite)} · 相对基线 {fmtDelta(run.metrics.compositeDelta)}</p>
            <p>得分　{formatOrderedMetrics(run.taskFamily, run.metrics.candidate)}</p>
            <p>分差　{formatOrderedMetrics(run.taskFamily, run.metrics.delta, true)}</p>
          </>}
          <p>首字均值 {fmtMs(run.latency.candidate.ttft.avgMs)} / P95 {fmtMs(run.latency.candidate.ttft.p95Ms)} · 全程均值 {fmtMs(run.latency.candidate.total.avgMs)} / P95 {fmtMs(run.latency.candidate.total.p95Ms)}</p>
        </section>
        <section data-testid="evolution-detail">
          <h3>训练过程{evo && `（${evo.rounds.length} / ${evo.maxRounds} 轮）`}</h3>
          {Object.keys(training).length > 0 && <p>最终方案在训练集的分差　{formatOrderedMetrics(run.taskFamily, training, true)}</p>}
          {evo ? <>
            <p>{STOP_REASON_LABELS[evo.stopReason].detail}</p>
            {evo.rounds.map(round => (
              <div key={round.round} className="harness-round">
                <b>第 {round.round} 轮 · {explainEvolutionFocus(round.focus)}</b>
                <p>相对基线 {formatOrderedMetrics(run.taskFamily, round.delta, true)} · {formatRoundStatus(round)}</p>
                <code>{round.candidateId}</code>{round.parentCandidateId && <>　承接 <code>{round.parentCandidateId}</code></>}
              </div>
            ))}
          </> : <p>单轮评测，没有自动优化记录。</p>}
        </section>
        <section>
          <h3>运行信息</h3>
          <p>运行编号 <code>{run.runId}</code></p>
          <p>末轮方案 <code>{run.selectedCandidateId}</code> · 策略 {run.candidateConfig.strategy} · 模型 {run.candidateConfig.model || "—"} · 对比结果 {run.pairwise.winner}</p>
          <p>清单 <code>{run.manifestHash.slice(0, 16)}…</code> · 训练集 <code>{run.trainingHash.slice(0, 16)}…</code> · 产物 <code>{run.artifactSha256.slice(0, 16)}…</code></p>
        </section>
      </div>
    </dialog>
  );
}

export function HarnessDesk({ compact = false }: { compact?: boolean }) {
  const [summary, setSummary] = useState<HarnessSummary | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedRun, setSelectedRun] = useState<StoredEvalRun | null>(null);
  const [importDraft, setImportDraft] = useState("");
  const [canaryPct, setCanaryPct] = useState<Record<HarnessTaskFamily, number>>({
    "role-dialogue": 10,
    "story-qa": 10,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/harness/summary", { cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as HarnessSummary;
      setSummary(data);
      setError("");
    } catch {
      setError("无法读取评测记录，请重试。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (notice) noticeRef.current?.scrollIntoView({ block: "nearest" });
  }, [notice]);

  async function submitImport() {
    if (!importDraft.trim() || busy) return;
    setBusy(true);
    setNotice("");
    try {
      const parsed = JSON.parse(importDraft) as unknown;
      const response = await fetch("/api/harness/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const payload = (await response.json()) as { error?: string; run?: StoredEvalRun; created?: boolean };
      if (!response.ok) {
        setNotice(payload.error || "导入失败");
      } else {
        setImportDraft("");
        setNotice(payload.created ? `已导入不可变评测记录 ${payload.run?.runId}` : `记录 ${payload.run?.runId} 已存在（幂等跳过）`);
        await load();
      }
    } catch {
      setNotice("无法导入，请检查 JSON 格式和网络连接，刷新核对记录后再试。");
    } finally {
      setBusy(false);
    }
  }

  async function promote(family: HarnessTaskFamily, run: StoredEvalRun, pointer: ReleasePointer) {
    if (busy) return;
    const pct = canaryPct[family];
    if (!window.confirm(`确认将「${familyTitle[family]}」的方案 ${run.selectedCandidateId} 配置为 ${pct}%？`)) return;
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/harness/release/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskFamily: family,
          runId: run.runId,
          canaryPercent: pct,
          expectedVersion: pointer.version,
          reason: `Ops 面板灰度推进 ${run.selectedCandidateId} (${pct}%)`,
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setNotice(payload.error || "灰度推进失败");
      } else {
        setNotice(`${familyTitle[family]} 的灰度配置已更新为 ${run.selectedCandidateId}（${pct}%）`);
        await load();
      }
    } catch {
      setNotice("未能确认灰度配置，请刷新核对后再操作。");
    } finally {
      setBusy(false);
    }
  }

  async function rollback(family: HarnessTaskFamily, pointer: ReleasePointer) {
    if (busy) return;
    const planned = planRollback(pointer);
    const target = planned.activeCandidateId === "baseline" ? "基线（停止灰度）" : `${planned.activeCandidateId}（${planned.canaryPercent}%）`;
    if (!window.confirm(`确认将「${familyTitle[family]}」的配置回滚至${target}？`)) return;
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/harness/release/rollback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskFamily: family,
          expectedVersion: pointer.version,
          reason: "Ops 面板手动回滚",
        }),
      });
      const payload = (await response.json()) as { error?: string; pointer?: ReleasePointer };
      if (!response.ok || !payload.pointer) {
        setNotice(payload.error || "回滚失败");
      } else {
        const restored = payload.pointer;
        setNotice(`${familyTitle[family]} 已回滚至 ${restored.activeCandidateId}（候选流量 ${restored.canaryPercent}%）`);
        await load();
      }
    } catch {
      setNotice("未能确认回滚结果，请刷新核对后再操作。");
    } finally {
      setBusy(false);
    }
  }

  const Heading = compact ? "h2" : "h1";
  const locked = busy || loading || Boolean(error);
  const keepBaseline = summary && families.every(f => {
    const { pointer, latestRun } = summary.families[f];
    return pointer.activeCandidateId === "baseline" && latestRun && !evaluatePromotionEligibility(latestRun).allowed;
  });

  return (
    <section className="harness-desk" data-compact={compact} data-testid="harness-desk" aria-label="对话评测与灰度">
      <header className="harness-line">
        <Heading>对话评测与灰度</Heading>
        <div className="harness-actions">
          <button type="button" className="ops-button ops-secondary" disabled={busy || loading} onClick={() => void load()}>
            <Refresh width={15} height={15} aria-hidden />{loading ? "读取中" : error ? "重试" : "刷新"}
          </button>
          {compact && <Link href="/harness" className="ops-text-button">打开完整面板</Link>}
        </div>
      </header>
      {!compact && !error && <p className="harness-intro">
        {keepBaseline ? "两项都沿用原方案（基线），暂时无需调整灰度。点「查看详情」了解新方案未通过的原因。"
          : "先查看最新评测，再决定是否让部分读者试用新方案。刷新只会读取已有结果。"}
      </p>}
      {loading && !summary && <p role="status">正在读取评测记录…</p>}
      {error && <p role="alert">{error}{summary && " 目前显示上次读取的数据，刷新成功后才能调整配置。"}</p>}
      {notice && <p ref={noticeRef} role="status">{notice}</p>}

      {summary && <>
        <div className="harness-families">
          {families.map(family => {
            const { pointer: p, latestRun: run, totalRuns, passedRuns, activeHoldoutBlock } = summary.families[family];
            const result = run && assessment(run);
            const target = planRollback(p);
            const canRollback = p.activeCandidateId !== target.activeCandidateId || p.activeRunId !== target.activeRunId || p.canaryPercent !== target.canaryPercent;
            const unchanged = run && p.activeRunId === run.runId && p.canaryPercent === canaryPct[family];
            return (
              <article className="harness-family" key={family} data-testid={`harness-family-${family}`}>
                <div className="harness-line">
                  <h3>{familyTitle[family]}</h3>
                  <span className="ops-tag" data-tone={p.state === "canary" ? "orange" : p.state === "active" ? "green" : "blue"}>
                    {stateLabel(p)}
                  </span>
                </div>
                {activeHoldoutBlock && <p role="alert" data-testid="active-holdout-warning">
                  当前配置关联的评测 <code>{p.activeRunId}</code> 未通过独立复核。{activeHoldoutBlock}。
                  控制器刷新后读者端使用基线。请先核对回滚目标和实际流量，再重新评测。
                </p>}
                {run && result ? <>
                  <div className="harness-outcome">
                    <strong>{result.label}</strong>
                    {runTime(run)}
                  </div>
                  {!compact && <p className="harness-hint">{result.hint}</p>}
                </> : <p className="harness-hint">{totalRuns ? "近期列表没有这项任务的记录。" : "暂无评测。请先导入预发评测结果。"}</p>}
                <div className="harness-family-footer">
                  {run && <button type="button" className="ops-button ops-secondary" onClick={() => setSelectedRun(run)}>
                    查看详情 <ArrowRight width={15} height={15} aria-hidden />
                  </button>}
                  <details>
                    <summary>灰度配置</summary>
                    <div className="harness-config">
                      <p>当前方案 <code>{p.activeCandidateId}</code>（{p.canaryPercent}%） · 上一方案 <code>{p.previousCandidateId}</code> · 版本 {p.version}</p>
                      <p>累计评测 {totalRuns} 次，其中 {passedRuns} 次通过质量和预发检查。</p>
                      <p>回滚阈值　错误率 &gt; {fmtPct(p.thresholds.maxErrorRate)} · 超时率 &gt; {fmtPct(p.thresholds.maxTimeoutRate)} · 质量回退 &gt; {fmtScore(p.thresholds.maxQualityRegression)}</p>
                      {run && result?.eligible ? <>
                        <p>最新方案 <code>{run.selectedCandidateId}</code>，配置比例按会话生效。</p>
                        <div className="harness-actions">
                          <label>灰度比例{" "}
                            <select aria-label={`${familyTitle[family]} 灰度比例`} value={canaryPct[family]} disabled={locked}
                              onChange={e => setCanaryPct(prev => ({ ...prev, [family]: Number(e.target.value) }))}>
                              {[5, 10, 25, 50, 100].map(pct => <option key={pct} value={pct}>{pct}%</option>)}
                            </select>
                          </label>
                          <button type="button" className="ops-button ops-primary" disabled={locked || Boolean(unchanged)}
                            onClick={() => void promote(family, run, p)}>{unchanged ? "当前配置" : "更新灰度配置"}</button>
                        </div>
                      </> : <p>{run ? "最新评测未通过，不能放量。" : "暂无可配置的新方案。"}</p>}
                      {canRollback && <button type="button" className="ops-button ops-secondary" disabled={locked}
                        onClick={() => void rollback(family, p)}>
                        {target.canaryPercent === 0 ? "回滚至基线" : `回滚至上一方案（${target.canaryPercent}%）`}
                      </button>}
                    </div>
                  </details>
                </div>
              </article>
            );
          })}
        </div>

        {compact ? <details className="harness-section">
          <summary>最近评测记录（{summary.recentRuns.length}）</summary>
          <RunHistory runs={summary.recentRuns} onInspect={setSelectedRun} />
        </details> : <RunHistory runs={summary.recentRuns} onInspect={setSelectedRun} />}

        {selectedRun && <RunDialog run={selectedRun} onClose={() => setSelectedRun(null)} />}

        {!compact && (
          <details className="harness-section">
            <summary>导入评测结果</summary>
            <p>粘贴预发环境生成的 EvalArtifact JSON。导入后保留原始记录，不会启动新评测。</p>
            <textarea aria-label="评测 Artifact JSON" rows={6} value={importDraft} disabled={busy}
              onChange={e => setImportDraft(e.target.value)} placeholder="folio-harness-artifact/v1" />
            <button type="button" className="ops-button ops-secondary" disabled={busy || loading || !importDraft.trim()} onClick={() => void submitImport()}>
              校验并导入
            </button>
          </details>
        )}

        <details className="harness-section">
          <summary>灰度与发布审计记录（{summary.recentAudit.length}）</summary>
          {summary.recentAudit.length === 0 ? <p>暂无审计记录。</p> : summary.recentAudit.map(entry => (
            <p key={entry.id}>
              {dateFormat.format(new Date(entry.createdAt))} · <b>{entry.action}</b> · {familyTitle[entry.taskFamily]} ·{" "}
              <code>{entry.fromCandidateId ?? "—"}</code> → <code>{entry.toCandidateId}</code> ({entry.toCanaryPercent}%) · {entry.actor} · {entry.reason}
            </p>
          ))}
        </details>
      </>}
    </section>
  );
}
