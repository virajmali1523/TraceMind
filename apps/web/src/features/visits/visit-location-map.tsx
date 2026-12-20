'use client';

import * as React from 'react';
import { LngLatBounds, Map as MapLibreMap, Marker, NavigationControl, Popup } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapPin } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { MapSkeleton } from '@/components/ui/skeleton-presets';
import { WEB_ENV } from '@/config/env';
import { hasValidCoordinatePair } from './visit-helpers';

export interface VisitCoordinatePoint {
  lat?: number | null;
  lng?: number | null;
  label?: string;
}

export function VisitLocationMap({
  customerSite,
  checkIn,
  checkOut,
  geofenceRadiusM,
}: {
  customerSite?: VisitCoordinatePoint | null;
  checkIn?: VisitCoordinatePoint | null;
  checkOut?: VisitCoordinatePoint | null;
  geofenceRadiusM?: number;
}) {
  const siteLat = customerSite?.lat;
  const siteLng = customerSite?.lng;
  const siteLabel = customerSite?.label ?? 'Customer Site';
  const checkInLat = checkIn?.lat;
  const checkInLng = checkIn?.lng;
  const checkInLabel = checkIn?.label ?? 'Check-In';
  const checkOutLat = checkOut?.lat;
  const checkOutLng = checkOut?.lng;
  const checkOutLabel = checkOut?.label ?? 'Check-Out';

  const sitePoint = React.useMemo(
    () =>
      hasValidCoordinatePair(siteLat, siteLng)
        ? { lat: siteLat!, lng: siteLng!, label: siteLabel }
        : null,
    [siteLat, siteLng, siteLabel],
  );
  const checkInPoint = React.useMemo(
    () =>
      hasValidCoordinatePair(checkInLat, checkInLng)
        ? { lat: checkInLat!, lng: checkInLng!, label: checkInLabel }
        : null,
    [checkInLat, checkInLng, checkInLabel],
  );
  const checkOutPoint = React.useMemo(
    () =>
      hasValidCoordinatePair(checkOutLat, checkOutLng)
        ? { lat: checkOutLat!, lng: checkOutLng!, label: checkOutLabel }
        : null,
    [checkOutLat, checkOutLng, checkOutLabel],
  );

  const containerRef = React.useRef<HTMLDivElement>(null);
  const [mapLoaded, setMapLoaded] = React.useState(false);
  const [mapError, setMapError] = React.useState(false);

  const points = React.useMemo(
    () =>
      [sitePoint, checkInPoint, checkOutPoint].filter(
        (p): p is NonNullable<typeof p> => Boolean(p),
      ),
    [sitePoint, checkInPoint, checkOutPoint],
  );

  React.useEffect(() => {
    if (!containerRef.current || points.length === 0) return;

    let map: MapLibreMap | null = null;
    try {
      const primary = checkInPoint ?? sitePoint ?? checkOutPoint!;
      map = new MapLibreMap({
        container: containerRef.current,
        style: WEB_ENV.mapStyleUrl,
        center: [primary.lng, primary.lat],
        zoom: 14,
      });

      map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

      if (sitePoint) {
        new Marker({ color: '#1D4ED8' })
          .setLngLat([sitePoint.lng, sitePoint.lat])
          .setPopup(
            new Popup({ offset: 18 }).setText(
              `${sitePoint.label}${geofenceRadiusM ? ` (${geofenceRadiusM}m geofence)` : ''}`,
            ),
          )
          .addTo(map);
      }

      if (checkInPoint) {
        new Marker({ color: '#98272A' })
          .setLngLat([checkInPoint.lng, checkInPoint.lat])
          .setPopup(new Popup({ offset: 18 }).setText(checkInPoint.label))
          .addTo(map);
      }

      if (checkOutPoint) {
        new Marker({ color: '#334155' })
          .setLngLat([checkOutPoint.lng, checkOutPoint.lat])
          .setPopup(new Popup({ offset: 18 }).setText(checkOutPoint.label))
          .addTo(map);
      }

      if (points.length >= 2) {
        const lngs = points.map((p) => p.lng);
        const lats = points.map((p) => p.lat);
        const spanLng = Math.max(...lngs) - Math.min(...lngs);
        const spanLat = Math.max(...lats) - Math.min(...lats);
        if (spanLng > 0.0005 || spanLat > 0.0005) {
          const bounds = new LngLatBounds(
            [Math.min(...lngs), Math.min(...lats)],
            [Math.max(...lngs), Math.max(...lats)],
          );
          map.fitBounds(bounds, { padding: 48, maxZoom: 15, duration: 0 });
        }
      }

      map.on('load', () => setMapLoaded(true));
      map.on('error', () => setMapError(true));
    } catch {
      queueMicrotask(() => setMapError(true));
    }

    return () => {
      map?.remove();
    };
  }, [points, sitePoint, checkInPoint, checkOutPoint, geofenceRadiusM]);

  if (points.length === 0) {
    return (
      <div
        data-testid="visit-missing-location-state"
        className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-subtle/50 p-5 text-center"
      >
        <MapPin className="mb-1.5 h-5 w-5 text-muted" aria-hidden="true" />
        <p className="text-sm font-medium text-foreground">Location Not Recorded</p>
        <p className="mt-0.5 max-w-sm text-xs text-muted">
          No customer site, check-in, or check-out coordinates are recorded for this visit.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface-subtle">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {sitePoint ? (
            <Badge variant="outline" className="gap-1.5 font-mono text-[11px]">
              <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true" />
              Site: {sitePoint.lat.toFixed(4)}, {sitePoint.lng.toFixed(4)}
            </Badge>
          ) : null}
          {checkInPoint ? (
            <Badge variant="outline" className="gap-1.5 font-mono text-[11px]">
              <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
              In: {checkInPoint.lat.toFixed(4)}, {checkInPoint.lng.toFixed(4)}
            </Badge>
          ) : null}
          {checkOutPoint ? (
            <Badge variant="neutral" className="gap-1.5 font-mono text-[11px]">
              <span className="h-2 w-2 rounded-full bg-secondary" aria-hidden="true" />
              Out: {checkOutPoint.lat.toFixed(4)}, {checkOutPoint.lng.toFixed(4)}
            </Badge>
          ) : null}
        </div>
        <span className="text-[11px] text-muted">
          Individual visit markers only (no route reconstruction)
        </span>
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
            aria-label="Customer site, check-in, and check-out coordinate markers"
          />
        </div>
      )}
    </div>
  );
}
