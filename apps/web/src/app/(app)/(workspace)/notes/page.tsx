import type { Metadata } from "next";
import { Notepad } from "@/components/diary/notepad";
import { requireArea } from "@/lib/access";

export const metadata: Metadata = { title: "Notes" };

// Admins only (the PA tools); support sessions never (notes are personal).
export const instant = false;

export default async function Page() {
  const viewer = await requireArea("pa");
  if (viewer.support) {
    return (
      <div className="glass mx-auto mt-10 grid max-w-xl place-items-center rounded-[28px] px-6 py-14 text-center">
        <p className="font-display text-[26px] text-ink">Notes are personal.</p>
      </div>
    );
  }
  return <Notepad orgId={viewer.workspace!.id} me={viewer.id} />;
}
