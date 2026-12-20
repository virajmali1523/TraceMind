'use client';

import * as React from 'react';
import { Download, Eye, EyeOff, FileText, Image as ImageIcon, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { VisitEvidenceSkeleton } from '@/components/ui/skeleton-presets';
import { InlineErrorBanner } from '@/components/ui/states';
import { type VisitEvidenceMetadata, operationsService } from '@/services/operations.service';
import { formatBytes, formatVisitTime } from './visit-helpers';

interface EvidenceBlobEntry {
  url: string;
  mimeType: string;
}

export function VisitEvidencePanel({
  visitId,
  evidences,
  timezone = 'UTC',
}: {
  visitId: string;
  evidences: VisitEvidenceMetadata[];
  timezone?: string;
}) {
  const [expandedMap, setExpandedMap] = React.useState<Record<string, boolean>>({});
  const [blobMap, setBlobMap] = React.useState<Record<string, EvidenceBlobEntry>>({});
  const [loadingMap, setLoadingMap] = React.useState<Record<string, boolean>>({});
  const [downloadingMap, setDownloadingMap] = React.useState<Record<string, boolean>>({});
  const [errorMap, setErrorMap] = React.useState<Record<string, string | null>>({});

  const blobUrlsRef = React.useRef<Record<string, string>>({});
  const abortControllersRef = React.useRef<Record<string, AbortController>>({});

  React.useEffect(() => {
    const urls = blobUrlsRef.current;
    const controllers = abortControllersRef.current;
    return () => {
      Object.values(controllers).forEach((ctrl) => ctrl.abort());
      Object.values(urls).forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  React.useEffect(() => {
    // Reset preview state cleanly when switching visit IDs inside the drawer
    Object.values(abortControllersRef.current).forEach((ctrl) => ctrl.abort());
    abortControllersRef.current = {};
    Object.values(blobUrlsRef.current).forEach((url) => URL.revokeObjectURL(url));
    blobUrlsRef.current = {};
    setExpandedMap({});
    setBlobMap({});
    setLoadingMap({});
    setDownloadingMap({});
    setErrorMap({});
  }, [visitId]);

  const loadEvidenceBlob = async (ev: VisitEvidenceMetadata): Promise<EvidenceBlobEntry | null> => {
    if (blobMap[ev.id]) {
      return blobMap[ev.id]!;
    }
    abortControllersRef.current[ev.id]?.abort();
    const ctrl = new AbortController();
    abortControllersRef.current[ev.id] = ctrl;

    setLoadingMap((prev) => ({ ...prev, [ev.id]: true }));
    setErrorMap((prev) => ({ ...prev, [ev.id]: null }));

    try {
      const result = await operationsService.fetchVisitEvidenceBlob(visitId, ev.id, {
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) {
        URL.revokeObjectURL(result.url);
        return null;
      }
      const prevUrl = blobUrlsRef.current[ev.id];
      if (prevUrl) {
        URL.revokeObjectURL(prevUrl);
      }
      blobUrlsRef.current[ev.id] = result.url;
      const entry = { url: result.url, mimeType: result.mimeType || ev.mimeType };
      setBlobMap((prev) => ({ ...prev, [ev.id]: entry }));
      return entry;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return null;
      setErrorMap((prev) => ({
        ...prev,
        [ev.id]:
          err instanceof Error
            ? err.message
            : 'Unable to load evidence file securely.',
      }));
      return null;
    } finally {
      setLoadingMap((prev) => ({ ...prev, [ev.id]: false }));
    }
  };

  const handleTogglePreview = async (ev: VisitEvidenceMetadata) => {
    const nextOpen = !expandedMap[ev.id];
    setExpandedMap((prev) => ({ ...prev, [ev.id]: nextOpen }));
    if (nextOpen && !blobMap[ev.id]) {
      await loadEvidenceBlob(ev);
    }
  };

  const handleDownload = async (ev: VisitEvidenceMetadata) => {
    setDownloadingMap((prev) => ({ ...prev, [ev.id]: true }));
    try {
      const entry = await loadEvidenceBlob(ev);
      if (!entry) return;
      const link = document.createElement('a');
      link.href = entry.url;
      link.download = ev.fileName || `visit-evidence-${ev.id}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } finally {
      setDownloadingMap((prev) => ({ ...prev, [ev.id]: false }));
    }
  };

  if (evidences.length === 0) {
    return (
      <div
        data-testid="visit-empty-evidence-state"
        className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-subtle/40 p-5 text-center"
      >
        <ImageIcon className="mb-1.5 h-5 w-5 text-muted" aria-hidden="true" />
        <p className="text-sm font-medium text-foreground">No Evidence Uploaded</p>
        <p className="mt-0.5 max-w-sm text-xs text-muted">
          No field photos or supporting PDF documents were attached to this visit.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5" data-testid="visit-evidence-list">
      {evidences.map((ev) => {
        const isOpen = Boolean(expandedMap[ev.id]);
        const isLoading = Boolean(loadingMap[ev.id]);
        const isDownloading = Boolean(downloadingMap[ev.id]);
        const err = errorMap[ev.id];
        const blobEntry = blobMap[ev.id];
        const isImage = (blobEntry?.mimeType || ev.mimeType).startsWith('image/');
        const isPdf = (blobEntry?.mimeType || ev.mimeType) === 'application/pdf';

        return (
          <div
            key={ev.id}
            data-testid={`visit-evidence-item-${ev.id}`}
            className="overflow-hidden rounded-xl border border-border bg-surface"
          >
            <div className="flex flex-wrap items-start justify-between gap-2 p-3">
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-secondary">
                  {ev.mimeType === 'application/pdf' ? (
                    <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
                  ) : (
                    <ImageIcon className="h-4 w-4 text-primary" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{ev.fileName}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                    <Badge variant="neutral" className="text-[11px]">
                      {ev.mimeType}
                    </Badge>
                    <span className="tabular-nums">{formatBytes(ev.fileSizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      Captured {formatVisitTime(ev.capturedAt || ev.createdAt, timezone, true)}
                    </span>
                  </div>
                  {ev.caption ? (
                    <p className="mt-1 text-xs text-secondary">{ev.caption}</p>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleTogglePreview(ev)}
                  aria-expanded={isOpen}
                >
                  {isOpen ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Hide Preview
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Preview
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleDownload(ev)}
                  isLoading={isDownloading}
                  aria-label={`Download ${ev.fileName}`}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download
                </Button>
              </div>
            </div>

            {isOpen ? (
              <div className="border-t border-border bg-surface-subtle/40 p-3">
                {isLoading ? (
                  <VisitEvidenceSkeleton />
                ) : err ? (
                  <InlineErrorBanner
                    message={err}
                    onRetry={() => void loadEvidenceBlob(ev)}
                  />
                ) : blobEntry ? (
                  isImage ? (
                    <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-surface p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={blobEntry.url}
                        alt={ev.caption || ev.fileName}
                        className="max-h-72 w-auto max-w-full rounded object-contain"
                      />
                    </div>
                  ) : isPdf ? (
                    <div className="space-y-2">
                      <iframe
                        src={blobEntry.url}
                        title={ev.fileName}
                        className="h-64 w-full rounded-lg border border-border bg-surface"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                        <span>PDF preview rendered via authenticated stream.</span>
                        <div className="flex items-center gap-2">
                          <a
                            href={blobEntry.url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-primary underline-offset-4 hover:underline"
                          >
                            Open PDF in Tab
                          </a>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void handleDownload(ev)}
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            Download PDF
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface p-3 text-xs text-secondary">
                      <span>Inline preview unavailable for {blobEntry.mimeType}.</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleDownload(ev)}
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Download File
                      </Button>
                    </div>
                  )
                ) : (
                  <div className="flex items-center justify-between text-xs text-muted">
                    <span>Click Retry to load evidence preview.</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => void loadEvidenceBlob(ev)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry
                    </Button>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
