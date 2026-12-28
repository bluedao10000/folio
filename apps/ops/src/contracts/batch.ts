import type { Task } from "./discovery";
import type { Episode, EpisodeRef, Pack } from "./ops-types";
import { z } from "zod";

export const episodeKey = (item: EpisodeRef) => item.workSlug + "/" + item.chapterSlug;
export const proposal = z
  .array(
    z.object({
      name: z.string().trim().min(1).max(24),
      reason: z.string().trim().min(1).max(120),
      recommend: z.boolean(),
      members: z.array(z.number().int().nonnegative()).min(1).max(40),
    }),
  )
  .min(1)
  .max(40);
export type TopicGroup = Omit<z.infer<typeof proposal>[number], "members"> & { keys: string[] };

export function alignGroups(keys: string[], groups: z.infer<typeof proposal>): TopicGroup[] {
  const remaining = new Set(keys);
  const result: TopicGroup[] = [];
  for (const { members, ...group } of groups) {
    const ids = members.map((i) => keys[i]).filter((id) => id && remaining.delete(id));
    if (ids.length) result.push({ ...group, keys: ids });
  }
  if (remaining.size)
    result.push({ name: "其他选题", reason: "模型未归组，请按需选择。", recommend: false, keys: [...remaining] });
  return result;
}

export const variants = [
  { layout: "notes", angle: "追番笔记", prompt: "像刚追完番发给朋友，挑一个细节写自己的心情，问同好哪一刻也有这种感觉。不要剧透或虚构台词。" },
  { layout: "magazine", angle: "线索解读", prompt: "圈出一处容易漏看的动作或道具，比较两人关注点或观众预期与画面的反差。问大家先留意到哪里，保留谜底。不虚构台词。" },
  { layout: "subtitle", angle: "角色视角", prompt: "抓住角色的言行反差，写一句贴着画面的轻吐槽。留一个换你会怎么接的话题，别复述结局或虚构台词。" },
] as const;

export const pictures = (p: Pack) =>
  ["slide_1_meme", "slide_2_chat"].map((slot) => p.assets.find((a) => a.slot === slot)?.mediaUrl);
export function problem(p: Pack, broken: boolean) {
  if (broken || pictures(p).some((url) => !url)) return "缺图";
  const copy = p.assets.find((a) => a.slot === "social_copy");
  if (
    !copy?.copyTitle?.trim() ||
    !copy.copyBody?.trim() ||
    !p.hookPrompt.trim() ||
    p.assets.length !== 3 ||
    p.assets.some((a) => a.packId !== p.id || a.channel !== p.link.channel) ||
    new Set(pictures(p)).size !== 2 ||
    /\b(?:TODO|undefined|NaN)\b|\[object Object\]|待填写|占位符|\{\{.+?\}\}/i.test(
      [p.title, copy.copyTitle, copy.copyBody, p.hookPrompt].join(" "),
    )
  )
    return "明显错误";
}

export function toggleGroup(current: string[], keys: string[], checked: boolean) {
  const set = new Set(current);
  for (const id of keys) checked ? set.add(id) : set.delete(id);
  return [...set];
}

export function eligibleTask(t: Task) {
  return (
    t.kind === "episode" &&
    !!(t.work && t.chapter && t.episode) &&
    !t.nonRegular &&
    ["claimed", "pending", "review", "published"].includes(t.status) &&
    (t.hasCatalogueCopy || t.status === "published" || !!t.airedAt) &&
    (!t.airedAt || Date.parse(t.airedAt) <= Date.now())
  );
}
export function matchEpisode(t: Task, e: Episode) {
  return (
    t.work === e.workSlug &&
    t.chapter === e.chapterSlug &&
    t.episode === e.episode &&
    (!e.airedAt || Date.parse(e.airedAt) <= Date.now())
  );
}
