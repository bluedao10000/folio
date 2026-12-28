import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GET } from "../app/api/roleplay-metrics/route";
import { RoleplaySummary } from "../components/primitives/RoleplayMetrics";
import { roleplayReport } from "../src/contracts/roleplay-metrics";

const total = {
  work: "", character: "", attempts: 5, failed: 2, expired: 1, retried: 1, recovered: 1,
  p50Ms: 4210, p95Ms: 12340, readers: 4, dayBase: 2, dayReturns: 0,
  roleBase: 0, roleReturns: 0, episodeBase: 0, episodeReturns: 0,
};
const report = { asOf: "2026-08-11T00:00:00.129567Z", platform: "ios", rows: [total, { ...total, work: "rain", character: "小雪" }] };

test("reports require a total, valid denominators and no individual identifiers", () => {
  assert.deepEqual(roleplayReport.parse(report), report);
  for (const invalid of [
    { dayReturns: 3 }, { readers: 1 }, { roleBase: 3 }, { recovered: 2 },
    { retried: 3 }, { p95Ms: 200 }, { p50Ms: null }, { expired: 4 },
    { audience: "private" }, { work: "wrong" },
  ]) assert.equal(roleplayReport.safeParse({ ...report, rows: [{ ...total, ...invalid }] }).success, false);
  assert.equal(roleplayReport.safeParse({ ...report, rows: [] }).success, false);
});

test("unobserved windows are not zero returns and unknown attempts are not failures", () => {
  const html = renderToStaticMarkup(createElement(RoleplaySummary, { row: total }));
  for (const value of ["4.2 秒", "12.3 秒", "2 / 4", "1 / 1", "0 / 2", "暂无可计算样本", "过期未确认 1"])
    assert.ok(html.includes(value), value);
  assert.equal(html.includes("2 / 5"), false);
});

test("server fetches the sibling endpoint only, verifies platform, and fails closed", async t => {
  const env = process.env;
  const original = { OPS_DEMO: env.OPS_DEMO, PLAYER_METRICS_TOKEN: env.PLAYER_METRICS_TOKEN, PLAYER_METRICS_URL: env.PLAYER_METRICS_URL };
  t.after(() => {
    for (const [name, value] of Object.entries(original)) {
      if (value === undefined) delete env[name];
      else env[name] = value;
    }
  });
  const get = (platform: string) => GET(new Request("https://ops.example.test/api/roleplay-metrics?platform=" + platform));
  let payload: unknown = report;
  const mock = t.mock.method(globalThis, "fetch", async (url: URL, options: RequestInit) => {
    assert.equal(url.href, "https://reader.example.test/api/internal/ops/roleplay-metrics?platform=ios");
    assert.equal(new Headers(options.headers).get("authorization"), "Bearer test-token");
    assert.equal(options.redirect, "error");
    assert.equal(options.cache, "no-store");
    return Response.json(payload);
  });
  env.PLAYER_METRICS_URL = "https://reader.example.test/api/internal/ops/pack-metrics";
  env.PLAYER_METRICS_TOKEN = "test-token";
  env.OPS_DEMO = "1";
  const unconfigured = await get("ios");
  assert.equal(unconfigured.status, 503);
  assert.equal((await unconfigured.json()).code, "not_configured");
  delete env.OPS_DEMO;
  assert.equal((await get("desktop")).status, 400);
  assert.equal(mock.mock.callCount(), 0);
  const ok = await get("ios");
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("cache-control") ?? "", /no-store/);
  assert.deepEqual(await ok.json(), report);
  for (payload of [{ ...report, platform: "web" }, { ...report, reader: "private" }]) {
    const bad = await get("ios");
    assert.equal(bad.status, 503);
    assert.doesNotMatch(await bad.text(), /private|test-token/);
  }
});
