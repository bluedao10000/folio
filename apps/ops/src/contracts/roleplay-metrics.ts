import { z } from "zod";

export const metricPlatform = z.enum(["web", "ios"]);
const count = z.number().int().nonnegative();
const row = z.strictObject({
  work: z.string().max(160), character: z.string().max(240),
  attempts: count, failed: count, expired: count, retried: count, recovered: count,
  p50Ms: count.nullable(), p95Ms: count.nullable(),
  readers: count, dayBase: count, dayReturns: count, roleBase: count, roleReturns: count,
  episodeBase: count, episodeReturns: count,
}).refine(r => r.failed + r.expired <= r.attempts && r.recovered <= r.retried && r.retried <= r.failed
  && r.readers >= r.dayBase && r.dayBase >= r.roleBase && r.roleBase >= r.episodeBase
  && r.dayReturns <= r.dayBase && r.roleReturns <= r.roleBase && r.episodeReturns <= r.episodeBase
  && (r.attempts === r.failed + r.expired ? r.p50Ms === null && r.p95Ms === null
    : r.p50Ms !== null && r.p95Ms !== null && r.p50Ms <= r.p95Ms));

export const roleplayReport = z.strictObject({
  asOf: z.iso.datetime({ offset: true }), platform: metricPlatform, rows: z.array(row).min(1),
}).refine(({ rows }) => rows.every((r, i) => i === 0 ? !r.work && !r.character : !!r.work && !!r.character));

export type RoleplayReport = z.infer<typeof roleplayReport>;
