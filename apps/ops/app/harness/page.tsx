import Link from "next/link";
import { HarnessDesk } from "@/components/site/HarnessDesk";

export const metadata = { title: "对话评测与灰度 · Folio Ops" };

export default function HarnessPage() {
  return (
    <main className="harness-page">
      <div className="harness-wrap">
        <Link href="/" className="harness-back">
          <span aria-hidden>←</span> 返回 Folio Ops 工作台
        </Link>
        <HarnessDesk />
      </div>
    </main>
  );
}
