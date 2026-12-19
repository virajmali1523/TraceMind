'use client';

import * as React from 'react';
import { Map as MapLibreMap, Marker, NavigationControl, Popup } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapPin } from 'lucide-react';
import { MapSkeleton } from '@/components/ui/skeleton-presets';
import { WEB_ENV } from '@/config/env';

export function SiteMapPreview({
  latitude,
  longitude,
  label,
  geofenceRadiusM,
}: {
  latitude: number;
  longitude: number;
  label: string;
  geofenceRadiusM: number;
}) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [mapLoaded, setMapLoaded] = React.useState(false);
  const [mapError, setMapError] = React.useState(false);

  React.useEffect(() => {
    if (!containerRef.current) return;

    let map: MapLibreMap | null = null;
    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: WEB_ENV.mapStyleUrl,
        center: [longitude, latitude],
        zoom: 14,
      });

      map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

      new Marker({ color: '#98272A' })
        .setLngLat([longitude, latitude])
        .setPopup(new Popup({ offset: 18 }).setText(`${label} (${geofenceRadiusM}m)`))
        .addTo(map);

      map.on('load', () => {
        setMapLoaded(true);
      });

      map.on('error', () => {
        setMapError(true);
      });
    } catch {
      queueMicrotask(() => setMapError(true));
    }

    return () => {
      map?.remove();
    };
  }, [latitude, longitude, label, geofenceRadiusM]);

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface-subtle">
      <div className="flex items-center justify-between border-b border-border bg-surface px-3 py-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
          <MapPin className="h-3.5 w-3.5 text-secondary" />
          {latitude.toFixed(5)}, {longitude.toFixed(5)}
        </span>
        <span className="text-muted">Geofence: {geofenceRadiusM}m</span>
      </div>
      {mapError ? (
        <div className="flex h-48 flex-col items-center justify-center p-4 text-center text-xs text-muted">
          <MapPin className="mb-1.5 h-5 w-5 text-secondary" />
          Map tiles unavailable offline. Coordinates stored in PostGIS ({latitude.toFixed(4)},{' '}
          {longitude.toFixed(4)}).
        </div>
      ) : (
        <div className="relative h-52 w-full">
          {!mapLoaded ? (
            <div className="absolute inset-0 z-10">
              <MapSkeleton heightClass="h-52" />
            </div>
          ) : null}
          <div ref={containerRef} className="h-52 w-full" aria-label={`Map for ${label}`} />
        </div>
      )}
    </div>
  );
}
