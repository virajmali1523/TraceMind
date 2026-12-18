import { BrandLogo } from '@/components/layout/brand-logo';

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
    <div className="flex min-h-screen flex-col justify-center bg-background px-4 py-12 sm:px-6">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <BrandLogo href="/" />
        </div>
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-[var(--tm-shadow-md)] sm:p-8">
          <div className="mb-6">
            <h1 className="text-xl font-bold tracking-tight text-primary">{title}</h1>
            <p className="mt-1 text-sm text-muted">{subtitle}</p>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
