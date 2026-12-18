import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import Workspace from "@/components/Workspace";
import { VIEW_COOKIE, VIEWS, type View } from "@/components/views";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await currentUser();
  if (!user) redirect("/login");
  // The view (map, feed or plan) you were on last time, remembered in a cookie.
  const saved = (await cookies()).get(VIEW_COOKIE)?.value;
  const initialView: View = VIEWS.includes(saved as View) ? (saved as View) : "map";
  return <Workspace user={user} initialView={initialView} />;
}
