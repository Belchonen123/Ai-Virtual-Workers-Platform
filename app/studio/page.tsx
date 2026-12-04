import { redirect } from "next/navigation";

export default function StudioPage() {
  redirect("/dashboard/workers?new=1");
}
