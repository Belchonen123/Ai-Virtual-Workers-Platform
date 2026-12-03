import { NextResponse } from "next/server";

import { api } from "@/convex/_generated/api";
import { requireApiAuth } from "@/lib/api-auth";
import { toCsv } from "@/lib/csv";
import { convexServerForCaller } from "@/lib/convex-server";
import type { Id } from "@/convex/_generated/dataModel";
import {
  csvExportFilename,
  parseExportContactIds,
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
    const idStrings = parseExportContactIds(searchParams);
    const ids =
      idStrings !== undefined
        ? (idStrings as Id<"contacts">[])
        : undefined;
    const client = await convexServerForCaller();
    const rows = await client.query(api.contacts.listForExport, {
      from,
      to,
      limit,
      ...(ids !== undefined ? { ids } : {}),
    });
    const csv = toCsv(rows as Record<string, unknown>[]);
    const filename = csvExportFilename("contacts");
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
