/** Build Google Calendar "TEMPLATE" link (no OAuth). */
export function buildGoogleCalendarTemplateUrl(opts: {
  title: string;
  details?: string;
  location?: string;
  startMs: number;
  endMs: number;
}): string {
  const fmt = (ms: number) => {
    const d = new Date(ms);
    return d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  };
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: opts.title,
    dates: `${fmt(opts.startMs)}/${fmt(opts.endMs)}`,
  });
  if (opts.details?.trim()) {
    params.set("details", opts.details.trim());
  }
  if (opts.location?.trim()) {
    params.set("location", opts.location.trim());
  }
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
