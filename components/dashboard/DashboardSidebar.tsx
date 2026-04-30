"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Contact,
  LayoutDashboard,
  Settings,
  Users,
} from "lucide-react";

import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "dashboard-sidebar-collapsed";

const nav = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/workers", label: "Workers", icon: Users },
  { href: "/dashboard/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/dashboard/customers", label: "Customers", icon: Building2 },
  { href: "/dashboard/contacts", label: "Contacts", icon: Contact },
  { href: "/dashboard/exceptions", label: "Exceptions", icon: AlertTriangle },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
] as const;

function navItemActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === "/dashboard";
  if (href === "/dashboard/tasks") {
    return pathname === "/dashboard/tasks";
  }
  if (href === "/dashboard/customers") {
    return (
      pathname === "/dashboard/customers" ||
      pathname.startsWith("/dashboard/customers/")
    );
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
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function DashboardSidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [collapsed, hydrated]);

  return (
    <aside
      className={cn(
        "flex h-screen shrink-0 flex-col border-r border-border/40 transition-[width] duration-200 ease-out",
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
      <nav
        id="dashboard-sidebar-nav"
        aria-label="Workspace"
        className="flex flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden p-2"
      >
        {nav.map(({ href, label, icon: Icon }) => {
          const active = navItemActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              title={collapsed ? label : undefined}
              className={cn(
                "group relative flex items-center rounded-md text-[13px] font-medium leading-none outline-none",
                "transition-[background-color,color] duration-150 ease-out",
                "focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                collapsed
                  ? "justify-center px-0 py-2.5"
                  : "gap-2.5 px-2 py-1.5",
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
                  className="absolute top-1/2 left-0 z-10 h-4 w-0.5 -translate-y-1/2 rounded-full bg-primary"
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
      </nav>
      <div
        className={cn(
          "mt-auto shrink-0 border-t border-border/35 p-2",
          collapsed ? "flex justify-center" : "",
        )}
      >
        <ThemeToggle layout={collapsed ? "vertical" : "horizontal"} />
      </div>
    </aside>
  );
}
