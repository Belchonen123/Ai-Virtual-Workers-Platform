"use client";

import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { Toaster, toast } from "sonner";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { isInProgressStatus, resolveStatusTone } from "@/lib/status-badge";

type TaskSnap = {
  startedAt?: number;
  completedAt?: number;
  status: string;
  errorMessage?: string;
};

function snap(t: {
  startedAt?: number;
  completedAt?: number;
  status: string;
  errorMessage?: string;
}): TaskSnap {
  return {
    startedAt: t.startedAt,
    completedAt: t.completedAt,
    status: t.status,
    errorMessage: t.errorMessage,
  };
}

function taskFailed(t: { status: string; errorMessage?: string }) {
  return resolveStatusTone(t.status) === "failed" || Boolean(t.errorMessage);
}

function useDashboardToastSubscriptions() {
  const tasks = useQuery(api.tasks.watchListForToasts, {});
  const exceptions = useQuery(api.exceptions.watchListForToasts, {});

  const tasksReady = useRef(false);
  const taskPrev = useRef<Map<string, TaskSnap>>(new Map());

  const excReady = useRef(false);
  const excSeen = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (tasks === undefined) return;

    if (!tasksReady.current) {
      for (const t of tasks) {
        taskPrev.current.set(t._id, snap(t));
      }
      tasksReady.current = true;
      return;
    }

    for (const t of tasks) {
      const id = t._id;
      const prev = taskPrev.current.get(id);

      if (!prev) {
        if (t.completedAt) {
          if (taskFailed(t)) {
            toast.error("Task failed", {
              description: `${t.workerName} · ${t.taskType}${t.errorMessage ? ` — ${t.errorMessage}` : ""}`,
            });
          } else {
            toast.success("Task completed", {
              description: `${t.workerName} · ${t.taskType}`,
            });
          }
        } else if (t.startedAt || isInProgressStatus(t.status)) {
          toast.info("Task started", {
            description: `${t.workerName} · ${t.taskType}`,
          });
        }
      } else {
        if (!prev.completedAt && t.completedAt) {
          if (taskFailed(t)) {
            toast.error("Task failed", {
              description: `${t.workerName} · ${t.taskType}${t.errorMessage ? ` — ${t.errorMessage}` : ""}`,
            });
          } else {
            toast.success("Task completed", {
              description: `${t.workerName} · ${t.taskType}`,
            });
          }
        } else if (
          !t.completedAt &&
          ((!prev.startedAt && Boolean(t.startedAt)) ||
            (!isInProgressStatus(prev.status) && isInProgressStatus(t.status)))
        ) {
          toast.info("Task started", {
            description: `${t.workerName} · ${t.taskType}`,
          });
        }
      }

      taskPrev.current.set(id, snap(t));
    }
  }, [tasks]);

  useEffect(() => {
    if (exceptions === undefined) return;

    if (!excReady.current) {
      for (const e of exceptions) {
        excSeen.current.add(e._id);
      }
      excReady.current = true;
      return;
    }

    for (const e of exceptions) {
      if (!excSeen.current.has(e._id)) {
        excSeen.current.add(e._id);
        toast.warning("Exception recorded", {
          description: e.title,
        });
      }
    }
  }, [exceptions]);
}

export function DashboardToastHost() {
  useDashboardToastSubscriptions();
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const toasterTheme =
    mounted && resolvedTheme === "dark"
      ? "dark"
      : mounted && resolvedTheme === "light"
        ? "light"
        : "system";

  return (
    <Toaster
      position="bottom-right"
      theme={toasterTheme}
      richColors
      closeButton
      offset={16}
      toastOptions={{
        classNames: {
          toast:
            "border border-border bg-card text-foreground shadow-lg backdrop-blur-sm",
          title: "text-foreground",
          description: "text-muted-foreground",
        },
      }}
    />
  );
}
