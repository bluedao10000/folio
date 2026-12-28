import assert from "node:assert/strict";
import test from "node:test";
import { campaignTopics, hasTitleContext, sceneFollowUp } from "../src/server/pi/campaign-copy";
import type { Pack } from "../src/contracts/ops-types";
import { demoEpisodes } from "../src/server/pi/fixtures";
import { imageWaitLabel } from "../components/primitives/ChatThread";
import { readChat } from "../components/site/useOps";
import { profileMatches } from "../components/site/MentionCopy";
import { copyBody, copyTitle } from "../src/server/pi/validation";

test("mentions require the editor's matching platform and are excluded from generated copy", () => {
  assert(profileMatches("bilibili", "https://space.bilibili.com/123456/"));
  const profile = "https://www.xiaohongshu.com/user/profile/testname?source=test";
  assert(profileMatches("xiaohongshu", profile));
  assert(!profileMatches("bilibili", profile));
  assert(!profileMatches("community", profile));
  for (const bad of ["https://space.bilibili.com.evil.invalid/1234", "https://test@space.bilibili.com/1234",
    "https://space.bilibili.com/1234/post", "http://space.bilibili.com/1234", "https:space.bilibili.com/1234", "https://space.bilibili.com/1234/../5678", "not a url"]) {
    assert(!profileMatches("bilibili", bad));
  }
  for (const name of ["@假官方", "＠未确认账号"]) {
    assert(!copyTitle.safeParse("看这里" + name).success);
    assert(!copyBody.safeParse("那根发簪呢？" + name + " #猫猫").success);
  }
});

test("campaign topics prefer recent, relevant same-channel referrals and never leak later plot or account names", () => {
  const hooks = demoEpisodes[0];
  const now = Date.parse("2026-12-28T12:00:00Z");
  function report(tags: string, clicks: number, options: Partial<Pack> = {}) {
    return {
      workSlug: hooks.workSlug, episode: hooks.episode, status: "PUBLISHED",
      publishedAt: "2026-12-20T14:00:00Z",
      link: { channel: "xiaohongshu", clicks, syncedAt: "2026-12-28T10:00:00Z" },
      assets: [{ slot: "social_copy", copyBody: "我也想接话！ " + tags }],
      ...options,
    } as Pack;
  }
  const eligible = report("#动漫 #猫猫 #猫猫 #本集结局 #无关热搜", 50);
  const reports = [
    eligible, report("#追番 #猫猫", 100), report("#番剧", 19),
    report("#番剧推荐", 400, { status: "APPROVED" }),
    report("#动漫推荐", 500, { workSlug: "cowboy-bebop-tv" }),
    report("#动漫推荐", 500, { episode: hooks.episode + 1 }),
    report("#动漫推荐", 500, { publishedAt: "2026-11-27T00:00:00Z" }),
    report("#动漫推荐", 500, { publishedAt: "2026-12-29T00:00:00Z" }),
    report("#二次元", 800, { link: { ...eligible.link, channel: "bilibili", clicks: 800 } }),
    report("#番剧", 700, { link: { ...eligible.link, syncedAt: undefined, clicks: 700 } }),
    report("#无关热搜 @冒牌官方", 400),
  ];
  assert.deepEqual(campaignTopics(hooks, "xiaohongshu", reports, now), {
    recent: ["#追番", "#猫猫", "#动漫"],
    fallback: ["#药屋少女的呢喃"],
  });
  assert.deepEqual(campaignTopics(hooks, "tieba", reports, now), {
    recent: [], fallback: ["#药屋少女的呢喃", "#猫猫", "#追番"],
  });
  assert.deepEqual(campaignTopics(hooks, "bilibili", reports, now).recent, ["#二次元"]);
});

test("titles need a named subject or a concrete episode detail", () => {
  const hooks = demoEpisodes[0];
  assert.equal(hasTitleContext(hooks, "这次轮到他中招了"), false);
  assert.equal(hasTitleContext(hooks, "换下鱼脍，又夸发簪？"), true);
  assert.equal(hasTitleContext(hooks, "他突然怎么了？"), false);
  assert.equal(hasTitleContext(hooks, "猫猫盯上了谁？"), true);
  assert.equal(hasTitleContext(hooks, "谁偷走了宝剑？"), false);
});

test("static follow-ups track the actual exchange and stay optional", () => {
  // Synthetic exchange, not an assertion about a published episode.
  const question = "猫猫，壬氏问的是哪支舞？";
  const next = "你说的那支舞，和壬氏有关吗？";
  const hooks = { ...demoEpisodes[0], hook: "宴会上有人邀舞，壬氏也在场。", question,
    questions: [question, next] };
  const single = { ...hooks, questions: [] };
  assert.equal(sceneFollowUp(single, question, "哪支舞？", "壬氏问的是哪支舞？"), undefined);
  assert.equal(sceneFollowUp(single, question, "哪支舞？", "壬氏一定知道"), undefined);
  assert.equal(sceneFollowUp(hooks, question, "...", next), undefined);
  assert.equal(sceneFollowUp(hooks, question, "……", next), undefined);
  const generic = "聊得不舒服的话，咱们换个话题？";
  assert.equal(sceneFollowUp(hooks, question, "哪支舞？", generic), next);
  assert.equal(sceneFollowUp(hooks, question, "哪支舞？", "猫猫，你的发簪呢？"), next);
  assert.equal(sceneFollowUp({ ...hooks, questions: ["壬氏的舞？https://example.org"] }, question, "哪支舞？", generic), undefined);
  assert.equal(sceneFollowUp({ ...hooks, questions: ["壬氏的舞？@测试账号？"] }, question, "哪支舞？", generic), undefined);
  assert.equal(sceneFollowUp(hooks, question, "哪支舞？", undefined), undefined);
  assert.equal(sceneFollowUp({ ...hooks, questions: [question] }, question, "哪支舞？", generic), undefined);
  assert.equal(sceneFollowUp(hooks, question, "哪支舞？", "壬氏是不是说过？"), next);
});

test("heartbeats signal connectivity, not completion or failure", async () => {
  let lastPing = 0;
  const events: string[] = [];
  const stream = (body: string) => new Response(body, { headers: { "content-type": "text/event-stream" } });
  await readChat(stream(': ping\n\ndata: {"type":"done"}\n\n'), event => events.push(event.type), () => { lastPing = 180000; });
  assert.deepEqual(events, ["done"]);
  assert.match(imageWaitLabel(0, lastPing, 190000), /3 分 10 秒.*仍在等待/);
  assert.match(imageWaitLabel(0, lastPing, 240000), /结果未确认/);
  await assert.rejects(readChat(stream(": ping\n\n"), () => assert.fail()), /避免重复生成/);
});
