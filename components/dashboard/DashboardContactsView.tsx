"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useQuery } from "convex/react";

import { ContactsTable } from "@/components/dashboard/ContactsTable";
import { ContactsPageImportBar } from "@/components/dashboard/ContactsPageImportBar";
import { ShowDemoDataToggle } from "@/components/dashboard/ShowDemoDataToggle";
import { SmartListSidebar } from "@/components/dashboard/SmartListSidebar";
import { useShowDemoDataPreference } from "@/hooks/useShowDemoDataPreference";
import { api } from "@/convex/_generated/api";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Id } from "@/convex/_generated/dataModel";
import { isSmartFilterGroup } from "@/lib/smart-list-filters";

export function DashboardContactsView() {
  const searchParams = useSearchParams();
  const dispositionParam = searchParams.get("disposition")?.trim() ?? "";

  const { includeDemo, setIncludeDemo } = useShowDemoDataPreference();
  const [selectedListId, setSelectedListId] = useState<Id<"smartLists"> | null>(
    null,
  );
  const smartLists = useQuery(api.smartLists.listForEntity, {
    entity: "contact",
  });

  const activeSmartList = useMemo(() => {
    if (!selectedListId || !smartLists) return null;
    return smartLists.find((l) => l._id === selectedListId) ?? null;
  }, [selectedListId, smartLists]);

  const filterGroup = useMemo(() => {
    const fg = activeSmartList?.filterGroup;
    return isSmartFilterGroup(fg) ? fg : undefined;
  }, [activeSmartList]);

  const urlDispositionFilter = useMemo(() => {
    if (!dispositionParam) return undefined;
    const v = dispositionParam.toLowerCase();
    return {
      logic: "AND" as const,
      filters: [
        {
          field: "lastCallDisposition",
          op: "eq" as const,
          value: v,
        },
      ],
    };
  }, [dispositionParam]);

  const mergedFilterGroup = useMemo(() => {
    if (!filterGroup && !urlDispositionFilter) return undefined;
    if (!filterGroup) return urlDispositionFilter;
    if (!urlDispositionFilter) return filterGroup;
    return {
      logic: "AND" as const,
      filters: [filterGroup, urlDispositionFilter],
    };
  }, [filterGroup, urlDispositionFilter]);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-0.5">
          <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
            Contacts
          </h1>
          <p className="max-w-xl text-sm leading-snug text-muted-foreground">
            People your workers reach by phone or automation. Stats combine call
            logs and captured data linked to each contact.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <ShowDemoDataToggle
            includeDemo={includeDemo}
            onIncludeDemoChange={setIncludeDemo}
          />
          <ContactsPageImportBar />
        </div>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <SmartListSidebar
          entity="contact"
          selectedListId={selectedListId}
          onSelectList={(row) => setSelectedListId(row?._id ?? null)}
        />
        <div className="min-w-0 flex-1 space-y-3">
          {dispositionParam ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-[13px] text-muted-foreground">
              <span>
                URL filter: last call disposition ={" "}
                <span className="font-mono text-foreground">{dispositionParam}</span>
              </span>
              <Link
                href="/dashboard/contacts"
                className={cn(
                  buttonVariants({ variant: "ghost", size: "sm" }),
                  "h-7 text-xs",
                )}
              >
                Clear
              </Link>
            </div>
          ) : null}
          {activeSmartList ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/25 bg-primary/[0.06] px-3 py-2 text-[13px]">
              <span className="font-medium text-foreground">
                Smart list: {activeSmartList.name}
              </span>
              <button
                type="button"
                className={cn(
                  buttonVariants({ variant: "ghost", size: "sm" }),
                  "h-7 text-xs",
                )}
                onClick={() => setSelectedListId(null)}
              >
                Clear filter
              </button>
            </div>
          ) : null}
          <ContactsTable
            includeDemo={includeDemo}
            filterGroup={mergedFilterGroup}
            sortBy={activeSmartList?.sortBy}
            sortDir={activeSmartList?.sortDir}
          />
        </div>
      </div>
    </div>
  );
}
