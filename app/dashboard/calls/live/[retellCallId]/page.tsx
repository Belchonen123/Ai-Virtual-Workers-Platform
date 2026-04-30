import type { Metadata } from "next";
import { LiveVoiceCallView } from "@/components/dashboard/LiveVoiceCallView";

export const metadata: Metadata = {
  title: "Live call",
  description:
    "Live transcript and controls for an active voice session with a virtual worker.",
};

export default async function LiveVoiceCallPage({
  params,
}: {
  params: Promise<{ retellCallId: string }>;
}) {
  const { retellCallId: raw } = await params;
  const retellCallId = decodeURIComponent(raw);
  return <LiveVoiceCallView retellCallId={retellCallId} />;
}
