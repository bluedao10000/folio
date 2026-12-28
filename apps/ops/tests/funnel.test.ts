import assert from "node:assert/strict";
import test from "node:test";
import { previewLink, safeLink, summarize } from "../components/site/ops-data";
import { publishedPacks, recommendation } from "../src/contracts/funnel";
import type { Pack } from "../src/contracts/ops-types";
import { chatRequest } from "../src/server/pi/validation";

const syncedAt = "2026-12-26T09:00:00.000Z";
function sample(title: string, clicks: number, first: number): Pack {
  const id = crypto.randomUUID();
  const hookPrompt = "坐在猫猫身边，你还有心思看星星吗？";
  const params = new URLSearchParams({
    explore: "1", chapter: "episode-12", prompt: hookPrompt, roleCharacter: "jinshi",
    roleScene: "garden", latestRevision: "3", utm_content: id, utm_campaign: "night", utm_source: "xiaohongshu",
  });
  return {
    id, title, workSlug: "pharmacy", chapterSlug: "episode-12", episode: 12, workTitle: "药屋",
    characterName: "壬氏", characterSlug: "jinshi", hookPrompt, assets: [], visualStyle: "scene",
    status: "PUBLISHED", publishedAt: syncedAt, version: 2, piSessionId: crypto.randomUUID(),
    createdAt: syncedAt, selectedModel: "demo", selectedProvider: "openai",
    link: {
      channel: "xiaohongshu", utmContent: id, utmCampaign: "night", syncedAt,
      targetUrl: `https://reader.example.org/work/pharmacy?${params}#episode-roleplay`,
      clicks, guestTurn1Users: first, guestTurn2Users: 0, registeredUsers: 0,
    },
  };
}

test("internal preview preserves the destination, excludes every campaign tag and leaves the publish link untouched", () => {
  const { link } = sample("原稿", 30, 12);
  assert.equal(new URL(previewLink(link.targetUrl)!).searchParams.get("ops_draft"), link.utmContent);
  const external = new URL(link.targetUrl);
  external.searchParams.append("utm_content", "second");
  external.searchParams.set("UTM_MEDIUM", "social");
  const preview = new URL(previewLink(external.href)!);
  assert.equal(preview.pathname, external.pathname);
  assert.equal(preview.hash, external.hash);
  assert.equal(preview.searchParams.get("ops_preview"), "1");
  assert.equal(preview.searchParams.has("ops_draft"), false);
  assert.ok([...preview.searchParams.keys()].every(k => !/^utm_/i.test(k)));
  for (const key of ["chapter", "prompt", "explore", "roleCharacter", "roleScene", "latestRevision"])
    assert.equal(preview.searchParams.get(key), external.searchParams.get(key));
  assert.equal(safeLink(link.targetUrl), link.targetUrl);
  assert.equal(new URL(link.targetUrl).searchParams.get("utm_content"), link.utmContent);
  assert.equal(previewLink("javascript:alert(1)"), null);
  external.username = "editor";
  assert.equal(previewLink(external.href), null);
  external.username = "";
  external.password = crypto.randomUUID();
  assert.equal(previewLink(external.href), null);
});

test("the summary, suggestion and studio action agree even when one visit converts and draft metrics are present", () => {
  const tiny = sample("一访一聊", 1, 1);
  const best = sample("可比较", 30, 12);
  const draft = sample("内部验收", 200, 200);
  draft.status = "DRAFT";
  const archived = sample("已归档", 100, 100);
  archived.status = "ARCHIVED";
  const pending = sample("未同步", 70, 70);
  delete pending.link.syncedAt;
  const records = [tiny, draft, best, archived, pending];
  const { totals, reported } = summarize(publishedPacks(records));
  assert.equal(reported, 2);
  assert.equal(totals.clicks, 31);
  assert.equal(totals.guestTurn1Users, 13);
  const { text, target } = recommendation(records);
  assert.match(text, /可比较/);
  assert.ok(target);
  assert.equal(target.pack.id, best.id);
  assert.equal(target.episode.characterSlug, "jinshi");
  assert.equal(target.episode.sceneId, "garden");
  assert.equal(target.episode.revision, 3);
  assert.equal(target.episode.question, best.hookPrompt);
  assert.equal(target.episode.keepQuestion, true);
  assert.ok(chatRequest.safeParse({
    mode: "studio", provider: "openai", message: "/pack 修改构图",
    episode: target.episode, channel: target.pack.link.channel,
  }).success);
  assert.equal(recommendation([tiny, draft, archived, pending]).target, undefined);
});

test("a suggestion requires adequate same-channel samples and a verifiable scene", () => {
  for (const inputs of [[], [sample("不足", 19, 19)], [sample("无人开聊", 60, 0)]]) {
    assert.equal(recommendation(inputs).target, undefined);
  }
  const qualified = sample("达标", 20, 8);
  assert.equal(recommendation([qualified]).target?.pack, qualified);
  const other = sample("异渠道", 100, 90);
  other.link.channel = "community";
  assert.equal(recommendation([qualified, other]).target, undefined);
  assert.match(recommendation([qualified, other]).text, /渠道/);
  const legacy = sample("缺少场景", 25, 9);
  legacy.link.targetUrl = "https://reader.example.org/work/pharmacy?chapter=episode-12";
  assert.equal(recommendation([legacy]).target, undefined);
  qualified.link.targetUrl = qualified.link.targetUrl.replace("roleCharacter=jinshi", "roleCharacter=maomao");
  assert.equal(recommendation([qualified]).target, undefined);
});

test("a cover comparison requires the original invitation and attribution, including on legacy links", () => {
  const pack = sample("同题对照", 32, 12);
  const link = new URL(pack.link.targetUrl);
  // Older links predate roleCharacter and latestRevision, but include a scene ID.
  link.searchParams.delete("roleCharacter");
  link.searchParams.delete("latestRevision");
  pack.link.targetUrl = link.href;
  assert.equal(recommendation([pack]).target?.episode.sceneId, "garden");
  for (const mutate of [
    (url: URL) => { url.pathname = "/work/another"; },
    (url: URL) => url.searchParams.delete("chapter"),
    (url: URL) => url.searchParams.delete("prompt"),
    (url: URL) => url.searchParams.set("prompt", "另一个问题"),
    (url: URL) => url.searchParams.append("prompt", pack.hookPrompt),
    (url: URL) => url.searchParams.set("utm_source", "bilibili"),
    (url: URL) => url.searchParams.set("utm_content", crypto.randomUUID()),
    (url: URL) => url.searchParams.append("utm_content", pack.id),
    (url: URL) => url.searchParams.set("ops_preview", "1"),
  ]) {
    const altered = new URL(link);
    mutate(altered);
    pack.link.targetUrl = altered.href;
    const suggestion = recommendation([pack]);
    assert.equal(suggestion.target, undefined);
    assert.doesNotMatch(suggestion.text, /保持场景和首问/);
  }
});
