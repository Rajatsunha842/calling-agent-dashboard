import { MainFrame } from "@/components/layout/main-frame";
import { MobileNav } from "@/components/layout/mobile-nav";
import { PageTitle } from "@/components/layout/page-title";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { SyncButton } from "@/components/layout/sync-button";
import { SyncNotice } from "@/components/layout/sync-notice";
import { ThemeToggle } from "@/components/theme-toggle";
import { requireLogin } from "@/lib/auth";
import { getSyncStatus } from "@/lib/data";

export default async function DashboardLayout({ children }: LayoutProps<"/">) {
  await requireLogin();
  const syncStatus = getSyncStatus();

  return (
    <div className="min-h-dvh lg:pl-60">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r bg-sidebar lg:block">
        <SidebarNav />
      </aside>
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur sm:px-6">
        <MobileNav />
        <PageTitle />
        <div className="ml-auto flex items-center gap-2">
          <SyncNotice status={syncStatus} />
          <SyncButton />
          <ThemeToggle />
        </div>
      </header>
      <MainFrame>{children}</MainFrame>
    </div>
  );
}
