import { NextResponse } from "next/server";

import { api } from "@/convex/_generated/api";
import { requireApiAuth } from "@/lib/api-auth";
import { convexServer } from "@/lib/convex-server";
import {
  CONTACT_IMPORT_TEMPLATE_CSV,
  MAX_CONTACT_IMPORT_ROWS,
  parseContactsImportCsv,
} from "@/lib/contact-import-csv";

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: auth.status });
  }
  return new Response(CONTACT_IMPORT_TEMPLATE_CSV, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="contacts-import-template.csv"',
    },
  });
}

export async function POST(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if (!auth.ok) {
      return NextResponse.json(
        { error: auth.message },
        { status: auth.status },
      );
    }

    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "Expected multipart/form-data with a file field." },
        { status: 400 },
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || typeof file === "string") {
      return NextResponse.json(
        { error: "Expected multipart field \"file\" with a CSV." },
        { status: 400 },
      );
    }

    const f = file as File;
    if (!f.name.toLowerCase().endsWith(".csv")) {
      return NextResponse.json(
        { error: "Upload must be a .csv file." },
        { status: 400 },
      );
    }

    const text = await f.text();
    const { rows, parseErrors, headerError, truncated } =
      parseContactsImportCsv(text);

    const errors: string[] = [...parseErrors];
    if (truncated) {
      errors.push(
        `Only the first ${MAX_CONTACT_IMPORT_ROWS} rows were imported.`,
      );
    }

    if (headerError) {
      return NextResponse.json(
        {
          totalRows: 0,
          inserted: 0,
          updated: 0,
          skipped: 0,
          errors: [...errors, headerError],
          results: [],
          error: headerError,
        },
        { status: 400 },
      );
    }

    if (rows.length === 0) {
      return NextResponse.json({
        totalRows: 0,
        inserted: 0,
        updated: 0,
        skipped: 0,
        errors,
        results: [],
      });
    }

    const client = convexServer();
    const out = await client.mutation(api.contacts.bulkImport, { rows });

    return NextResponse.json({
      ...out,
      errors: [...errors, ...out.errors],
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Import failed" },
      { status: 500 },
    );
  }
}
