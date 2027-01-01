import { redirect } from "next/navigation";

// The installed app opens here.
export default function Home() {
  redirect("/plan");
}
