export function formatWorkflowRelative(ts: number | null): string {
  if (ts == null || ts <= 0) {
    return "Never";
  }
  const sec = Math.round((Date.now() - ts) / 1000);
  if (sec < 10) {
    return "Just now";
  }
  if (sec < 60) {
    return `${sec}s ago`;
  }
  const min = Math.round(sec / 60);
  if (min < 60) {
    return `${min}m ago`;
  }
  const hr = Math.round(min / 60);
  if (hr < 48) {
    return `${hr}h ago`;
  }
  const day = Math.round(hr / 24);
  return `${day}d ago`;
}
