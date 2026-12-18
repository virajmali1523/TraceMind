import { Injectable, Module } from '@nestjs/common';

export interface GeofenceEvaluationResult {
  distanceFromSiteM: number | null;
  effectiveRadiusM: number;
  isWithinGeofence: boolean;
}

@Injectable()
export class GeofencingService {
  calculateDistanceMeters(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number {
    const earthRadiusM = 6371000;
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * earthRadiusM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  evaluateGeofence(params: {
    siteLat: number | null;
    siteLng: number | null;
    siteRadiusM: number | null;
    defaultRadiusM: number;
    actualLat: number;
    actualLng: number;
  }): GeofenceEvaluationResult {
    const effectiveRadiusM = params.siteRadiusM ?? params.defaultRadiusM;
    if (params.siteLat === null || params.siteLng === null) {
      return {
        distanceFromSiteM: null,
        effectiveRadiusM,
        isWithinGeofence: false,
      };
    }

    const distance = this.calculateDistanceMeters(
      params.siteLat,
      params.siteLng,
      params.actualLat,
      params.actualLng,
    );
    const roundedDistance = Math.round(distance * 100) / 100;

    return {
      distanceFromSiteM: roundedDistance,
      effectiveRadiusM,
      isWithinGeofence: roundedDistance <= effectiveRadiusM,
    };
  }
}

@Module({
  providers: [GeofencingService],
  exports: [GeofencingService],
})
export class GeofencingModule {}
