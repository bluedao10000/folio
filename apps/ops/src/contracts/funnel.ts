import { styleLabels, type Episode, type Pack } from "./ops-types";
import { packScene } from "./pack-scene";

export const minimumVisits = 20;

export function publishedPacks(packs: Pack[]) {
  return packs.filter(pack => pack.status === "PUBLISHED");
}

export interface Recommendation {
  text: string;
  target?: { pack: Pack; episode: Episode };
}

// Recompute text and action together from the same snapshot, including after a refresh.
export function recommendation(packs: Pack[]): Recommendation {
  const reports = publishedPacks(packs).filter(({ link }) => link.syncedAt && link.clicks > 0);
  if (!reports.length) return { text: "当前筛选中暂无已同步有效访问的已发布图文包。" };
  const eligible = reports.filter(({ link }) => link.clicks >= minimumVisits);
  if (!eligible.length) return { text: `每个图文包至少需要 ${minimumVisits} 次有效访问，再比较开聊率。` };
  if (new Set(eligible.map(pack => pack.link.channel)).size > 1) {
    return { text: "样本来自多个渠道，请先按渠道筛选，例如输入 /funnel 小红书。" };
  }
  const [best] = eligible.toSorted((a, b) =>
    b.link.guestTurn1Users / b.link.clicks - a.link.guestTurn1Users / a.link.clicks ||
    b.link.clicks - a.link.clicks || a.id.localeCompare(b.id));
  if (!best.link.guestTurn1Users) return { text: "达到访问门槛的图文包还没有完成首轮对话，建议先核对试聊入口。" };

  const summary = `「${best.title}」采用${styleLabels[best.visualStyle]}，${best.link.clicks} 次有效访问中有 ${best.link.guestTurn1Users} 次完成首轮。`;
  // Old links can be edited by hand. An automated comparison also needs
  // evidence that the measured visit opened this pack's original invitation.
  let scene: ReturnType<typeof packScene> | undefined;
  try {
    const params = new URL(best.link.targetUrl).searchParams;
    if (params.has("chapter") && params.has("prompt") && !params.has("ops_preview") && !params.has("session") &&
        params.getAll("utm_content").length === 1 && params.get("utm_content") === best.id &&
        params.getAll("utm_source").length === 1 && params.get("utm_source") === best.link.channel) {
      scene = packScene(best);
    }
  } catch { /* Invalid historical link. */ }
  if (!scene?.sceneId || !best.characterSlug) {
    return { text: summary + " 原链接无法核对渠道、场景或首问，请在创作室手动选定。" };
  }
  const text = summary + "下一期可保持场景和首问不变，测试另一种封面构图。";
  const { workSlug, chapterSlug, workTitle, episode, characterSlug, characterName, hookPrompt } = best;
  return { text, target: { pack: best, episode: {
    workSlug, chapterSlug, workTitle, episode, characterSlug, characterName,
    sceneId: scene.sceneId, revision: scene.revision, hook: hookPrompt, question: hookPrompt, keepQuestion: true,
  } } };
}
