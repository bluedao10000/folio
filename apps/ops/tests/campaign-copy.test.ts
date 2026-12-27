import assert from "node:assert/strict";
import test from "node:test";
import { hasTitleContext, sceneFollowUp } from "../src/server/pi/campaign-copy";
import { demoEpisodes } from "../src/server/pi/fixtures";
import { imageWaitLabel } from "../components/primitives/ChatThread";
import { readChat } from "../components/site/useOps";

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
