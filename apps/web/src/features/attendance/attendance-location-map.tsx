'use client';

import * as React from 'react';
import { LngLatBounds, Map as MapLibreMap, Marker, NavigationControl, Popup } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapPin } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { MapSkeleton } from '@/components/ui/skeleton-presets';
import { WEB_ENV } from '@/config/env';
import { hasValidCoordinatePair } from './attendance-helpers';

export interface AttendanceCoordinatePoint {
  lat: number;
  lng: number;
  accuracyM?: number | null;
  timeLabel?: string;
}

export function AttendanceLocationMap({
  punchIn,
  punchOut,
}: {
  punchIn?: AttendanceCoordinatePoint | null;
  punchOut?: AttendanceCoordinatePoint | null;
}) {
  const validIn = punchIn && hasValidCoordinatePair(punchIn.lat, punchIn.lng) ? punchIn : null;
  const validOut = punchOut && hasValidCoordinatePair(punchOut.lat, punchOut.lng) ? punchOut : null;

  const containerRef = React.useRef<HTMLDivElement>(null);
  const [mapLoaded, setMapLoaded] = React.useState(false);
  const [mapError, setMapError] = React.useState(false);

  React.useEffect(() => {
    if (!containerRef.current || (!validIn && !validOut)) return;

    let map: MapLibreMap | null = null;
    try {
      const primary = validIn ?? validOut!;
      map = new MapLibreMap({
        container: containerRef.current,
        style: WEB_ENV.mapStyleUrl,
        center: [primary.lng, primary.lat],
        zoom: 14,
      });

      map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

      if (validIn) {
        new Marker({ color: '#98272A' })
          .setLngLat([validIn.lng, validIn.lat])
          .setPopup(
            new Popup({ offset: 18 }).setText(
              `Punch-In${validIn.timeLabel ? ` (${validIn.timeLabel})` : ''}${
                validIn.accuracyM != null ? ` · ±${Math.round(validIn.accuracyM)}m` : ''
              }`,
            ),
          )
          .addTo(map);
      }

      if (validOut) {
        new Marker({ color: '#334155' })
          .setLngLat([validOut.lng, validOut.lat])
          .setPopup(
            new Popup({ offset: 18 }).setText(
              `Punch-Out${validOut.timeLabel ? ` (${validOut.timeLabel})` : ''}${
                validOut.accuracyM != null ? ` · ±${Math.round(validOut.accuracyM)}m` : ''
              }`,
            ),
          )
          .addTo(map);
      }

      if (
        validIn &&
        validOut &&
        (Math.abs(validIn.lat - validOut.lat) > 0.0005 ||
          Math.abs(validIn.lng - validOut.lng) > 0.0005)
      ) {
        const bounds = new LngLatBounds(
          [Math.min(validIn.lng, validOut.lng), Math.min(validIn.lat, validOut.lat)],
          [Math.max(validIn.lng, validOut.lng), Math.max(validIn.lat, validOut.lat)],
        );
        map.fitBounds(bounds, { padding: 48, maxZoom: 15, duration: 0 });
      }

      map.on('load', () => setMapLoaded(true));
      map.on('error', () => setMapError(true));
    } catch {
      queueMicrotask(() => setMapError(true));
    }

    return () => {
      map?.remove();
    };
  }, [validIn, validOut]);

  if (!validIn && !validOut) {
    return (
      <div
        data-testid="attendance-missing-location-state"
        className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-subtle/50 p-5 text-center"
      >
        <MapPin className="mb-1.5 h-5 w-5 text-muted" aria-hidden="true" />
        <p className="text-sm font-medium text-foreground">Location Not Recorded</p>
        <p className="mt-0.5 max-w-sm text-xs text-muted">
          No punch-in or punch-out coordinates were stored for this attendance record.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface-subtle">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {validIn ? (
            <Badge variant="outline" className="gap-1.5 font-mono text-[11px]">
              <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
              In: {validIn.lat.toFixed(4)}, {validIn.lng.toFixed(4)}
            </Badge>
          ) : null}
          {validOut ? (
            <Badge variant="neutral" className="gap-1.5 font-mono text-[11px]">
              <span className="h-2 w-2 rounded-full bg-secondary" aria-hidden="true" />
              Out: {validOut.lat.toFixed(4)}, {validOut.lng.toFixed(4)}
            </Badge>
          ) : null}
        </div>
        <span className="text-[11px] text-muted">Individual punch coordinates only</span>
      </div>

      {mapError ? (
        <div className="flex h-48 flex-col items-center justify-center p-4 text-center text-xs text-muted">
          <MapPin className="mb-1.5 h-5 w-5 text-secondary" aria-hidden="true" />
          Map tiles unavailable offline. Coordinates preserved in PostGIS.
        </div>
      ) : (
        <div className="relative h-52 w-full">
          {!mapLoaded ? (
            <div className="absolute inset-0 z-10">
              <MapSkeleton heightClass="h-52" />
            </div>
          ) : null}
          <div
            ref={containerRef}
            className="h-52 w-full"
            aria-label="Attendance punch-in and punch-out coordinate markers"
          />
        </div>
      )}
    </div>
  );
}
