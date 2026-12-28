import { createHash } from "node:crypto";
import { configuredUrl } from "../pi/config";
import { OpsError } from "../db/validation";
import { z } from "zod";
import { readJson } from "../db/http";
import { companionSlugSchema, companionAssetKeySchema } from "./schema";
import credits from "./cast-credits.json";
import type { CoverageRow } from "../../contracts/companion-coverage";

const catalogSchema = z.object({
  schemaVersion: z.literal(1),
  enabled: z.boolean(),
  packs: z.record(companionAssetKeySchema, z.object({
    workId: companionSlugSchema, characterId: companionSlugSchema, displayName: z.string().trim().min(1).max(120),
  })),
});
type Catalog = z.infer<typeof catalogSchema>;

// The public H5 manifest may have been published outside this Ops database.
// Read only the identities required for coverage. Never import release pointers.
export async function publicCatalog() {
  const value = process.env.COMPANION_COVERAGE_MANIFEST_URL;
  if (!value) return;
  const url = configuredUrl(value, "COMPANION_COVERAGE_MANIFEST_URL");
  if (url.protocol !== "https:" || url.search || url.hash || url.pathname !== "/published/v1/companions/manifest.json")
    throw new OpsError(503, "角色清单地址配置有误");
  const response = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new OpsError(502, "线上角色清单暂不可用");
  const parsed = catalogSchema.safeParse(await readJson(response, 1024 * 1024));
  if (!parsed.success || Object.entries(parsed.data.packs).some(([key, p]) => key !== p.workId + "/" + p.characterId))
    throw new OpsError(502, "线上角色清单格式异常");
  return parsed.data;
}

const slug = /^[a-z0-9][a-z0-9_-]{0,159}$/;
const alias = (name: string) => "cast-" + createHash("sha256").update(name).digest("hex").slice(0, 12);

// Keep the exact published ID for the link. An alias cannot displace another
// catalog member's real ID or name, even if that member has no artwork.
function roleIds(work: string, cast: {slug: string; name: string}[]) {
  const slugs = new Map<string, number>();
  const names = new Map<string, number>();
  for (const person of cast) {
    slugs.set(person.slug, (slugs.get(person.slug) ?? 0) + 1);
    names.set(person.name, (names.get(person.name) ?? 0) + 1);
  }
  const owners = new Map<string, string | null>();
  const people = cast.filter(person => slug.test(person.slug) && slugs.get(person.slug) === 1);
  const roles = people.map(({slug: id, name}) => {
    const labels: string[] = [];
    if (name && names.get(name) === 1) {
      labels.push(name);
      for (const rule of credits) {
        if (rule.work === work && rule.slug === id && rule.name === name && !names.has(rule.credit))
          labels.push(rule.credit);
      }
    }
    const candidates = labels.map(alias);
    for (const candidate of candidates) {
      owners.set(candidate, slugs.has(candidate) || owners.has(candidate) ? null : id);
    }
    return { id, name, candidates };
  });
  return new Map(roles.map(({id, name, candidates}) => [id, {
    name, ids: [id, ...candidates.filter(candidate => owners.get(candidate) === id)],
  }]));
}

export async function coverage(manifest: Pick<Catalog, "packs">, work: string): Promise<CoverageRow[]> {
  const packs = Object.values(manifest.packs).filter(pack => pack.workId === work);
  if (!slug.test(work) || !packs.length) throw new OpsError(400, "请选择已发布角色包的作品");
  const origin = configuredUrl(process.env.PLAYER_ORIGIN, "PLAYER_ORIGIN");
  const signal = AbortSignal.timeout(8000);
  const read = async (path: string) => {
    const response = await fetch(new URL(path, origin), { cache: "no-store", redirect: "error", signal });
    if (response.status === 404) return null;
    if (!response.ok) throw new OpsError(502, "读者站暂时无法核对");
    return response.json();
  };
  const world = await read("/api/v1/knowledge/worlds/" + work);
  if (world?.work?.slug !== work || !Array.isArray(world.chapters) || !Array.isArray(world.characters))
    throw new OpsError(502, "作品目录暂不可用");
  const parsed = z.array(z.object({slug: z.string().regex(slug), name: z.string().min(1)})).safeParse(world.characters);
  if (!parsed.success) throw new OpsError(502, "作品角色目录暂不可用");
  const cast = parsed.data;
  const catalog = roleIds(work, cast);
  const packed = new Set(packs.map(pack => pack.characterId));
  const roles = [
    ...packs.map(({characterId, displayName}) => ({characterId, displayName, missingPack: false})),
    ...[...catalog].filter(([id]) => !packed.has(id)).map(([characterId, person]) =>
      ({characterId, displayName: person.name, missingPack: true})),
  ];
  const characters = [...catalog.values()].flatMap(role => role.ids);
  const chapters: {slug: string; episode?: number}[] = world.chapters.slice(-3).reverse();
  const episodes = await Promise.all(chapters.filter(ch => characters.length && slug.test(ch.slug)).map(async ch => {
    const available = new Set<string>();
    let episode = ch.episode, revision: number | undefined;
    for (let i = 0; i < characters.length; i += 100) {
      const batch = characters.slice(i, i + 100);
      const query = new URLSearchParams({ characters: batch.join(",") });
      const status = await read("/reader-auth/roleplay/" + work + "/" + ch.slug + "/status?" + query);
      if (!status || status.status !== "aired") return;
      if (!Number.isSafeInteger(status.revision) || status.revision < 1 || !Number.isSafeInteger(status.episode) || status.episode < 1 ||
          (episode && episode !== status.episode) || (revision && revision !== status.revision) || !Array.isArray(status.characters))
        throw new OpsError(502, "角色场景版本暂时无法核对");
      episode = status.episode;
      revision = status.revision;
      for (const id of batch) if (status.characters.includes(id)) available.add(id);
    }
    if (episode && revision) return { chapter: ch.slug, episode, revision, available };
  }));
  return roles.map(({ characterId, displayName, missingPack }) => {
    const member = catalog.get(characterId);
    const row = { characterId, displayName, missingPack, inCast: Boolean(member) };
    if (!member) return { ...row, issue: cast.some(p => p.slug === characterId) ? "ambiguous" : "missingCharacter" };
    for (const ep of episodes) {
      const character = ep && member.ids.find(id => ep.available.has(id));
      if (!character || !ep) continue;
      const link = new URL("/work/" + work + "/chapter/" + ep.chapter, origin);
      link.search = new URLSearchParams({
        roleplay: "1", latestRevision: String(ep.revision), roleCharacter: character, ops_preview: "1",
      }).toString();
      link.hash = "episode-roleplay";
      const creditedAs = credits.find(rule => rule.work === work && rule.slug === characterId &&
        rule.name === member.name && character === alias(rule.credit))?.credit;
      return { ...row, creditedAs, episode: ep.episode, href: link.href };
    }
    return { ...row, issue: episodes.some(Boolean) ? "unmatched" : "noRelease" };
  });
}
