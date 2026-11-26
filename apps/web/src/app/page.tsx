import { redirect } from "next/navigation";

// Until auth is wired up, the front door is the sign-in page.
export default function Home() {
  redirect("/login");
}
