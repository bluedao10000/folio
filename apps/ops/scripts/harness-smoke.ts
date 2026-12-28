import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import type { HarnessFamilySummary, HarnessSummary, HarnessTaskFamily, StoredEvalRun } from "../src/server/harness";

// Long opaque identifiers, a failed holdout and an untested candidate at the training ceiling.
export function harnessFixture(empty = false): HarnessSummary {
  const recentRuns = Array.from({ length: empty ? 0 : 9 }, (_, i): StoredEvalRun => {
    const role = i % 3 !== 1;
    const taskFamily = role ? "role-dialogue" : "story-qa";
    const createdAt = new Date(Date.UTC(2026, 11, 22, 8, 56 - i * 5)).toISOString();
    const selectedCandidateId = `cand-c524453427e4c82${i}`;
    const stats = (ms: number) => ({ samples: 8, avgMs: ms, p50Ms: ms, p95Ms: ms, maxMs: ms });
    const latency = { ttft: stats(584), total: stats(1866) };
    const sample = { total: 8, completed: 8, errors: 0, timeouts: 0, holdoutTotal: role ? 4 : 0,
      holdoutErrors: 0, errorRate: 0, timeoutRate: 0, latency };
    const baselineComposite = role ? 0.906 : 1;
    const candidateComposite = role ? 0.902 : 1;
    const compositeDelta = role ? -0.004 : 0;
    const stopReason = role ? "validation" : "plateau";
    return {
      runId: `srun-${taskFamily}-20261222085${i}05-${"f".repeat(32)}`, taskFamily, createdAt,
      schemaVersion: "folio-harness-artifact/v1", source: "staging", importedAt: createdAt, importedBy: "demo",
      manifestId: taskFamily, fixtureSetId: taskFamily, manifestHash: "a".repeat(64), trainingHash: "b".repeat(64),
      artifactSha256: "c".repeat(64), selectedCandidateId, baselineCandidateId: "baseline",
      candidateConfig: { promptVersion: "v1", strategy: taskFamily }, stagingStatus: "FAIL", stagingReasons: [stopReason],
      qualityGateStatus: "FAIL", qualityGate: { status: "FAIL", checks: { evolutionPassed: false }, reasons: [stopReason] },
      baselineSummary: { ...sample, candidateId: "baseline", compositeScore: baselineComposite },
      candidateSummary: { ...sample, candidateId: selectedCandidateId, compositeScore: candidateComposite },
      latency: { baseline: latency, candidate: latency },
      metrics: { baselineComposite, candidateComposite, compositeDelta },
      pairwise: {
        winner: role ? "baseline" : "tie", compositeDelta, casesImproved: role ? 4 : 0, casesRegressed: role ? 4 : 0,
        casesTied: role ? 0 : 8, ttftDeltaMs: 0, totalLatencyDeltaMs: 0, errorRateDelta: 0, timeoutRateDelta: 0,
        cases: Array.from({ length: sample.holdoutTotal }, (_, n) => ({
          fixtureId: `sample-${n}`, holdout: true, winner: "baseline", baselineComposite: 0.9, candidateComposite: 0.863,
          compositeDelta: -0.037, metricDelta: { empathy: -0.058 }, baselineTtftMs: 584, candidateTtftMs: 584,
          baselineTotalMs: 1866, candidateTotalMs: 1866,
        })),
      },
      traceSummary: { traceSchemaVersion: "folio-trace/v1", totalTraces: 16, errorTraces: 0, holdoutTraces: sample.holdoutTotal * 2,
        evolution: { stopReason, maxRounds: 3, rounds: [{ round: 1, candidateId: selectedCandidateId, focus: "seed",
          delta: role ? { empathy: 0.025, voice: 0.015 } : { evidence: 0, citationSafety: 0 } }] } },
    };
  });
  function family(taskFamily: HarnessTaskFamily): HarnessFamilySummary {
    const runs = recentRuns.filter(run => run.taskFamily === taskFamily);
    const rolledBack = !empty && taskFamily === "role-dialogue";
    return {
      taskFamily, latestRun: runs[0] ?? null, totalRuns: runs.length, passedRuns: 0, recentAudit: [],
      pointer: {
        taskFamily, state: rolledBack ? "rolled_back" : "baseline", canaryPercent: 0,
        activeCandidateId: "baseline", previousCandidateId: "baseline", activeRunId: null, previousRunId: null,
        activeArtifactSha256: null, previousArtifactSha256: null, previousRollout: null, version: rolledBack ? 3 : 1,
        thresholds: { maxErrorRate: 0.05, maxTimeoutRate: 0.05, maxQualityRegression: 0.03 },
        updatedAt: "2026-12-22T00:00:00Z", updatedBy: "demo", lastReason: "demo",
      },
    };
  }
  return { families: { "role-dialogue": family("role-dialogue"), "story-qa": family("story-qa") }, recentRuns, recentAudit: [] };
}

