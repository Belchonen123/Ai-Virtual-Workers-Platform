import type { Metadata } from "next";
import Link from "next/link";
import { SignIn } from "@clerk/nextjs";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your private Actualizer workspace.",
  robots: { index: false, follow: false },
};

export default function SignInPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background px-4 py-10">
      <div className="max-w-sm text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">Sign in to Actualizer</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Your workers, calls and contacts stay in a private workspace that only you can see.
        </p>
      </div>
      <SignIn signUpUrl="/sign-up" fallbackRedirectUrl="/dashboard" />
      <Link href="/dashboard" className="text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
        Keep exploring the demo without an account
      </Link>
    </main>
  );
}
