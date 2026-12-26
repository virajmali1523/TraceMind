import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { BrandLogo } from '@/components/layout/brand-logo';

const CAPABILITIES = [
  {
    icon: MapPin,
    title: 'Geospatial Visit Verification',
    description:
      'PostGIS-backed geofencing validates customer check-ins, distance tolerances, and route compliance in real time.',
  },
  {
    icon: Users,
    title: 'Multi-Tenant Workforce & Teams',
    description:
      'Strict organization isolation with role-based permissions for Organization Admins, Team Leaders, and Field Agents.',
  },
  {
    icon: BarChart3,
    title: 'Route & Operational Analytics',
    description:
      'Track daily visits, attendance discipline, field distance covered, and team conversion metrics in one command center.',
  },
  {
    icon: Sparkles,
    title: 'AI Operations Intelligence Ready',
    description:
      'Dedicated server-side intelligence boundary prepared for daily summaries, anomaly detection, and natural-language queries.',
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        href="#landing-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          <BrandLogo href="/" />
          <nav aria-label="Primary navigation" className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/login"
              className="inline-flex min-h-9 items-center rounded-lg px-2.5 py-2 text-sm font-medium text-foreground hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3.5"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-white hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4"
            >
              <span className="sm:hidden">Register</span>
              <span className="hidden sm:inline">Register Organization</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          </nav>
        </div>
      </header>

      <main id="landing-main" tabIndex={-1} className="outline-none">
        <section className="border-b border-border bg-surface py-12 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-semibold text-foreground">
                <ShieldCheck className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                Enterprise Field Operations Intelligence SaaS
              </div>
              <h1 className="mt-5 text-3xl font-bold tracking-tight text-foreground sm:text-5xl">
                Operational clarity for every field visit, route, and team.
              </h1>
              <p className="mt-5 text-base leading-relaxed text-muted sm:text-lg">
                TraceMind unifies employee attendance, customer site verification, PostGIS route
                intelligence, and executive analytics—purpose-built for real estate sales teams,
                property inspectors, and field service organizations.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/register"
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Create Organization Workspace
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border-strong bg-surface px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Sign in to Dashboard
                </Link>
              </div>
              <div className="mt-8 flex flex-wrap gap-6 text-xs font-medium text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-success-text" aria-hidden="true" />
                  Organization-isolated multi-tenancy
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-success" />
                  Argon2id + Rotating Refresh Tokens
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-success" />
                  Mobile-ready REST API v1
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-10">
              <h2 className="text-2xl font-bold tracking-tight text-primary">
                Platform Architecture Pillars
              </h2>
              <p className="mt-2 text-sm text-muted">
                Designed from day one for commercial scale, auditability, and field reliability.
              </p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              {CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <div
                    key={cap.title}
                    className="rounded-xl border border-border bg-surface p-6 shadow-[var(--tm-shadow-sm)]"
                  >
                    <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-base font-semibold text-foreground">{cap.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">{cap.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
