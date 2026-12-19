import Link from 'next/link';
import { BarChart3, Sparkles, Users } from 'lucide-react';
import { BrandLogo } from '@/components/layout/brand-logo';

const PLATFORM_CAPABILITIES = [
  {
    icon: Users,
    title: 'Workforce & field operations management',
    description:
      'Coordinate multi-tenant hierarchies, field assignments, daily attendance, and customer visits.',
  },
  {
    icon: BarChart3,
    title: 'Operational analytics',
    description:
      'Monitor team attendance consistency, visit verification rates, and assignment completion trends.',
  },
  {
    icon: Sparkles,
    title: 'AI-powered business insights',
    description:
      'Query authorized telemetry, review automated operational briefings, and investigate anomalies.',
  },
];

export function AuthCardLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background text-foreground lg:grid lg:grid-cols-[minmax(380px,43%)_1fr]">
      <aside className="hidden flex-col justify-between bg-primary p-8 text-primary-foreground lg:flex xl:p-12">
        <div className="flex items-center justify-between">
          <BrandLogo href="/" dark />
          <span className="rounded-md border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-medium tracking-wide text-white/90">
            Web Operations Portal
          </span>
        </div>

        <div className="my-auto max-w-md space-y-8 py-10">
          <div className="space-y-3">
            <h2 className="text-3xl font-bold leading-tight tracking-tight text-white">
              Turn field operations into actionable intelligence.
            </h2>
            <p className="text-sm leading-relaxed text-white/85">
              Manage your workforce, monitor operations, and make informed business decisions.
            </p>
          </div>

          <ul className="space-y-4">
            {PLATFORM_CAPABILITIES.map((item) => {
              const Icon = item.icon;
              return (
                <li
                  key={item.title}
                  className="flex items-start gap-3.5 rounded-xl border border-white/15 bg-white/10 p-3.5"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-white/80">
                      {item.description}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="border-t border-white/15 pt-5 text-xs text-white/80">
          Authorized access for Super Admins, Organization Admins, and Team Leaders.
        </div>
      </aside>

      <main className="flex min-h-screen flex-col justify-center px-4 py-8 sm:px-8 lg:px-12">
        <div className="mx-auto w-full max-w-[440px]">
          <div className="mb-6 flex items-center justify-between lg:hidden">
            <BrandLogo href="/" />
            <Link
              href="/"
              className="inline-flex min-h-9 items-center rounded-md px-2 text-xs font-medium text-muted transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Overview
            </Link>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6 shadow-[var(--tm-shadow-sm)] sm:p-8">
            <div className="mb-6 space-y-1.5">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
              <p className="text-sm text-muted">{subtitle}</p>
            </div>
            {children}
          </div>

          <p className="mt-6 text-center text-xs text-muted lg:hidden">
            Web portal for Super Admins, Organization Admins, and Team Leaders.
          </p>
        </div>
      </main>
    </div>
  );
}

