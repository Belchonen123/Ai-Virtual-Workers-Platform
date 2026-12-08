/**
 * Pure rollups for the virtual-worker analytics page and the daily digest.
 */

import { isConnectedDisposition } from "./follow-up-call";

export type ActivityCounts = {
  callsPlaced: number;
  callsConnected: number;
  bookingsCreated: number;
  bookingsCanceled: number;
  followUpsCompleted: number;
  followUpsCapped: number;
  optedOut: number;
  draftsWaiting: number;
};

export function emptyActivityCounts(): ActivityCounts {
  return {
    callsPlaced: 0,
    callsConnected: 0,
    bookingsCreated: 0,
    bookingsCanceled: 0,
    followUpsCompleted: 0,
    followUpsCapped: 0,
    optedOut: 0,
    draftsWaiting: 0,
  };
}

export function rate(part: number, whole: number): number | null {
  if (whole <= 0) return null;
  return Math.round((part / whole) * 1000) / 1000;
}

export function summarizeActivity(counts: ActivityCounts): {
  counts: ActivityCounts;
  connectRate: number | null;
  bookingRate: number | null;
} {
  return {
    counts,
  connectRate: rate(counts.callsConnected, counts.callsPlaced),
  bookingRate: rate(counts.bookingsCreated, counts.callsConnected),
};
}

export function countCall(disposition: string, direction: string): { placed: boolean; connected: boolean } {
  if (direction !== "outbound" && direction !== "inbound") {
    return { placed: false, connected: false };
  }
  return { placed: true, connected: isConnectedDisposition(disposition) };
}

export function renderDailyDigest(dayKey: string, counts: ActivityCounts): string {
  const summary = summarizeActivity(counts);
  const connect =
    summary.connectRate === null ? "no calls" : `${Math.round(summary.connectRate * 100)}% connected`;
  const bookings =
    counts.bookingsCreated === 1 ? "1 booking" : `${counts.bookingsCreated} bookings`;
  return [
    `Daily digest ${dayKey}.`,
    `${counts.callsPlaced} calls placed, ${connect}.`,
    `${bookings}, ${counts.bookingsCanceled} canceled.`,
    `${counts.followUpsCompleted} follow-up calls finished, ${counts.followUpsCapped} hit the attempt cap, ${counts.optedOut} opt-outs.`,
    `${counts.draftsWaiting} message drafts are waiting for a person to approve. Nothing was sent automatically.`,
  ].join(" ");
}
