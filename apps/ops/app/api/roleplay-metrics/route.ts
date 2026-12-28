import { metricPlatform, roleplayReport } from "../../../src/contracts/roleplay-metrics";
import { readJson } from "../../../src/server/db/http";
import { httpUrl } from "../../../src/server/db/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// This editor-only report is independent of the cumulative pack sync.
export async function GET(request: Request) {
  const platform = metricPlatform.safeParse(new URL(request.url).searchParams.get("platform") ?? "web");
  if (!platform.success) return Response.json({ error: "未知平台" }, { status: 400 });
  const source = httpUrl.safeParse(process.env.PLAYER_METRICS_URL);
  const token = process.env.PLAYER_METRICS_TOKEN;
  if (process.env.OPS_DEMO === "1" || !source.success || !token)
    return Response.json({ code: "not_configured", error: "未接入读者站指标" }, { status: 503 });
  try {
    const url = new URL("roleplay-metrics", source.data);
    url.searchParams.set("platform", platform.data);
    const response = await fetch(url, {
      headers: { accept: "application/json", authorization: "Bearer " + token },
      cache: "no-store", redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(7000)]),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error();
    }
    const report = roleplayReport.parse(await readJson(response, 2 * 1024 * 1024));
    if (report.platform !== platform.data) throw new Error();
    return Response.json(report, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "暂时无法读取复聊数据" }, { status: 503 });
  }
}
