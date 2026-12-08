import { requireModule } from "@/lib/access";

// Hidden while the workspace has this area switched off (Settings → Features).
export const instant = false;

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireModule("sales");
  return children;
}
