import * as React from 'react';
import { Button } from './button';
import { EmptyState } from './states';
import { Skeleton } from './skeleton';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  className?: string;
  headerClassName?: string;
  render: (row: T) => React.ReactNode;
}

export interface DataTablePagination {
  page: number;
  limit: number;
  total: number;
  onPageChange: (page: number) => void;
}

function alignmentClass(align: DataTableColumn<unknown>['align']): string {
  if (align === 'right') return 'text-right tabular-nums';
  if (align === 'center') return 'text-center';
  return 'text-left';
}

export function DataTable<T>({
  columns,
  data,
  rowKey,
  isLoading = false,
  emptyTitle = 'No records found',
  emptyDescription = 'Records created or synced for your organization will appear here.',
  onRowClick,
  pagination,
}: {
  columns: DataTableColumn<T>[];
  data: T[];
  rowKey: (row: T) => string;
  isLoading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  onRowClick?: (row: T) => void;
  pagination?: DataTablePagination;
}) {
  if (isLoading) {
    return (
      <div className="min-w-0 space-y-2 rounded-xl border border-border bg-surface p-4">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
    );
  }

  if (data.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  const totalPages = pagination ? Math.max(1, Math.ceil(pagination.total / pagination.limit)) : 1;

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface shadow-[var(--tm-shadow-sm)]">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-border bg-surface-subtle/70 text-xs font-semibold uppercase tracking-wider text-muted">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`px-4 py-3 ${alignmentClass(col.align)} ${col.headerClassName ?? col.className ?? ''}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={
                  onRowClick
                    ? (event) => {
                        const target = event.target as HTMLElement | null;
                        if (target?.closest('button, a, input, select, textarea, [role="button"]')) {
                          return;
                        }
                        onRowClick(row);
                      }
                    : undefined
                }
                className={`transition-colors hover:bg-primary-tint/50 ${onRowClick ? 'cursor-pointer' : ''}`}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-4 py-3 text-foreground ${alignmentClass(col.align)} ${col.className ?? ''}`}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pagination && pagination.total > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface-subtle/40 px-4 py-2.5 text-xs text-muted">
          <span className="tabular-nums">
            Page {pagination.page} of {totalPages} ({pagination.total.toLocaleString('en-US')} total)
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pagination.page <= 1}
              onClick={() => pagination.onPageChange(pagination.page - 1)}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pagination.page >= totalPages}
              onClick={() => pagination.onPageChange(pagination.page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
