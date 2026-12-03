import { ExecDashboardHome } from "@/components/dashboard/ExecDashboardHome";

export default async function WsDashboardPageRoute({
  params,
}: Readonly<{
  params: Promise<{ slug: string }>;
}>) {
  const { slug } = await params;
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="border-b border-border/45 pb-4 dark:border-border/35">
        <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-2xl">
          Workspace overview
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Landing for workspace <span className="font-mono text-foreground">{slug}</span>
        </p>
      </header>
      <ExecDashboardHome workspaceSlug={slug} />
    </div>
  );
}
