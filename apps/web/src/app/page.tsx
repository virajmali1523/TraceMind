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
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <BrandLogo href="/" />
          <nav className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-foreground hover:bg-surface-subtle"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-hover"
            >
              Register Organization
              <ArrowRight className="h-4 w-4" />
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="border-b border-border bg-surface py-16 sm:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-semibold text-primary">
                <ShieldCheck className="h-3.5 w-3.5 text-secondary" />
                Enterprise Field Operations Intelligence SaaS
              </div>
              <h1 className="mt-5 text-4xl font-bold tracking-tight text-primary sm:text-5xl">
                Operational clarity for every field visit, route, and team.
              </h1>
              <p className="mt-5 text-lg leading-relaxed text-muted">
                TraceMind unifies employee attendance, customer site verification, PostGIS route
                intelligence, and executive analytics—purpose-built for real estate sales teams,
                property inspectors, and field service organizations.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/register"
                  className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-primary-hover"
                >
                  Create Organization Workspace
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-lg border border-border-strong bg-surface px-5 py-3 text-sm font-semibold text-foreground hover:bg-surface-subtle"
                >
                  Sign in to Dashboard
                </Link>
              </div>
              <div className="mt-8 flex flex-wrap gap-6 text-xs font-medium text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-success" />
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
