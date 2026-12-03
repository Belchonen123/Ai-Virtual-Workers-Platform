"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Show, UserButton, useAuth } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { Lock, Users } from "lucide-react";

import { api } from "@/convex/_generated/api";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Says which workspace you are in and offers the way into the other one.
 * Signed out: the shared demo, editable by anyone. Signed in: private to the account.
 */
export function WorkspaceBar() {
  const { isSignedIn } = useAuth();
  const { isAuthenticated } = useConvexAuth();
  const workspace = useQuery(api.workspaces.current, {});
  const ensureMine = useMutation(api.workspaces.ensureMine);
  const ensureDefaults = useMutation(api.workspaces.ensureDefaults);

  // A new account has no workspace until its first visit; create it once the backend sees the session.
  useEffect(() => {
    if (isAuthenticated && workspace === null) {
      void ensureMine({});
    }
  }, [isAuthenticated, workspace, ensureMine]);

  // A private workspace starts with one calendar, in the visitor's own time zone,
  // so a time agreed on a call has somewhere to land.
  const workspaceId = workspace?._id;
  const isPrivate = workspace ? !workspace.isDemo : false;
  useEffect(() => {
    if (isAuthenticated && workspaceId && isPrivate) {
      void ensureDefaults({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    }
  }, [isAuthenticated, workspaceId, isPrivate, ensureDefaults]);

  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 bg-card px-3.5 py-2.5">
      <Show
        when="signed-in"
        fallback={
          <>
            <p className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
              <Users className="size-4 shrink-0" aria-hidden />
              <span>
                <span className="font-medium text-foreground">Shared demo.</span> Try anything: add, edit and delete freely.
                Everyone sees what is here, so do not enter real data.
              </span>
            </p>
            <div className="flex shrink-0 gap-2">
              <Link href="/sign-in" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                Sign in
              </Link>
              <Link href="/sign-up" className={cn(buttonVariants({ size: "sm" }))}>
                Create a private workspace
              </Link>
            </div>
          </>
        }
      >
        <p className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          <Lock className="size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-medium text-foreground">Private workspace.</span>{" "}
            {isSignedIn && workspace === null ? "Setting it up…" : "Only you can see what is here."}
          </span>
        </p>
        <UserButton />
      </Show>
    </div>
  );
}
