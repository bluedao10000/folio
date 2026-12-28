"use client";

import { useState } from "react";
import type { Channel, Pack } from "@/src/contracts/ops-types";
import { channelLabels } from "./ops-data";

// Check the platform and profile route locally. Only the editor can verify the
// account's identity and relevance. Never request or store a pasted profile URL.
export function profileMatches(channel: Channel, value: string) {
  try {
    const url = new URL(value);
    // Reject malformed and rewritten paths, including /user/../other.
    if (value.trim().split(/[?#]/u, 1)[0].toLowerCase() !== (url.origin + url.pathname).toLowerCase()) return false;
    if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
    if (channel === "xiaohongshu") {
      return ["www.xiaohongshu.com", "xiaohongshu.com"].includes(url.hostname)
        && /^\/user\/profile\/[a-zA-Z0-9_-]+\/?$/u.test(url.pathname);
    }
    return channel === "bilibili" && url.hostname === "space.bilibili.com" && /^\/[1-9]\d*\/?$/u.test(url.pathname);
  } catch { return false; }
}

export function MentionCopy({ pack, title, body, copied, onCopy }: {
  pack: Pack; title: string; body: string;
  copied?: { text: string; ok: boolean }; onCopy(text?: string): void;
}) {
  const [name, setName] = useState("");
  const [profile, setProfile] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const { channel } = pack.link;
  if ((channel !== "xiaohongshu" && channel !== "bilibili") || /[@＠]/u.test(title + body)) return null;

  const handle = name.trim().replace(/^[@＠]/u, "");
  const validName = /^[\p{L}\p{N}\p{M}_.·-]{1,30}$/u.test(handle) && /[\p{N}\p{L}]/u.test(handle);
  const validProfile = profileMatches(channel, profile);
  const text = title + "\n\n" + body + "\n@" + handle;
  const ready = validProfile && validName && confirmed;
  const result = ready && copied?.text === text ? copied : undefined;
  function reset() {
    setConfirmed(false);
    onCopy();
  }
  return (
    <details className="ops-mention">
      <summary>附上 @ 官方或创作者</summary>
      <div>
        <label>{channelLabels[channel]} 账号名
          <input placeholder="填写主页显示的账号名" maxLength={61} autoComplete="off" value={name}
            onChange={event => { setName(event.target.value); reset(); }} />
        </label>
        {name && !validName && <span>请填写一个账号名，最多 30 个字，不含空格。</span>}
        <label>账号主页链接
          <input type="url" placeholder={channel === "bilibili" ? "https://space.bilibili.com/…" : "https://www.xiaohongshu.com/user/profile/…"}
            autoComplete="off" value={profile} onChange={event => { setProfile(event.target.value); reset(); }} />
        </label>
        {profile && !validProfile && <span>请粘贴{channelLabels[channel]}完整的个人主页链接，短链和帖子链接不可用。</span>}
        <label className="ops-mention-check">
          <input type="checkbox" disabled={!validProfile || !validName} checked={confirmed}
            onChange={event => { setConfirmed(event.target.checked); onCopy(); }} />
          我已核对主页与账号名，确认与《{pack.workTitle}》相关
        </label>
        <button type="button" className="ops-button ops-secondary ops-small-button" disabled={!ready} onClick={() => onCopy(text)}>复制含 @ 的文案</button>
        <span role="status">{result ? (result.ok ? "已复制，发布时请在平台内点选账号。" : "剪贴板不可用，请手动复制下方文字。") :
          "仅复制文字。请在平台内点选账号，不改原稿和 ZIP。"}</span>
        {result && !result.ok && <textarea aria-label="请手动复制含 @ 的文案" readOnly value={text}
          onFocus={event => event.currentTarget.select()} />}
      </div>
    </details>
  );
}
