'use client';

import { Bell, Menu } from 'lucide-react';
import Link from 'next/link';
import { Breadcrumbs } from './breadcrumbs';
import { OrganizationSwitcher } from './organization-switcher';
import { UserMenu } from './user-menu';

export function Header({ onOpenMobileNav }: { onOpenMobileNav: () => void }) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-border bg-surface/95 px-4 backdrop-blur-xs lg:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-foreground hover:bg-surface-subtle lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </button>
        <Breadcrumbs />
      </div>

      <div className="flex items-center gap-2.5">
        <OrganizationSwitcher />
        <Link
          href="/analytics#notifications"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:bg-surface-subtle hover:text-foreground"
          aria-label="Notifications"
          title="Notifications"
        >
          <Bell className="h-4 w-4" />
        </Link>
        <UserMenu />
      </div>
    </header>
  );
}
