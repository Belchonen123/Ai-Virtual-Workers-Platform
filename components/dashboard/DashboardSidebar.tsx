"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ComponentType } from "react";
import { useCallback, useEffect, useId, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Menu,
  Calendar,
  Contact,
  FolderKanban,
  GitBranch,
  Handshake,
  HelpCircle,
  LayoutDashboard,
  LayoutTemplate,
  ListOrdered,
  LineChart,
  Filter,
  Phone,
  PieChart as PieChartIcon,
  Mail,
  Megaphone,
  FileText,
  Settings,
  Tags,
  X,
  Users,
} from "lucide-react";

import { CreateContactDialog } from "@/components/dashboard/CreateContactDialog";
import { CreateDealDialog } from "@/components/dashboard/CreateDealDialog";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  dispatchDashboardFocusSearch,
  modKeyLabel,
  useDashboardKeyboardShortcuts,
} from "@/lib/use-shortcut";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

const STORAGE_KEY = "dashboard-sidebar-collapsed";
const SECTION_STORAGE_KEY = "dashboard-sidebar-open-sections";

/** When viewing `/w/[slug]/dashboard`, keep the user under that workspace for the home link. */
function workspaceSlugFromDashboardPath(pathname: string): string | null {
  const m = pathname.match(/^\/w\/([^/]+)\/dashboard(?:\/|$)/);
  return m?.[1] ?? null;
}

function navLinkHref(pathname: string, href: string): string {
  const slug = workspaceSlugFromDashboardPath(pathname);
  if (!slug || !href.startsWith("/dashboard")) return href;
  if (href === "/dashboard") return `/w/${slug}/dashboard`;
  return href;
}

type NavItem = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
};

type NavSection = {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  items: readonly NavItem[];
};

/**
 * Ordered by how the product is used: the workers and what they did come
 * first, then what feeds them, then the CRM they write into.
 */
