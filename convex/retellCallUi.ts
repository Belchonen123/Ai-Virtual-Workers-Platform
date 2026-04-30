/**
 * UI phases for the live call dashboard (not Retell API enums).
 */
export type LiveCallUiPhase = "dialing" | "connected" | "talking" | "completed";

/** Map Retell `call_status` + transcript to a user-facing phase. */
export function mapRetellToLiveUiPhase(
  callStatus: string,
  transcript: string | null | undefined,
): LiveCallUiPhase {
  if (callStatus === "ended" || callStatus === "error") {
    return "completed";
  }
  if (callStatus === "registered" || callStatus === "not_connected") {
    return "dialing";
  }
  if (callStatus === "ongoing") {
    return (transcript ?? "").trim().length > 0 ? "talking" : "connected";
  }
  return "dialing";
}
