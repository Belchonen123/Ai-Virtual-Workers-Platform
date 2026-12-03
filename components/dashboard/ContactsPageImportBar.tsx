"use client";

import { useState } from "react";

import { ImportContactsCsvDialog } from "@/components/dashboard/ImportContactsCsvDialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ContactsPageImportBar() {
  const [importOpen, setImportOpen] = useState(false);

  return (
    <>
      <div className="flex shrink-0 flex-wrap gap-2">
        <a
          href="/api/v1/export/contacts"
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "inline-flex",
          )}
        >
          Download CSV
        </a>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setImportOpen(true)}
        >
          Import CSV
        </Button>
      </div>
      <ImportContactsCsvDialog
        open={importOpen}
        onOpenChange={setImportOpen}
      />
    </>
  );
}
