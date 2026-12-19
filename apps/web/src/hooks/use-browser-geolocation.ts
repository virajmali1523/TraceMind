'use client';

import * as React from 'react';

export type GeolocationCaptureStatus = 'idle' | 'acquiring' | 'captured' | 'error';

export type GeolocationErrorCode =
  | 'UNSUPPORTED_BROWSER'
  | 'INSECURE_CONTEXT'
  | 'PERMISSION_DENIED'
  | 'POSITION_UNAVAILABLE'
  | 'TIMEOUT'
  | 'INVALID_COORDINATES';

export interface GeolocationCaptureError {
  code: GeolocationErrorCode;
  message: string;
}

export interface CapturedBrowserLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
  positionTimestamp: string | null;
}

export interface UseBrowserGeolocationOptions {
  timeoutMs?: number;
  enableHighAccuracy?: boolean;
}

function isLocalhostHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

function validateCoordinates(
  lat: unknown,
  lng: unknown,
  accuracy: unknown,
): { valid: true; latitude: number; longitude: number; accuracy: number } | { valid: false } {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    typeof accuracy !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    !Number.isFinite(accuracy)
  ) {
    return { valid: false };
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180 || accuracy < 0) {
    return { valid: false };
  }
  return { valid: true, latitude: lat, longitude: lng, accuracy };
}

function mapPositionError(err: GeolocationPositionError): GeolocationCaptureError {
  if (err.code === 1) {
    return {
      code: 'PERMISSION_DENIED',
      message:
        'Location permission was denied. Enable browser location access for TraceMind and retry Punch In / Punch Out.',
    };
  }
  if (err.code === 2) {
    return {
      code: 'POSITION_UNAVAILABLE',
      message:
        'Unable to determine your current position from the device or network. Check location services and try again.',
    };
  }
  if (err.code === 3) {
    return {
      code: 'TIMEOUT',
      message:
        'Location request timed out before a fresh reading arrived. Please retry from an open connection.',
    };
  }
  return {
    code: 'POSITION_UNAVAILABLE',
    message: err.message || 'Location could not be retrieved. Please retry.',
  };
}

/**
 * On-demand single-shot browser geolocation utility using `navigator.geolocation.getCurrentPosition`.
 * Requests position only when explicitly invoked (`captureLocation`); never starts `watchPosition`.
 */
export function useBrowserGeolocation(options: UseBrowserGeolocationOptions = {}) {
  const timeoutMs = options.timeoutMs ?? 12_000;
  const enableHighAccuracy = options.enableHighAccuracy ?? true;

  const [status, setStatus] = React.useState<GeolocationCaptureStatus>('idle');
  const [error, setError] = React.useState<GeolocationCaptureError | null>(null);
  const [lastCaptured, setLastCaptured] = React.useState<CapturedBrowserLocation | null>(null);

  const clearError = React.useCallback(() => {
    setError(null);
    setStatus((prev) => (prev === 'error' ? 'idle' : prev));
  }, []);

  const captureLocation = React.useCallback((): Promise<CapturedBrowserLocation> => {
    return new Promise((resolve, reject) => {
      if (typeof window === 'undefined' || typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        const err: GeolocationCaptureError = {
          code: 'UNSUPPORTED_BROWSER',
          message: 'This browser does not support geolocation, which is required to record attendance.',
        };
        setStatus('error');
        setError(err);
        reject(err);
        return;
      }

      if (!window.isSecureContext && !isLocalhostHostname(window.location.hostname)) {
        const err: GeolocationCaptureError = {
          code: 'INSECURE_CONTEXT',
          message:
            'Browser geolocation requires a secure HTTPS context. Open TraceMind over HTTPS to record attendance.',
        };
        setStatus('error');
        setError(err);
        reject(err);
        return;
      }

      setStatus('acquiring');
      setError(null);

      navigator.geolocation.getCurrentPosition(
        (position) => {
          const check = validateCoordinates(
            position.coords?.latitude,
            position.coords?.longitude,
            position.coords?.accuracy,
          );
          if (!check.valid) {
            const invalidErr: GeolocationCaptureError = {
              code: 'INVALID_COORDINATES',
              message:
                'Browser returned invalid coordinates or missing accuracy. Please retry capturing your location.',
            };
            setStatus('error');
            setError(invalidErr);
            reject(invalidErr);
            return;
          }

          const tsMs = position.timestamp;
          const captured: CapturedBrowserLocation = {
            latitude: check.latitude,
            longitude: check.longitude,
            accuracy: Math.round(check.accuracy * 10) / 10,
            positionTimestamp:
              typeof tsMs === 'number' && Number.isFinite(tsMs) && tsMs > 0
                ? new Date(tsMs).toISOString()
                : null,
          };
          setLastCaptured(captured);
          setStatus('captured');
          setError(null);
          resolve(captured);
        },
        (geoErr) => {
          const mapped = mapPositionError(geoErr);
          setStatus('error');
          setError(mapped);
          reject(mapped);
        },
        {
          enableHighAccuracy,
          timeout: timeoutMs,
          maximumAge: 0,
        },
      );
    });
  }, [enableHighAccuracy, timeoutMs]);

  return {
    status,
    error,
    lastCaptured,
    isAcquiring: status === 'acquiring',
    captureLocation,
    clearError,
  };
}
