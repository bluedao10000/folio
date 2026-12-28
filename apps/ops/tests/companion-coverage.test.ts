import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { coverage, publicCatalog } from "../src/server/companion/coverage";
import type { CompanionManifestV1 } from "../src/server/companion/schema";

test("coverage only links verified recent aired scenes and resolves work-specific credits", async t => {
  const original = process.env.PLAYER_ORIGIN;
  process.env.PLAYER_ORIGIN = "https://reader.example.org";
  t.after(() => {
    if (original === undefined) delete process.env.PLAYER_ORIGIN;
    else process.env.PLAYER_ORIGIN = original;
  });
  const workId = "ranma-half-s3-2026";
  const packs = Object.fromEntries(["ryoga", "ranma", "absent"].map(characterId =>
    [workId + "/" + characterId, { characterId, workId, displayName: characterId }]));
  const manifest = { packs } as CompanionManifestV1;
  const alias = "cast-" + createHash("sha256").update("良牙").digest("hex").slice(0, 12);
  let mismatch = false;
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    assert.equal(url.origin, process.env.PLAYER_ORIGIN);
    if (url.pathname === "/api/v1/knowledge/worlds/" + workId) return Response.json({
      work: { slug: workId }, chapters: [8, 9, 10, 11].map(episode => ({ episode, slug: "episode-" + episode })),
      characters: [{ slug: "ryoga", name: "响良牙" }, { slug: "ranma", name: "早乙女乱马" }],
    });
    assert.ok(url.searchParams.get("characters")?.split(",").includes(alias));
    assert.doesNotMatch(url.pathname, /episode-8/);
    if (url.pathname.includes("episode-9")) return new Response(null, { status: 404 });
    if (url.pathname.includes("episode-11")) return Response.json({ status: "scheduled", characters: ["ranma"] });
    return Response.json({ status: "aired", episode: mismatch ? 1 : 10, revision: 3, characters: [alias, "absent"] });
  });
  await assert.rejects(coverage(manifest, "other-work"), /请选择/);
  const result = await coverage(manifest, workId);
  assert.equal(result[0].href, process.env.PLAYER_ORIGIN + "/work/" + workId +
    "/chapter/episode-10?roleplay=1&latestRevision=3&roleCharacter=" + alias + "&ops_preview=1#episode-roleplay");
  assert.equal(result[0].creditedAs, "良牙");
  assert.deepEqual(result.slice(1).map(({characterId, inCast, issue}) => [characterId, inCast, issue]), [
    ["ranma", true, "unmatched"], ["absent", false, "missingCharacter"],
  ]);
  mismatch = true;
  await assert.rejects(coverage(manifest, workId), /版本/);
});

test("reviewed aliases preserve scene IDs, reject conflicts and expose missing pack coverage", async t => {
  const original = process.env.PLAYER_ORIGIN;
  process.env.PLAYER_ORIGIN = "https://reader.example.org";
  t.after(() => {
    if (original === undefined) delete process.env.PLAYER_ORIGIN;
    else process.env.PLAYER_ORIGIN = original;
  });
  const workId = "seitokai-ana-tv-2026";
  const person = {slug: "hisako", name: "古都吹寿子"};
  let cast = [person, {slug: "komaro", name: "陆奥小麻吕"}, {slug: "arisu", name: "照井有栖"}];
  const pack = {characterId: person.slug, workId, displayName: person.name};
  const manifest = {packs: { [workId + "/" + person.slug]: pack }} as CompanionManifestV1;
  const alias = "cast-49f5c143ee85";
  let status = "aired";
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    if (url.pathname.includes("/worlds/")) return Response.json({
      work: {slug: workId}, characters: cast, chapters: [{slug: "episode-11", episode: 11}],
    });
    const candidates = url.searchParams.get("characters")?.split(",") ?? [];
    const characters = [alias, "cast-3eb0412ebe9a", "cast-51e7c2ca509a"].filter(id => candidates.includes(id));
    return Response.json({status, episode: 11, revision: 1, characters});
  });
  const result = await coverage(manifest, workId);
  assert.deepEqual(result.map(row => [row.characterId, row.creditedAs, row.missingPack]), [
    ["hisako", "寿子", false], ["komaro", "小麻吕", true], ["arisu", "有栖", true],
  ]);
  assert.equal(new URL(result[0].href!).searchParams.get("roleCharacter"), alias);
  for (const row of result) {
    const params = new URL(row.href!).searchParams;
    assert.equal(params.get("ops_preview"), "1");
    assert.equal([...params.keys()].some(key => key.startsWith("utm_")), false);
  }
  status = "scheduled";
  assert.equal((await coverage(manifest, workId))[0].issue, "noRelease");
  status = "aired";
  for (const conflict of [{slug: "other", name: "寿子"}, {slug: alias, name: "其他"}, {slug: "other", name: person.name}]) {
    cast = [person, conflict];
    assert.equal((await coverage(manifest, workId))[0].href, undefined);
  }
  cast = [person, person];
  assert.equal((await coverage(manifest, workId))[0].issue, "ambiguous");
  cast = [...Array.from({length: 56}, (_, n) => ({slug: "other_" + n, name: "角色" + n})), person];
  assert.equal((await coverage(manifest, workId))[0].creditedAs, "寿子");
});

test("read-only public coverage does not require local release pointers", async t => {
  const original = process.env.COMPANION_COVERAGE_MANIFEST_URL;
  t.after(() => {
    if (original === undefined) delete process.env.COMPANION_COVERAGE_MANIFEST_URL;
    else process.env.COMPANION_COVERAGE_MANIFEST_URL = original;
  });
  const endpoint = "https://media.example.org/published/v1/companions/manifest.json";
  const pack = { workId: "example", characterId: "one", displayName: "小雪", packUrl: "private" };
  t.mock.method(globalThis, "fetch", async (url: URL, options: RequestInit) => {
    assert.equal(url.href, endpoint);
    assert.equal(options.redirect, "error");
    return Response.json({ schemaVersion: 1, enabled: true, packs: { "example/one": pack } });
  });
  delete process.env.COMPANION_COVERAGE_MANIFEST_URL;
  assert.equal(await publicCatalog(), undefined);
  process.env.COMPANION_COVERAGE_MANIFEST_URL = endpoint;
  assert.deepEqual((await publicCatalog())?.packs["example/one"], { workId: "example", characterId: "one", displayName: "小雪" });
  pack.characterId = "wrong";
  await assert.rejects(publicCatalog(), /格式异常/);
  process.env.COMPANION_COVERAGE_MANIFEST_URL = endpoint.replace("https:", "http:");
  await assert.rejects(publicCatalog(), /配置有误/);
});
