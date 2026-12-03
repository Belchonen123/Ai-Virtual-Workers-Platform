import type { Metadata } from "next";
import Link from "next/link";
import { SignUp } from "@clerk/nextjs";

export const metadata: Metadata = {
  title: "Create an account",
  description: "Create a private Actualizer workspace.",
  robots: { index: false, follow: false },
};

export default function SignUpPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background px-4 py-10">
      <div className="max-w-sm text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">Create your workspace</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          An account gives you a private workspace. Nothing you add to it shows up in the public demo.
        </p>
      </div>
      <SignUp signInUrl="/sign-in" fallbackRedirectUrl="/dashboard" />
      <Link href="/dashboard" className="text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
        Keep exploring the demo without an account
      </Link>
    </main>
  );
}
