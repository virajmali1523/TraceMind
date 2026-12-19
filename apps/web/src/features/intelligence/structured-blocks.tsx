'use client';

import * as React from 'react';
import { AIStructuredBlock } from '@tracemind/shared-types';

export function StructuredBlocksView({ blocks }: { blocks?: AIStructuredBlock[] | null }) {
  if (!blocks || blocks.length === 0) return null;

  return (
    <div className="mt-3 space-y-3">
      {blocks.map((block, idx) => {
        if (block.type === 'kpi_summary') {
          return (
            <div
              key={`${block.title}-${idx}`}
              className="rounded-lg border border-border bg-surface-subtle/40 p-3"
            >
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                {block.title}
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {block.items.map((item, itemIdx) => (
                  <div
                    key={`${item.label}-${itemIdx}`}
                    className="rounded-md border border-border bg-surface px-2.5 py-2"
                  >
                    <p className="text-[11px] text-muted">{item.label}</p>
                    <p className="mt-0.5 text-sm font-semibold text-foreground">{item.value}</p>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        return (
          <div
            key={`${block.title}-${idx}`}
            className="overflow-x-auto rounded-lg border border-border bg-surface"
          >
            <div className="border-b border-border bg-surface-subtle px-3 py-2 text-xs font-semibold text-foreground">
              {block.title}
            </div>
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border text-muted">
                  {block.columns.map((col, cIdx) => (
                    <th key={cIdx} className="px-3 py-1.5 font-medium">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {block.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((val, vIdx) => (
                      <td key={vIdx} className="px-3 py-1.5 text-foreground">
                        {val}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
