import Link from 'next/link';
import { cn } from '@/lib/utils';

export function BrandLogo({
  href = '/',
  compact = false,
  dark = false,
}: {
  href?: string;
  compact?: boolean;
  dark?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-label="TraceMind Workspace Overview"
      className={cn(
        'inline-flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        compact ? 'justify-center' : 'gap-2.5 pr-1',
      )}
    >
      <div
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg shadow-xs',
          dark
            ? 'border border-white/25 bg-white/15 text-white'
            : 'bg-primary text-primary-foreground',
        )}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={dark ? 'text-white' : 'text-primary-foreground'}
        >
          <path
            d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5L12 3Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="3" fill="#FBEAEA" stroke="currentColor" strokeWidth="1.5" />
          <path d="M12 3V9M19.5 7.8L14.6 10.5M4.5 7.8L9.4 10.5" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </div>
      {!compact ? (
        <div className="flex flex-col leading-none">
          <span
            className={cn(
              'text-base font-bold tracking-tight',
              dark ? 'text-white' : 'text-primary',
            )}
          >
            TraceMind
          </span>
          <span
            className={cn(
              'mt-0.5 text-[10px] font-semibold uppercase tracking-widest',
              dark ? 'text-white/80' : 'text-muted',
            )}
          >
            Field Ops
          </span>
        </div>
      ) : null}
    </Link>
  );
}
