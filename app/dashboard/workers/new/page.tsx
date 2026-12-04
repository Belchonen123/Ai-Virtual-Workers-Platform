import { redirect } from "next/navigation";

/** Workers are created in a dialog on the Workers page; `?new=1` opens it. */
export default function NewWorkerPage() {
  redirect("/dashboard/workers?new=1");
}
