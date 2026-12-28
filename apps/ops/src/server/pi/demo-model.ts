import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
  createAssistantMessageEventStream, type AssistantMessage, type JsonObject, type TextContent, type ToolCall,
} from "@earendil-works/pi-ai";
import type { ModelRuntime } from "@earendil-works/pi-coding-agent";
import type { EpisodeRef, Hooks, ToolInputs, ToolName } from "../../contracts/ops-types";
import { demoLedger, externalPostUrl, requestsPublication, type Action } from "./actions";
import type { CampaignTurn } from "./campaign";
import { campaignTopics } from "./campaign-copy";
import { demoEpisodes } from "./fixtures";
import { uuid } from "./validation";

type Stream = ModelRuntime["streamSimple"];

function toolCall<K extends ToolName>(name: K, args: ToolInputs[K]): ToolCall {
  return { type: "toolCall", id: `folio_${randomUUID().replaceAll("-", "")}`, name, arguments: args as JsonObject };
}

function demoEpisode(episode: EpisodeRef | undefined, instruction: string, source?: EpisodeRef): Hooks | undefined {
  return demoEpisodes.find(item => episode
    ? item.workSlug === episode.workSlug && item.chapterSlug === episode.chapterSlug
    : instruction.includes(item.workSlug) || instruction.includes(item.characterName) || instruction.includes(item.workTitle))
    ?? (!episode && /夜宴|药屋/u.test(instruction) ? demoEpisodes[0] : undefined)
    ?? (!episode && source ? demoEpisode(source, instruction) : undefined)
    ?? (episode ? undefined : demoEpisodes[0]);
}

// The offline model simulates intent selection. The real model receives a fixed studio tool set.
function demoAction({ action, instruction, request, source }: CampaignTurn["options"]): Action {
  if (action !== "chat") return action;
  if (requestsPublication(instruction)) return "publish";
  if (request.mode === "studio") {
    const command = instruction.replace(/^(?:请|能不能|可以)?(?:帮我)?\s*/u, "");
    if (source && /^(?:改图|修图|调色|改.{0,8}(?:封面|海报|图\s*[一1])|图\s*[一1].{0,10}(?:改|换|调|加|删)|(?:把|将).{0,12}(?:画面|海报|封面|标题).{0,10}(?:调|改|加大))/u.test(command)) return "edit";
    if (/^(?:请)?(?:做|画|生成|制作|出).{0,28}(?:海报|封面|双图|投递包|宣传包|图文包)/u.test(command)) return "pack";
  }
  if (/复盘|漏斗|转化率/u.test(instruction)) return "insights";
  if (/台账|资产列表|图库|画廊|图文包列表|批量|(?:归档|定稿)(?:此包|这套|这些)|(?:改为|标为|设为).{0,6}(?:归档|定稿)/u.test(instruction)) return "records";
  return "chat";
}