const navSections = [
  {
    id: "workers",
    label: "Workers",
    icon: Users,
    items: [
      { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
      { href: "/dashboard/workers", label: "Workers", icon: Users },
      { href: "/dashboard/tasks", label: "Tasks", icon: CheckSquare },
      { href: "/dashboard/exceptions", label: "Needs review", icon: AlertTriangle },
    ],
  },
  {
    id: "automation",
    label: "Automation",
    icon: GitBranch,
    items: [
      { href: "/dashboard/workflows", label: "Workflows", icon: GitBranch },
      { href: "/dashboard/sequences", label: "Sequences", icon: ListOrdered },
      { href: "/dashboard/calendars", label: "Calendars", icon: Calendar },
      { href: "/dashboard/calendly", label: "Calendly", icon: Calendar },
      { href: "/dashboard/follow-up-calls", label: "Follow-up calls", icon: Phone },
    ],
  },
  {
    id: "crm",
    label: "CRM",
    icon: FolderKanban,
    items: [
      { href: "/dashboard/inbox", label: "Inbox", icon: Mail },
      { href: "/dashboard/contacts", label: "Contacts", icon: Contact },
      { href: "/dashboard/customers", label: "Customers", icon: Building2 },
      { href: "/dashboard/crm", label: "Pipeline", icon: FolderKanban },
      { href: "/dashboard/deals", label: "Deals", icon: Handshake },
      { href: "/dashboard/tags", label: "Tags", icon: Tags },
    ],
  },
  {
    id: "outreach",
    label: "Outreach",
    icon: Megaphone,
    items: [
      { href: "/dashboard/campaigns", label: "Campaigns", icon: Megaphone },
      { href: "/dashboard/pages", label: "Landing pages", icon: FileText },
      { href: "/dashboard/templates", label: "Message templates", icon: LayoutTemplate },
      { href: "/dashboard/documents", label: "Documents", icon: FileText },
    ],
  },
  {
    id: "reports",
    label: "Reports",
    icon: BarChart3,
    items: [
      { href: "/dashboard/exec", label: "Summary", icon: LineChart },
      { href: "/dashboard/worker-analytics", label: "Worker analytics", icon: BarChart3 },
      { href: "/dashboard/reports/funnel", label: "Funnel", icon: Filter },
      { href: "/dashboard/reports/sources", label: "Lead sources", icon: PieChartIcon },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    icon: Settings,
    items: [
      { href: "/dashboard/settings", label: "Settings", icon: Settings },
    ],
  },
] as const satisfies readonly NavSection[];

function navItemActive(pathname: string, href: string) {
  if (href === "/dashboard") {
    return (
      pathname === "/dashboard" ||
      /^\/w\/[^/]+\/dashboard$/.test(pathname)
    );
  }
  if (href === "/dashboard/exec") {
    return pathname === "/dashboard/exec";
  }
  if (href === "/dashboard/reports/funnel") {
    return (
      pathname === "/dashboard/reports/funnel" ||
      pathname.startsWith("/dashboard/reports/funnel/")
    );
  }
  if (href === "/dashboard/reports/sources") {
    return (
      pathname === "/dashboard/reports/sources" ||
      pathname.startsWith("/dashboard/reports/sources/")
    );
  }
  if (href === "/dashboard/tasks") {
    return pathname === "/dashboard/tasks";
  }
  if (href === "/dashboard/calendars") {
    return (
      pathname === "/dashboard/calendars" ||
      pathname.startsWith("/dashboard/calendars/")
    );
  }
  if (href === "/dashboard/customers") {
    return (
      pathname === "/dashboard/customers" ||
      pathname.startsWith("/dashboard/customers/")
    );
  }
  if (href === "/dashboard/crm") {
    return pathname === "/dashboard/crm" || pathname.startsWith("/dashboard/crm/");
  }
  if (href === "/dashboard/workers") {
    return (
      pathname === "/dashboard/workers" ||
      pathname.startsWith("/dashboard/workers/") ||
      pathname.startsWith("/dashboard/calls/") ||
      /^\/workers\/[^/]+$/.test(pathname)
    );
  }
  if (href === "/dashboard/contacts") {
    return (
      pathname === "/dashboard/contacts" ||
      pathname.startsWith("/dashboard/contacts/")
    );
  }
  if (href === "/dashboard/inbox") {
    return pathname === "/dashboard/inbox" || pathname.startsWith("/dashboard/inbox/");
  }
  if (href === "/dashboard/templates") {
    return (
      pathname === "/dashboard/templates" ||
      pathname.startsWith("/dashboard/templates/")
    );
  }
  if (href === "/dashboard/documents") {
    return (
      pathname === "/dashboard/documents" ||
      pathname.startsWith("/dashboard/documents/")
    );
  }
  if (href === "/dashboard/campaigns") {
    return (
      pathname === "/dashboard/campaigns" ||
      pathname.startsWith("/dashboard/campaigns/")
    );
  }
  if (href === "/dashboard/pages") {
    return (
      pathname === "/dashboard/pages" ||
      pathname.startsWith("/dashboard/pages/")
    );
  }
  if (href === "/dashboard/tags") {
    return (
      pathname === "/dashboard/tags" ||
      pathname.startsWith("/dashboard/tags/")
    );
  }
  if (href === "/dashboard/forms") {
    return (
      pathname === "/dashboard/forms" || pathname.startsWith("/dashboard/forms/")
    );
  }
  if (href === "/dashboard/deals") {
    return (
      pathname === "/dashboard/deals" || pathname.startsWith("/dashboard/deals/")
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function ShortcutKbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="rounded border border-border/70 bg-muted/40 px-1.5 py-0.5 font-mono text-[11px] text-foreground">
      {children}
    </kbd>
  );
}

function ShortcutsCheatSheet({
  open,
  onOpenChange,
  titleId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  titleId: string;
}) {
  const mk = modKeyLabel();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onOpenChange]);

  if (!open) return null;

  const rows: { keys: React.ReactNode; action: string }[] = [
    {
      keys: (
        <>
          <ShortcutKbd>{mk}</ShortcutKbd>
          <ShortcutKbd>K</ShortcutKbd>
        </>
      ),
      action: "Focus workspace search",
    },
    { keys: <ShortcutKbd>/</ShortcutKbd>, action: "Focus workspace search" },
    {
      keys: (
        <>
          <ShortcutKbd>g</ShortcutKbd> then <ShortcutKbd>c</ShortcutKbd>
        </>
      ),
      action: "Go to Contacts",
    },
    {
      keys: (
        <>
          <ShortcutKbd>g</ShortcutKbd> then <ShortcutKbd>a</ShortcutKbd>
        </>
      ),
      action: "Go to Customers (accounts)",
    },
    {
      keys: (
        <>
          <ShortcutKbd>g</ShortcutKbd> then <ShortcutKbd>d</ShortcutKbd>
        </>
      ),
      action: "Go to Deals",
    },
    {
      keys: (
        <>
          <ShortcutKbd>g</ShortcutKbd> then <ShortcutKbd>t</ShortcutKbd>
        </>
      ),
      action: "Go to Tasks",
    },
    {
      keys: (
        <>
          <ShortcutKbd>n</ShortcutKbd> then <ShortcutKbd>c</ShortcutKbd>
        </>
      ),
      action: "New contact",
    },
    {
      keys: (
        <>
          <ShortcutKbd>n</ShortcutKbd> then <ShortcutKbd>d</ShortcutKbd>
        </>
      ),
      action: "New deal",
    },
    { keys: <ShortcutKbd>?</ShortcutKbd>, action: "This shortcuts list" },
  ];

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4"
      data-dashboard-modal
    >
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-background/80 backdrop-blur-[2px]"
        onClick={() => onOpenChange(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 max-h-[min(90vh,560px)] w-full max-w-md overflow-y-auto rounded-xl border border-border/80 bg-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          id={titleId}
          className="text-base font-semibold tracking-tight text-foreground"
        >
          Keyboard shortcuts
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Works on dashboard pages when focus is not in a field. Press{" "}
          <ShortcutKbd>Esc</ShortcutKbd> to close this panel.
        </p>
        <table className="mt-4 w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border/60">
              <th className="pb-2 pr-3 font-medium text-muted-foreground">
                Shortcut
              </th>
              <th className="pb-2 font-medium text-muted-foreground">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr
                key={i}
                className="border-b border-border/40 last:border-0 [&>td]:py-2.5"
              >
                <td className="align-top">
                  <span className="flex flex-wrap items-center gap-1">
                    {row.keys}
                  </span>
                </td>
                <td className="text-foreground">{row.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            onClick={() => onOpenChange(false)}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function DashboardNavContent({
  id,
  pathname,
  collapsed,
  openSections,
  onToggleSection,
  onNavigate,
}: {
  id: string;
  pathname: string;
  collapsed: boolean;
  openSections: Record<string, boolean>;
  onToggleSection: (id: string) => void;
  onNavigate?: () => void;
}) {
  return (
    <nav
      id={id}
      aria-label="Workspace"
      className={cn(
        "flex flex-1 overflow-y-auto overflow-x-hidden p-2",
        collapsed ? "flex-col gap-1" : "flex-col gap-2",
      )}
    >
      {navSections.map((section) => {
        const SectionIcon = section.icon;
        const sectionActive = section.items.some(({ href }) =>
          navItemActive(pathname, href),
        );
        const sectionOpen = collapsed || openSections[section.id] || sectionActive;

        return (
          <div key={section.id} className={cn(collapsed ? "contents" : "space-y-1")}>
            {!collapsed ? (
              <button
                type="button"
                onClick={() => onToggleSection(section.id)}
                className={cn(
                  "group flex w-full items-center gap-2 rounded-md px-2 py-2 text-[11px] font-semibold uppercase leading-none tracking-[0.08em]",
                  "text-muted-foreground outline-none transition-colors duration-150",
                  "hover:bg-muted/70 hover:text-foreground",
                  "focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                  sectionActive && "text-foreground",
                )}
                aria-expanded={sectionOpen}
              >
                <SectionIcon
                  className={cn(
                    "size-[14px] shrink-0",
                    sectionActive ? "text-primary" : "opacity-65 group-hover:opacity-100",
                  )}
                  strokeWidth={1.75}
                />
                <span className="min-w-0 flex-1 truncate text-left">{section.label}</span>
                <ChevronDown
                  className={cn(
                    "size-3.5 shrink-0 transition-transform duration-150",
                    sectionOpen ? "rotate-0" : "-rotate-90",
                  )}
                  strokeWidth={1.75}
                />
              </button>
            ) : null}

            {sectionOpen ? (
              <div className={cn(collapsed ? "contents" : "space-y-0.5")}>
                {section.items.map(({ href, label, icon: Icon }) => {
                  const active = navItemActive(pathname, href);
                  const to = navLinkHref(pathname, href);

                  return (
                    <Link
                      key={href}
                      href={to}
                      title={collapsed ? label : undefined}
                      onClick={onNavigate}
                      className={cn(
                        "group relative flex items-center rounded-md text-[13px] font-medium leading-none outline-none",
                        "transition-[background-color,color] duration-150 ease-out",
                        "focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                        collapsed
                          ? "justify-center px-0 py-2.5"
                          : "min-h-10 gap-2.5 px-2 py-2 pl-7 md:min-h-0 md:py-1.5",
                        active
                          ? cn(
                              "z-0 text-foreground",
                              collapsed
                                ? "bg-primary/[0.14] text-primary ring-1 ring-inset ring-primary/15"
                                : "bg-primary/[0.09] hover:bg-primary/[0.12]",
                            )
                          : cn(
                              "text-muted-foreground",
                              "hover:bg-muted/80 hover:text-foreground",
                              "active:bg-muted",
                            ),
                      )}
                    >
                      {active && !collapsed ? (
                        <span
                          className="absolute top-1/2 left-2 z-10 h-4 w-0.5 -translate-y-1/2 rounded-full bg-primary"
                          aria-hidden
                        />
                      ) : null}
                      <Icon
                        className={cn(
                          "size-[15px] shrink-0 transition-[color,opacity] duration-150",
                          active
                            ? "text-primary opacity-100"
                            : "opacity-65 group-hover:opacity-100",
                        )}
                        strokeWidth={1.75}
                      />
                      <span
                        className={cn(
                          "truncate transition-opacity duration-150",
                          collapsed ? "sr-only" : "inline",
                        )}
                      >
                        {label}
                      </span>
                    </Link>
                  );
                })}
              </div>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}

export function DashboardSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const helpTitleId = useId();

  const [collapsed, setCollapsed] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [newContactOpen, setNewContactOpen] = useState(false);
  const [newDealOpen, setNewDealOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const focusSearch = useCallback(() => {
    dispatchDashboardFocusSearch();
  }, []);

  useDashboardKeyboardShortcuts({
    onNavigate: (path) => router.push(path),
    onFocusSearch: focusSearch,
    onNewContact: () => setNewContactOpen(true),
    onNewDeal: () => setNewDealOpen(true),
    onOpenHelp: () => setShortcutsOpen(true),
  });

  useEffect(() => {
    try {
      const storedSections = localStorage.getItem(SECTION_STORAGE_KEY);
      const storedCollapsed = localStorage.getItem(STORAGE_KEY) === "1";
      // First visit: show the core section open so the product is visible.
      const parsedSections = storedSections
        ? (JSON.parse(storedSections) as Record<string, boolean>)
        : { workers: true };
      queueMicrotask(() => {
        setCollapsed(storedCollapsed);
        setOpenSections(parsedSections);
        setHydrated(true);
      });
    } catch {
      queueMicrotask(() => setHydrated(true));
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [collapsed, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(SECTION_STORAGE_KEY, JSON.stringify(openSections));
    } catch {
      /* ignore */
    }
  }, [hydrated, openSections]);

  const toggleSection = useCallback((id: string) => {
    setOpenSections((sections) => ({ ...sections, [id]: !sections[id] }));
  }, []);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileNavOpen]);

  return (
    <>
      <aside
        className={cn(
          "hidden h-screen shrink-0 flex-col border-r border-border/40 transition-[width] duration-200 ease-out md:flex",
          "bg-muted/[0.22] text-foreground backdrop-blur-[2px] dark:bg-muted/12",
          collapsed ? "w-14" : "w-[13.5rem]",
        )}
      >
        <div
          className={cn(
            "flex h-12 shrink-0 items-center border-b border-border/35",
            collapsed ? "justify-center px-2" : "gap-1 px-2",
          )}
        >
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-md",
              "text-muted-foreground transition-colors duration-150",
              "hover:bg-muted/90 hover:text-foreground",
              "active:bg-muted",
              "focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-1 focus-visible:ring-offset-background focus-visible:outline-none",
            )}
            aria-expanded={!collapsed}
            aria-controls="dashboard-sidebar-nav"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <ChevronRight className="size-4" strokeWidth={1.75} />
            ) : (
              <ChevronLeft className="size-4" strokeWidth={1.75} />
            )}
          </button>
          {!collapsed ? (
            <Link
              href="/"
              className="min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-[13px] font-semibold tracking-tight text-foreground transition-colors duration-150 hover:bg-muted/80 hover:text-primary"
            >
              Actualizer
            </Link>
          ) : null}
        </div>
        <DashboardNavContent
          id="dashboard-sidebar-nav"
          pathname={pathname}
          collapsed={collapsed}
          openSections={openSections}
          onToggleSection={toggleSection}
        />
        <div
          className={cn(
            "mt-auto shrink-0 border-t border-border/35 p-2",
            collapsed ? "flex justify-center" : "",
          )}
        >
          <ThemeToggle layout={collapsed ? "vertical" : "horizontal"} />
        </div>
      </aside>

      <header className="fixed inset-x-0 top-0 z-[80] flex h-14 items-center gap-2 border-b border-border/45 bg-background/92 px-3 backdrop-blur md:hidden">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground",
            "hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
          )}
          aria-label="Open workspace navigation"
          aria-expanded={mobileNavOpen}
          aria-controls="dashboard-mobile-sidebar-nav"
        >
          <Menu className="size-5" strokeWidth={1.75} />
        </button>
        <Link
          href="/dashboard"
          className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight text-foreground"
        >
          Actualizer
        </Link>
        <ThemeToggle layout="horizontal" />
      </header>

      {mobileNavOpen ? (
        <div className="fixed inset-0 z-[100] md:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="Close workspace navigation"
            className="absolute inset-0 bg-background/75 backdrop-blur-[2px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative flex h-dvh w-[min(86vw,22rem)] flex-col border-r border-border/60 bg-background shadow-2xl">
            <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border/45 px-3">
              <Link
                href="/dashboard"
                onClick={() => setMobileNavOpen(false)}
                className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight text-foreground"
              >
                Actualizer
              </Link>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
                aria-label="Close workspace navigation"
              >
                <X className="size-5" strokeWidth={1.75} />
              </button>
            </div>
            <DashboardNavContent
              id="dashboard-mobile-sidebar-nav"
              pathname={pathname}
              collapsed={false}
              openSections={openSections}
              onToggleSection={toggleSection}
              onNavigate={() => setMobileNavOpen(false)}
            />
          </aside>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setShortcutsOpen(true)}
        className={cn(
          "fixed bottom-5 right-5 z-[90] flex size-10 items-center justify-center rounded-full",
          "border border-border/60 bg-card text-muted-foreground shadow-md",
          "transition-colors hover:border-border hover:bg-muted/50 hover:text-foreground",
          "focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
        )}
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts (?)"
      >
        <HelpCircle className="size-5" strokeWidth={1.75} />
      </button>

      <ShortcutsCheatSheet
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
        titleId={helpTitleId}
      />
      <CreateContactDialog open={newContactOpen} onOpenChange={setNewContactOpen} />
      <CreateDealDialog open={newDealOpen} onOpenChange={setNewDealOpen} />
    </>
  );
}
