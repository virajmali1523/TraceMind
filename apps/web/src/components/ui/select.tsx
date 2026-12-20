'use client';

import * as React from 'react';
import { Check, ChevronDown, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface SelectProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  label?: string;
  error?: string;
  hint?: string;
  loading?: boolean;
  emptyLabel?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  triggerClassName?: string;
  'aria-label'?: string;
  'data-testid'?: string;
}

export function Select({
  id,
  name,
  value,
  onChange,
  options,
  placeholder = 'Select an option',
  label,
  error,
  hint,
  loading = false,
  emptyLabel = 'No options available',
  disabled = false,
  required = false,
  className,
  triggerClassName,
  'aria-label': ariaLabel,
  'data-testid': dataTestId,
}: SelectProps) {
  const generatedId = React.useId();
  const selectId = id ?? generatedId;
  const listboxId = `${selectId}-listbox`;
  const errorId = `${selectId}-error`;
  const hintId = `${selectId}-hint`;

  const [open, setOpen] = React.useState(false);
  const [highlightedIndex, setHighlightedIndex] = React.useState<number>(-1);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  const selectedOption = React.useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  );

  React.useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  function getInitialHighlightIndex() {
    const activeIndex = options.findIndex((opt) => opt.value === value && !opt.disabled);
    if (activeIndex >= 0) return activeIndex;
    return options.findIndex((opt) => !opt.disabled);
  }

  function openDropdown() {
    setHighlightedIndex(getInitialHighlightIndex());
    setOpen(true);
  }

  function findNextEnabledIndex(start: number, step: 1 | -1): number {
    if (options.length === 0) return -1;
    let idx = start;
    for (let i = 0; i < options.length; i += 1) {
      idx = (idx + step + options.length) % options.length;
      if (!options[idx]?.disabled) {
        return idx;
      }
    }
    return -1;
  }

  function handleSelect(option: SelectOption) {
    if (option.disabled) return;
    onChange(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function handleTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled || loading) return;

    switch (event.key) {
      case 'ArrowDown': {
        event.preventDefault();
        if (!open) {
          openDropdown();
        } else {
          setHighlightedIndex((prev) => findNextEnabledIndex(prev, 1));
        }
        break;
      }
      case 'ArrowUp': {
        event.preventDefault();
        if (!open) {
          openDropdown();
        } else {
          setHighlightedIndex((prev) => findNextEnabledIndex(prev < 0 ? 0 : prev, -1));
        }
        break;
      }
      case 'Home': {
        if (open) {
          event.preventDefault();
          setHighlightedIndex(options.findIndex((opt) => !opt.disabled));
        }
        break;
      }
      case 'End': {
        if (open) {
          event.preventDefault();
          const lastEnabled = [...options].reverse().findIndex((opt) => !opt.disabled);
          setHighlightedIndex(lastEnabled >= 0 ? options.length - 1 - lastEnabled : -1);
        }
        break;
      }
      case 'Enter':
      case ' ': {
        if (open) {
          event.preventDefault();
          const target = options[highlightedIndex];
          if (target && !target.disabled) {
            handleSelect(target);
          }
        }
        break;
      }
      case 'Escape': {
        if (open) {
          event.preventDefault();
          setOpen(false);
        }
        break;
      }
      case 'Tab': {
        setOpen(false);
        break;
      }
      default:
        break;
    }
  }

  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div ref={rootRef} className={cn('relative w-full min-w-0 space-y-1.5', className)}>
      {label ? (
        <label
          htmlFor={selectId}
          className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-foreground/85"
        >
          <span>{label}</span>
          {required ? (
            <span aria-hidden="true" className="text-danger-text">
              *
            </span>
          ) : null}
        </label>
      ) : null}

      {name ? <input type="hidden" name={name} value={value} /> : null}

      <button
        ref={triggerRef}
        id={selectId}
        type="button"
        role="combobox"
        data-testid={dataTestId}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel ?? (label ? undefined : placeholder)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        disabled={disabled || loading}
        onClick={() => {
          if (open) {
            setOpen(false);
          } else {
            openDropdown();
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          'flex h-10 w-full items-center justify-between gap-2 rounded-lg border bg-surface px-3 py-2 text-left text-sm transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-muted disabled:opacity-75',
          error
            ? 'border-danger focus-visible:border-danger focus-visible:ring-danger'
            : 'border-border-strong focus-visible:border-ring focus-visible:ring-ring',
          selectedOption ? 'text-foreground' : 'text-muted',
          triggerClassName,
        )}
      >
        <span className="min-w-0 flex-1 truncate">
          {loading ? 'Loading options...' : (selectedOption?.label ?? placeholder)}
        </span>
        {loading ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted" aria-hidden="true" />
        ) : (
          <ChevronDown
            className={cn(
              'h-4 w-4 shrink-0 text-muted transition-transform',
              open && 'rotate-180',
            )}
            aria-hidden="true"
          />
        )}
      </button>

      {open ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel ?? label ?? placeholder}
          className="absolute z-50 mt-1 max-h-64 w-full min-w-[12rem] overflow-y-auto rounded-xl border border-border-strong bg-surface p-1 shadow-[var(--tm-shadow-md)]"
        >
          {loading ? (
            <li className="px-3 py-2 text-xs text-muted">Loading options...</li>
          ) : options.length === 0 ? (
            <li className="px-3 py-2 text-xs text-muted">{emptyLabel}</li>
          ) : (
            options.map((option, idx) => {
              const isSelected = option.value === value;
              const isHighlighted = idx === highlightedIndex;
              return (
                <li
                  key={option.value}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={option.disabled || undefined}
                  onMouseEnter={() => {
                    if (!option.disabled) setHighlightedIndex(idx);
                  }}
                  onClick={() => handleSelect(option)}
                  className={cn(
                    'flex cursor-pointer items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors',
                    option.disabled && 'cursor-not-allowed opacity-50',
                    isHighlighted && !option.disabled && 'bg-surface-subtle',
                    isSelected && 'bg-primary-tint font-medium text-primary-hover',
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="whitespace-normal break-words">{option.label}</div>
                    {option.description ? (
                      <div className="mt-0.5 text-xs text-muted">{option.description}</div>
                    ) : null}
                  </div>
                  {isSelected ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  ) : null}
                </li>
              );
            })
          )}
        </ul>
      ) : null}

      {error ? (
        <p id={errorId} className="text-xs font-medium text-danger-text">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
