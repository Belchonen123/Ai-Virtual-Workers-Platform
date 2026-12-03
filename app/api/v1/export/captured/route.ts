import { NextResponse } from "next/server";

import { api } from "@/convex/_generated/api";
import { requireApiAuth } from "@/lib/api-auth";
import { toCsv } from "@/lib/csv";
import { convexServerForCaller } from "@/lib/convex-server";
import {
  csvExportFilename,
  parseExportFromTo,
  parseExportLimit,
} from "@/lib/export-http";

export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.message }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const { from, to } = parseExportFromTo(searchParams);
    const limit = parseExportLimit(searchParams);
    const client = await convexServerForCaller();
    const rows = await client.query(api.capturedData.listForExport, {
      from,
      to,
      limit,
    });
    const csv = toCsv(rows as Record<string, unknown>[]);
    const filename = csvExportFilename("captured");
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Request failed" },
      { status: 500 },
    );
  }
}
