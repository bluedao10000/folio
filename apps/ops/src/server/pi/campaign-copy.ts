import { isSingleLineCopy } from "../copy";
import type { Hooks } from "../../contracts/ops-types";

// An overlap is a topic cue, never proof that a claim or motive is true.
function details(text: string) {
  const parts = text.split(/这次|这回|刚刚|到底|突然|居然|竟然|怎么回事|发生|结果|然后|当时|刚才|轮到|中招|怎么|为什么|什么|是不是|如果|那就|觉得|知道|咱们|还是|可以|的话|[他她它你我了呢吗呀吧的在和是也都就还又]/u);
  return parts.flatMap(part => (part.match(/[\p{L}\p{N}]+/gu) ?? []).filter(word => word.length >= 2));
}

function sharesDetail(text: string, ...groups: string[][]) {
  return details(text).some(word => {
    const chars = Array.from(word);
    return chars.slice(1).some((char, i) => groups.every(group => group.some(source => source.includes(chars[i] + char))));
  });
}

export function hasTitleContext(hooks: Hooks, title: string) {
  return title.includes(hooks.characterName) || sharesDetail(title, [hooks.hook, ...hooks.highlights, ...hooks.conflicts]);
}

export function silentAnswer(answer: string) {
  return !answer.replace(/[\s….。—-]/gu, "");
}

// Pi drafts the optional follow-up before previewing the character. Prefer the
// actual exchange, then a related question from this scene. Never invent a line.
export function sceneFollowUp(hooks: Hooks, question: string, answer: string, proposed?: string) {
  if (!proposed || silentAnswer(answer)) return;
  const topic = (line: string) => line.replaceAll(hooks.characterName, " ");
  const dialogue = [topic(answer), topic(question)];
  const source = [hooks.hook, ...hooks.highlights, ...hooks.conflicts, hooks.question];
  const key = (line: string) => topic(line).replace(/[\p{P}\s]/gu, "");
  const candidates = [proposed, ...hooks.questions].filter(line => {
    if (!/[?？]$/u.test(line) || !isSingleLineCopy(line) || Array.from(line).length > 40 || /换个?话题|聊得不舒服|还想聊什么/u.test(line) ||
        key(line) === key(question) || key(line) === key(answer)) return false;
    const detail = topic(line);
    return sharesDetail(detail, source, dialogue);
  });
  return candidates.find(line => sharesDetail(topic(line), source, [dialogue[0]])) ?? candidates[0];
}
