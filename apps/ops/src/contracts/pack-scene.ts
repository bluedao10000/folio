import type { Episode, Pack } from "./ops-types";

// Existing packs persist their invitation in the link. Never derive a scene from
// the current order of scenes or from a later tool call when editing that pack.
export function packScene(pack: Pick<Pack, "workSlug" | "chapterSlug" | "characterSlug" | "link"> & Partial<Pick<Pack, "hookPrompt">>): Partial<Pick<Episode, "sceneId" | "revision">> {
  const { pathname, searchParams: params } = new URL(pack.link.targetUrl);
  const sceneId = params.get("roleScene");
  const revision = params.get("latestRevision");
  if (["chapter", "roleCharacter", "roleScene", "latestRevision", "prompt"].some(key => params.getAll(key).length > 1) ||
      ((pathname.startsWith("/work/") || sceneId !== null) && pathname !== `/work/${pack.workSlug}`) ||
      (params.has("chapter") && params.get("chapter") !== pack.chapterSlug) ||
      (params.has("prompt") && pack.hookPrompt !== undefined && params.get("prompt")?.trim() !== pack.hookPrompt) ||
      (params.has("roleCharacter") && params.get("roleCharacter") !== pack.characterSlug) ||
      (sceneId !== null && !/^[a-z0-9][a-z0-9_-]{0,159}$/.test(sceneId)) ||
      (revision !== null && (!params.has("chapter") || !params.has("roleCharacter") ||
        !sceneId || !/^[1-9]\d*$/.test(revision) || !Number.isSafeInteger(Number(revision))))) {
    throw new Error("原稿的角色场景链接不完整或不一致，请重新选题");
  }
  return { ...(sceneId && { sceneId }), ...(revision && { revision: Number(revision) }) };
}
