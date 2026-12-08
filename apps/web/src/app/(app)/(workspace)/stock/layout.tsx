import { requireModule } from "@/lib/access";

// Hidden while the workspace has Operations switched off (Settings → Features).
export const instant = false;

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireModule("operations");
  return children;
}
