import { GeofencingService } from './geofencing.module';

describe('GeofencingService', () => {
  const geofencingService = new GeofencingService();

  it('marks location within site radius as inside geofence', () => {
    const result = geofencingService.evaluateGeofence({
      siteLat: 19.0653,
      siteLng: 72.8681,
      siteRadiusM: 150,
      defaultRadiusM: 150,
      actualLat: 19.0655,
      actualLng: 72.8682,
    });

    expect(result.isWithinGeofence).toBe(true);
    expect(result.distanceFromSiteM).not.toBeNull();
    expect(result.distanceFromSiteM!).toBeLessThan(150);
  });

  it('marks location outside site radius as outside geofence', () => {
    const result = geofencingService.evaluateGeofence({
      siteLat: 19.0653,
      siteLng: 72.8681,
      siteRadiusM: 150,
      defaultRadiusM: 150,
      actualLat: 19.0753,
      actualLng: 72.8781,
    });

    expect(result.isWithinGeofence).toBe(false);
    expect(result.distanceFromSiteM!).toBeGreaterThan(150);
  });

  it('returns null distance and false geofence when customer has no coordinates', () => {
    const result = geofencingService.evaluateGeofence({
      siteLat: null,
      siteLng: null,
      siteRadiusM: null,
      defaultRadiusM: 150,
      actualLat: 19.0653,
      actualLng: 72.8681,
    });

    expect(result.distanceFromSiteM).toBeNull();
    expect(result.isWithinGeofence).toBe(false);
    expect(result.effectiveRadiusM).toBe(150);
  });
});