async function reply(turn: CampaignTurn, step: number): Promise<string | ToolCall> {
  const { instruction, request, source, knownWorks } = turn.options;
  const ledger = () => demoLedger(instruction, knownWorks, source);
  async function references(workSlug: string, original?: string) {
    if (!/参考/u.test(instruction)) return;
    const explicit = instruction.split(/[\s,，、]+/u).filter(part => uuid.safeParse(part).success);
    if (explicit.length) return explicit;
    const choices = await turn.referenceChoices(workSlug);
    return choices.filter(choice => choice.assetId !== original).slice(0, 2).map(choice => choice.assetId);
  }
  switch (demoAction(turn.options)) {
    case "pack": {
      const episode = demoEpisode(request.regenerate ? source : request.episode, instruction, source);
      if (!episode) return "这是演示环境，可选剧集见清晨简报。";
      const { workSlug, chapterSlug, characterSlug, question } = episode;
      const cowboy = workSlug === "cowboy-bebop-tv";
      const prior = source?.assets.find(asset => asset.slot === "slide_1_meme")?.promptUsed;
      const variation = !request.regenerate ? "" : prior?.includes("青蓝逆光") ? "金紫撞色，" : "青蓝逆光，";
      const angle=request.layout==="magazine" ? 1 : request.layout==="subtitle" ? 2 : 0;
      const title = angle === 1 ? (cowboy ? "卡特琳娜进门先找出口？" : "猫猫想摘，陆孙偏夸发簪？") :
        angle === 2 ? (cowboy ? "卡特琳娜找退路，他找买家" : "陆孙偏夸猫猫想摘的发簪") :
        cowboy ? "卡特琳娜这一眼，谁还顾得上买家" : "陆孙越是殷勤，我越替猫猫捏把汗";
      const body = angle === 1 ? (cowboy ? "本来只顾着看他找买家，倒回去才注意到她在看门。你第一眼看的是哪儿？" : "她想卸发饰，他偏夸发簪。陆孙也太会挑了，换你怎么接这句夸奖？") :
        angle === 2 ? (cowboy ? "他忙着找买家，她先看出口。我怎么跟着紧张起来了？换你会先提醒谁？" : "全桌那么多东西，陆孙偏偏夸了猫猫想摘的发簪。谁来替她回一句？") : cowboy
        ? "买家还没找着，我已经跟着卡特琳娜看了三遍门口。那一眼让你想到了什么？"
        : "陆孙换个鱼脍，我怎么比猫猫还紧张。换你坐她旁边，会悄悄提醒她什么？";
      const tags = campaignTopics(episode, turn.channel, []).fallback.join(" ");
      if (step === 0) return toolCall("folio_get_episode_hooks", { workSlug, chapterSlug });
      if (step === 1) return toolCall("generate_creative_meme", {
        aspectRatio: "3:4",
        referenceImages: await references(workSlug),
        prompt: variation + (cowboy
          ? '3:4 夜色西部酒馆，倾斜橙红窗框对照深紫窄门，卡特琳娜回头辨认出口，手写粗体大字“卡特琳娜进门先看退路”。'
          : '3:4 斜切漫画分镜，猫猫一脸嫌弃地扶住发簪，陆孙含笑端起鱼脍，漆器朱红与烛光冷暖对撞，手写粗体大字“陆孙为何给猫猫换鱼脍？”。'),
      });
      if (step === 2) return toolCall("render_slide2_chat", {
        workSlug, chapterSlug, characterSlug, hookPrompt: request.regenerate && source ? source.hookPrompt : question, title, copyBody: body + " " + tags,
        followUp: cowboy ? "那买家还没谈拢，你先往门口走吗？" : "陆孙换鱼这么快，你想问问他吗？",
      });
      return "演示双图包已备好。右侧可查看封面、角色试聊和配文。";
    }
    case "edit": {
      const image = source?.assets.find(asset => asset.slot === "slide_1_meme");
      if (!source || !image) return "请先选择要修订的图文包。";
      return step === 0
        ? toolCall("edit_creative_meme", {
          assetId: image.id, editInstruction: instruction || "加强封面光影",
          referenceImages: await references(source.workSlug, image.id),
        })
        : "演示封面已修订，更新稿在右侧。";
    }
    case "polish": {
      const selected = request.selection ?? "";
      const copy = source?.assets.find(asset => asset.slot === "social_copy");
      const cowboy = source?.workSlug === "cowboy-bebop-tv";
      if (selected === copy?.copyTitle) {
        return cowboy ? "卡特琳娜一进酒吧，为什么先找出口？" : "陆孙夸发簪，换你怎么替猫猫接？";
      }
      if (selected === copy?.copyBody) {
        const tags = selected.includes("#") ? " " + selected.slice(selected.indexOf("#")) : "";
        return (cowboy
          ? "阿西莫夫盯着买家，我和卡特琳娜只顾看门口。你会给她留条什么退路？"
          : "别人看陆孙换鱼脍，我光顾着替猫猫捏把汗。你会怎么问他？") + tags;
      }
      const ending = selected.trim().match(/[。？！，；、.!?]$/u)?.[0] ?? "";
      return cowboy ? `他盯着买家，她已经在盘算怎么退出酒吧${ending}`
        : `全桌那么多好东西，陆孙偏挑发簪夸${ending}`;
    }
    case "publish": {
      const url = externalPostUrl(instruction);
      if (!source || !url) return "请先选择图文包并提供已发布帖子的完整链接。";
      return step === 0 ? toolCall("manage_packs", {
        action: "preview", filters: { packIds: [source.id] },
        status: "PUBLISHED", externalPostUrl: url,
      }) : "发布登记预览已生成，请核对变更。";
    }
    case "records": {
      const { filters, status } = ledger();
      return step === 0 ? toolCall("manage_packs", {
        action: status ? "preview" : "query", filters, ...(status && { status }),
      }) : status ? "已生成变更预览，请核对后确认。" : "图库已显示当前筛选结果。";
    }
    case "insights":
      return step === 0 ? toolCall("manage_packs", { action: "insights", filters: ledger().filters })
        : "漏斗使用当前筛选的同步记录，可点开对应图文快照。";
    case "chat": {
      const episode = demoEpisode(request.episode, instruction, source);
      if (episode && step === 0 && /剧情|钩子|@/u.test(instruction)) {
        return toolCall("folio_get_episode_hooks", { workSlug: episode.workSlug, chapterSlug: episode.chapterSlug });
      }
      return "当前为演示。可以从清晨简报选一集制作双图，也可以查询资产台账或查看漏斗。";
    }
  }
}

export function fixtureStream(turn: CampaignTurn): Stream {
  let step = 0;
  return (model, context, options) => {
    const stream = createAssistantMessageEventStream();
    const message: AssistantMessage = {
      role: "assistant", provider: model.provider, model: model.id, api: model.api, content: [],
      stopReason: "pending", timestamp: Date.now(),
      usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
    };
    const signal = options?.signal ?? turn.options.signal;
    async function produce() {
      signal.throwIfAborted();
      stream.push({ type: "start", partial: message });
      const last = context.messages.at(-1);
      const result = last?.role === "toolResult" && last.isError
        ? "这一步未完成，请查看工具结果。"
        : await reply(turn, step++);
      if (typeof result === "string") {
        const text: TextContent = { type: "text", text: "" };
        message.content.push(text);
        stream.push({ type: "text_start", contentIndex: 0, partial: message });
        for (const delta of result.match(/.{1,13}/gu) ?? []) {
          await sleep(10, undefined, { signal });
          text.text += delta;
          stream.push({ type: "text_delta", contentIndex: 0, delta, partial: message });
        }
        stream.push({ type: "text_end", contentIndex: 0, content: result, partial: message });
        stream.push({ type: "done", reason: "stop", message: { ...message, stopReason: "stop" } });
      } else {
        message.content.push(result);
        stream.push({ type: "toolcall_start", contentIndex: 0, partial: message });
        stream.push({ type: "toolcall_end", contentIndex: 0, toolCall: result, partial: message });
        stream.push({ type: "done", reason: "toolUse", message: { ...message, stopReason: "toolUse" } });
      }
    }
    void produce().catch(() => {
      const reason = signal.aborted ? "aborted" : "error";
      stream.push({ type: "error", reason, error: { ...message, stopReason: reason } });
    });
    return stream;
  };
}
