import { modelSelection } from "../../contracts/model-selection";
import { z } from "zod";
import { copyProse, isSingleLineCopy, withoutMention } from "../copy";
import { providers, visualStyles } from "../../contracts/ops-types";

export const uuid = z.uuid().transform(value => value.toLowerCase());
export const slug = z.string().max(160).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
export const sceneSlug = z.string().max(160).regex(/^[a-z0-9][a-z0-9_-]*$/);
export const channel = z.enum(["xiaohongshu", "bilibili", "community", "tieba"]);
export const coverReferenceLimit = 4;

const episodeRef = z.strictObject({ workSlug: slug, chapterSlug: slug });
const episode = episodeRef.extend({
  workTitle: z.string().trim().min(1).max(200),
  episode: z.number().int().min(1),
  characterSlug: sceneSlug,
  characterName: z.string().trim().min(1).max(120),
  sceneId: sceneSlug,
  revision: z.number().int().positive().optional(),
  hook: z.string().trim().min(1).max(1200),
  question: z.string().trim().min(1).max(600),
  keepQuestion: z.literal(true).optional(),
  airedAt: z.iso.datetime({ offset: true }).optional(),
});

const text = (max: number) => z.string().trim().min(1).max(max).refine(value => !value.includes("\0"));
const copyText = (max: number) => z.string().refine(isSingleLineCopy).refine(withoutMention).trim().refine(value => {
  const length = Array.from(value).length;
  return length > 0 && length <= max;
});
export const copyTitle = copyText(20)
  .describe("单行最多 20 字。写明资料中的角色名和具体细节，用反差或疑问留住悬念，脱离正文也能看懂。不要虚构、揭晓结果或写 @ 账号。");
export const copyBody = copyText(200).refine(value => {
  const prose = copyProse(value);
  if (!prose) return false;
  const sentences = prose.split(/[。！？!?…～~]+|\.(?=\s|$)/u).filter(part => /[\p{L}\p{N}]/u.test(part));
  return sentences.length >= 1 && sentences.length <= 4;
}).describe("正文 1 至 4 句，最多 90 字，从当集一个细节写出观众情绪与开放式问题，不含深链或 @ 账号。优先选取相关的 topicHints.recent，末尾可另附最多 5 个用空格分隔的 #话题，每个最多 20 字。");

const packStatus = z.enum(["DRAFT", "RETURNED", "APPROVED", "PUBLISHED", "ARCHIVED"]);
const visualStyle = z.enum(visualStyles);
const packFilters = z.strictObject({
  packIds: z.array(uuid).min(1).max(500).optional(),
  workSlug: slug.optional(),
  status: packStatus.optional(),
  visualStyle: visualStyle.optional(),
  channel: channel.optional(),
  minRate: z.number().min(0).max(1).optional(),
  search: text(200).optional(),
});

export const chatRequest = z.strictObject({
  layout: z.enum(["notes", "subtitle", "magazine", "clean"]).optional(),
  referenceIds: z.array(uuid).max(4).refine(list => new Set(list).size === list.length).optional(),
  sessionId: uuid.optional(),
  provider: z.enum(providers),
  models: modelSelection.optional(),
  message: text(12000),
  mode: z.enum(["morning", "studio", "gallery", "insights"]),
  episode: episode.optional(),
  packId: uuid.optional(),
  channel: channel.optional(),
  selection: z.string().min(1).max(6000).refine(value => value.trim().length > 0).optional(),
  regenerate: z.boolean().optional(),
  visualStyle: visualStyle.optional(),
});

export const toolInputs = {
  folio_get_episode_hooks: episodeRef,
  generate_creative_meme: z.strictObject({
    prompt: text(10000).refine(withoutMention), aspectRatio: z.literal("3:4"), referenceImages: z.array(uuid).max(coverReferenceLimit).optional(),
  }),
  edit_creative_meme: z.strictObject({
    assetId: uuid, editInstruction: text(4000).refine(withoutMention), referenceImages: z.array(uuid).max(coverReferenceLimit - 1).optional(),
  }),
  render_slide2_chat: episodeRef.extend({
    characterSlug: sceneSlug, hookPrompt: text(600).refine(withoutMention), title: copyTitle, copyBody,
    followUp: copyText(40).optional().describe("给读者的下一问，最多 40 字。对同一角色，沿用首问和本场资料共有的人名、物件或动作，追问一个细节。不要换话题、替角色作答或假定回复。没有合适的就省略。"),
  }),
  manage_packs: z.strictObject({
    action: z.enum(["query", "preview", "insights"]),
    filters: packFilters,
    status: z.enum(["APPROVED", "PUBLISHED", "ARCHIVED"]).optional(),
    externalPostUrl: z.url({ protocol: /^https?$/ }).max(2000).optional(),
  }),
};

export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

export function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(record) : [];
}

export function shortText(value: unknown, limit: number) {
  return typeof value === "string" ? Array.from(value.trim()).slice(0, limit).join("") : "";
}
