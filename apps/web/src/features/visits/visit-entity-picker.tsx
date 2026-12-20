'use client';

import * as React from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface EntityPickerOption {
  value: string;
  label: string;
  hint?: string | null;
}

export function VisitEntityPicker({
  id,
  label,
  placeholder,
  searchPlaceholder,
  options,
  value,
  onChange,
  totalAvailable,
  isLoading,
  disabled,
}: {
  id: string;
  label: string;
  placeholder: string;
  searchPlaceholder: string;
  options: EntityPickerOption[];
  value: string;
  onChange: (nextValue: string) => void;
  totalAvailable?: number;
  isLoading?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const rootRef = React.useRef<HTMLDivElement>(null);

  const selected = React.useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.hint && opt.hint.toLowerCase().includes(q)),
    );
  }, [options, query]);

  React.useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const truncated =
    totalAvailable !== undefined && totalAvailable > options.length;

  return (
    <div ref={rootRef} className="relative">
      <div className="flex items-center gap-1">
        <button
          id={id}
          type="button"
          disabled={disabled}
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => setOpen((prev) => !prev)}
          className={cn(
            'flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 text-left text-sm transition-colors hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60',
            selected ? 'text-foreground' : 'text-muted',
          )}
        >
          <span className="truncate">{selected ? selected.label : placeholder}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
        </button>
        {value ? (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label={`Clear ${label}`}
            className="inline-flex h-10 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:bg-surface-subtle hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {open ? (
        <div
          role="listbox"
          aria-label={label}
          className="absolute left-0 right-0 z-40 mt-1.5 overflow-hidden rounded-xl border border-border bg-surface shadow-lg"
        >
          <div className="border-b border-border p-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                autoFocus
                className="h-8 w-full rounded-md border border-border bg-surface-subtle/50 pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto py-1">
            <button
              type="button"
              role="option"
              aria-selected={value === ''}
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
              className={cn(
                'flex w-full items-center justify-between px-3 py-1.5 text-left text-xs transition-colors hover:bg-surface-subtle',
                value === '' ? 'bg-primary-tint/50 font-medium text-primary' : 'text-foreground',
              )}
            >
              <span>{placeholder}</span>
              {value === '' ? <Check className="h-3.5 w-3.5 text-primary" /> : null}
            </button>

            {isLoading ? (
              <p className="px-3 py-2 text-xs text-muted">Loading options...</p>
            ) : filtered.length === 0 ? (
              <p className="px-3 py-2 text-xs text-muted">No matching results</p>
            ) : (
              filtered.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={value === opt.value}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors hover:bg-surface-subtle',
                    value === opt.value
                      ? 'bg-primary-tint/50 font-medium text-primary'
                      : 'text-foreground',
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{opt.label}</p>
                    {opt.hint ? (
                      <p className="truncate text-[11px] text-muted">{opt.hint}</p>
                    ) : null}
                  </div>
                  {value === opt.value ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  ) : null}
                </button>
              ))
            )}
          </div>

          {truncated ? (
            <div className="border-t border-border bg-surface-subtle/50 px-3 py-1.5 text-[11px] text-muted">
              Showing {options.length} of {totalAvailable} loaded entries. Use directory search for more.
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