export async function exerciseHarness(page: Page, origin: string, capture: (name: string) => Promise<void>) {
  let summary = harnessFixture();
  let offline = false;
  const unexpected: string[] = [];
  await page.route("**/api/harness/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET" || path !== "/api/harness/summary") {
      unexpected.push(request.method() + " " + path);
      return route.abort();
    }
    return offline ? route.fulfill({ status: 503 }) : route.fulfill({ json: summary });
  });

  const panel = page.locator("main.harness-page");
  const role = panel.getByTestId("harness-family-role-dialogue");
  const open = role.getByRole("button", { name: /查看详情/ });
  const records = panel.getByTestId("harness-records");
  const rows = records.getByTestId("harness-record");
  const audit = panel.getByText(/灰度与发布审计记录/);
  for (const width of [1165, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 760 });
    await page.goto(origin + "/harness");
    await open.waitFor();
    await panel.getByText(/暂时无需调整灰度/).waitFor();
    assert.equal(await role.locator("button").count(), 1, "no release or redundant rollback at baseline");
    assert.equal(await rows.count(), 9);
    assert(await open.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight), "latest result below fold");
    assert(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), "horizontal clipping");
    await capture("harness-" + width);

    const top = await open.evaluate(el => el.getBoundingClientRect().top);
    await open.click();
    const detail = page.getByTestId("harness-run-detail");
    await detail.waitFor();
    assert((await detail.textContent())?.includes(summary.recentRuns[0].runId));
    const dialog = page.getByRole("dialog");
    assert(await dialog.evaluate(el => {
      const box = el.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= innerHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
    }), "detail must fit the viewport");
    await capture("harness-detail-" + width);
    if (width === 390) await page.keyboard.press("Escape");
    else await dialog.getByRole("button", { name: "关闭" }).click();
    await detail.waitFor({ state: "hidden" });
    assert(Math.abs(await open.evaluate(el => el.getBoundingClientRect().top) - top) <= 1);
    assert(await open.evaluate(el => el === document.activeElement));

    // A locator click auto-scrolls even when a user cannot scroll the page.
    assert(await audit.evaluate(el => el.getBoundingClientRect().bottom > innerHeight));
    await page.mouse.move(width / 2, 320);
    await page.mouse.wheel(0, 8000);
    await page.waitForFunction(el => {
      const box = el.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= innerHeight + 1;
    }, await audit.elementHandle());
    await records.getByLabel("按任务族筛选").selectOption("story-qa");
    assert.equal(await rows.count(), 3);
    await rows.last().getByRole("button", { name: "详情" }).click();
    await detail.getByText("本次未进行独立样本复核。").waitFor();
    assert((await detail.textContent())?.includes(summary.recentRuns[7].runId));
    await page.keyboard.press("Escape");
    await detail.waitFor({ state: "hidden" });
    assert.equal(await rows.count(), 3);
  }
  offline = true;
  await panel.getByRole("button", { name: "刷新" }).click();
  await panel.getByRole("alert").waitFor();
  assert.equal(await rows.count(), 3, "refresh failure should preserve the displayed results");
  offline = false;
  summary = harnessFixture(true);
  await panel.getByRole("button", { name: "重试" }).click();
  await records.getByText(/暂无评测记录/).waitFor();
  assert.equal(await open.count(), 0);
  summary = harnessFixture();
  const pointer = summary.families["role-dialogue"].pointer;
  Object.assign(pointer, {
    state: "canary", activeRunId: "srun-current", activeCandidateId: "cand-current",
    activeArtifactSha256: "a".repeat(64), canaryPercent: 25, previousRunId: "srun-prev",
    previousCandidateId: "cand-prev", previousArtifactSha256: "b".repeat(64),
  });
  pointer.previousRollout = { runId: "srun-prev", state: "canary", canaryPercent: 10, thresholds: pointer.thresholds };
  await panel.getByRole("button", { name: "刷新" }).click();
  await open.waitFor();
  await role.locator("summary").click();
  let confirmation = "";
  page.once("dialog", async dialog => {
    confirmation = dialog.message();
    await dialog.dismiss();
  });
  await role.getByRole("button", { name: "回滚至上一方案（10%）" }).click();
  assert.match(confirmation, /cand-prev（10%）/);

  // A pre-migration pointer has a previous ID but no reliable traffic level.
  pointer.previousRollout = null;
  await panel.getByRole("button", { name: "刷新" }).click();
  await role.getByRole("button", { name: "回滚至基线" }).waitFor();
  assert.equal(await role.getByRole("button", { name: /回滚至上一方案/ }).count(), 0);
  assert.deepEqual(unexpected, []);
  console.info("PASS · Harness scroll / details / filtering / empty state / safe rollback preview");
}
