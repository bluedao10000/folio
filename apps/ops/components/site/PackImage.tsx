"use client";

import { useEffect, useState, type ReactNode } from "react";

type Props = {
  src: string;
  label: string;
  lazy?: boolean;
  testId?: string;
  onReady?(image: HTMLImageElement): void;
  onFailure?(): void;
  children?: ReactNode;
};

export function PackImage(props: Props) {
  const [attempt, retry] = useState(0);
  const src = attempt ? props.src + "?retry=" + attempt : props.src;
  return <ImageAttempt key={src} {...props} src={src} retry={() => retry(n => n + 1)} />;
}

function ImageAttempt({ src, label, testId, lazy, onReady, onFailure, children, retry }: Props & { retry(): void }) {
  const [state, setState] = useState<"loading" | "slow" | "ready" | "failed">("loading");
  useEffect(() => {
    if (state !== "loading") return;
    const timer = setTimeout(() => setState("slow"), 8000);
    return () => clearTimeout(timer);
  }, [state]);

  function fail() {
    setState("failed");
    onFailure?.();
  }

  return <>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={src} alt={label} data-testid={testId} decoding="async" loading={lazy ? "lazy" : "eager"}
      style={{ opacity: state === "ready" ? 1 : 0 }} onError={fail}
      onLoad={async event => {
        const image = event.currentTarget;
        try { await image.decode(); }
        catch { if (image.isConnected) fail(); return; }
        if (!image.isConnected) return;
        setState("ready");
        onReady?.(image);
      }} />
    {state === "ready" ? children : <div className="ops-image-status" role="status">
      {state !== "failed" && <i className="ops-spinner" aria-hidden="true" />}
      {state === "failed" ? "图片加载失败" : state === "slow" ? "加载较慢，仍在等待…" : "图片加载中…"}
      {(state === "failed" || state === "slow") && <button type="button"
        aria-label={(state === "failed" ? "重新加载" : "重试慢图") + label}
        onClick={event => { event.stopPropagation(); retry(); }}>重新加载</button>}
    </div>}
  </>;
}
