import { createCustomerSchema, type CreateCustomerInput } from '@tracemind/validation';
import type { CustomerDetailRecord, CustomerRecord } from '@/services/operations.service';

export interface CustomerFormValues {
  name: string;
  companyName: string;
  email: string;
  phone: string;
  addressLine1: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  latitude: string;
  longitude: string;
  geofenceRadiusM: string;
  notes: string;
}

export const EMPTY_CUSTOMER_FORM: CustomerFormValues = {
  name: '',
  companyName: '',
  email: '',
  phone: '',
  addressLine1: '',
  city: '',
  state: '',
  postalCode: '',
  country: '',
  latitude: '',
  longitude: '',
  geofenceRadiusM: '150',
  notes: '',
};

export type CustomerFormErrors = Partial<Record<keyof CustomerFormValues, string>>;

export function hasCustomerCoordinates<
  T extends Pick<CustomerRecord, 'latitude' | 'longitude'>,
>(customer?: T | null): customer is T & { latitude: number; longitude: number } {
  if (!customer) return false;
  return (
    typeof customer.latitude === 'number' &&
    Number.isFinite(customer.latitude) &&
    typeof customer.longitude === 'number' &&
    Number.isFinite(customer.longitude)
  );
}

export function formatCustomerAddress(
  customer?: Pick<
    CustomerRecord,
    'addressLine1' | 'city' | 'state' | 'postalCode' | 'country'
  > | null,
): string | null {
  if (!customer) return null;
  const parts = [
    customer.addressLine1?.trim(),
    customer.city?.trim(),
    customer.state?.trim(),
    customer.postalCode?.trim(),
    customer.country?.trim(),
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(', ') : null;
}

export function formatCustomerLocality(
  customer?: Pick<CustomerRecord, 'addressLine1' | 'city' | 'state'> | null,
): string {
  if (!customer) return 'No address recorded';
  const parts = [
    customer.addressLine1?.trim(),
    customer.city?.trim(),
    customer.state?.trim(),
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(', ') : 'No address recorded';
}

export function customerRecordToFormValues(customer: CustomerRecord): CustomerFormValues {
  return {
    name: customer.name,
    companyName: customer.companyName ?? '',
    email: customer.email ?? '',
    phone: customer.phone ?? '',
    addressLine1: customer.addressLine1 ?? '',
    city: customer.city ?? '',
    state: customer.state ?? '',
    postalCode: customer.postalCode ?? '',
    country: customer.country ?? '',
    latitude:
      typeof customer.latitude === 'number' && Number.isFinite(customer.latitude)
        ? String(customer.latitude)
        : '',
    longitude:
      typeof customer.longitude === 'number' && Number.isFinite(customer.longitude)
        ? String(customer.longitude)
        : '',
    geofenceRadiusM: String(customer.geofenceRadiusM ?? 150),
    notes: customer.notes ?? '',
  };
}

function optionalTrimmed(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function validateAndBuildCustomerPayload(
  values: CustomerFormValues,
): { payload?: CreateCustomerInput; errors: CustomerFormErrors } {
  const errors: CustomerFormErrors = {};

  const latTrimmed = values.latitude.trim();
  const lngTrimmed = values.longitude.trim();
  const hasLat = latTrimmed.length > 0;
  const hasLng = lngTrimmed.length > 0;

  if (hasLat !== hasLng) {
    if (!hasLat) {
      errors.latitude = 'Provide both latitude and longitude together, or leave both blank';
    }
    if (!hasLng) {
      errors.longitude = 'Provide both latitude and longitude together, or leave both blank';
    }
  }

  let parsedLat: number | undefined;
  let parsedLng: number | undefined;
  if (hasLat && hasLng) {
    parsedLat = Number(latTrimmed);
    parsedLng = Number(lngTrimmed);
    if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
      errors.latitude = 'Latitude must be between -90 and 90';
    }
    if (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180) {
      errors.longitude = 'Longitude must be between -180 and 180';
    }
  }

  const radiusNum = Number(values.geofenceRadiusM.trim() || '150');
  if (!Number.isInteger(radiusNum) || radiusNum < 25 || radiusNum > 5000) {
    errors.geofenceRadiusM = 'Geofence radius must be a whole number between 25m and 5,000m';
  }

  const candidate: Record<string, unknown> = {
    name: values.name.trim(),
    companyName: optionalTrimmed(values.companyName),
    email: optionalTrimmed(values.email)?.toLowerCase(),
    phone: optionalTrimmed(values.phone),
    addressLine1: optionalTrimmed(values.addressLine1),
    city: optionalTrimmed(values.city),
    state: optionalTrimmed(values.state),
    postalCode: optionalTrimmed(values.postalCode),
    country: optionalTrimmed(values.country),
    geofenceRadiusM: Number.isInteger(radiusNum) ? radiusNum : 150,
    notes: optionalTrimmed(values.notes),
  };

  if (parsedLat !== undefined && parsedLng !== undefined && Number.isFinite(parsedLat) && Number.isFinite(parsedLng)) {
    candidate.latitude = parsedLat;
    candidate.longitude = parsedLng;
  }

  const parsed = createCustomerSchema.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof CustomerFormValues | undefined;
      if (key && !errors[key]) {
        errors[key] = issue.message;
      }
    }
  }

  if (Object.keys(errors).length > 0 || !parsed.success) {
    return { errors };
  }

  return { payload: parsed.data, errors: {} };
}

export function buildCustomerUpdatePayload(
  values: CustomerFormValues,
  original: CustomerRecord,
): { payload?: Partial<CreateCustomerInput>; errors: CustomerFormErrors } {
  const { payload, errors } = validateAndBuildCustomerPayload(values);
  if (!payload || Object.keys(errors).length > 0) {
    return { errors };
  }

  // Send explicit fields when updating; omit undefined lat/lng so untouched coordinates remain intact in PostGIS
  const updatePayload: Record<string, unknown> = {
    name: payload.name,
    companyName: payload.companyName ?? '',
    email: values.email.trim() ? payload.email : undefined,
    phone: payload.phone ?? '',
    addressLine1: payload.addressLine1 ?? '',
    city: payload.city ?? '',
    state: payload.state ?? '',
    postalCode: payload.postalCode ?? '',
    country: payload.country ?? '',
    geofenceRadiusM: payload.geofenceRadiusM,
    notes: payload.notes ?? '',
  };

  if (payload.latitude !== undefined && payload.longitude !== undefined) {
    updatePayload.latitude = payload.latitude;
    updatePayload.longitude = payload.longitude;
  } else if (hasCustomerCoordinates(original)) {
    // Backend UpdateCustomerDto ignores undefined lat/lng, preserving existing coordinates safely
  }

  return {
    payload: updatePayload as Partial<CreateCustomerInput>,
    errors: {},
  };
}

export interface CustomerRelationshipSummary {
  recentAssignmentCount: number;
  activeAssignmentCount: number;
  recentVisitCount: number;
  verifiedVisitCount: number;
  lastVisitAt: string | null;
}

export function summarizeCustomerRelationships(
  detail: Pick<CustomerDetailRecord, 'assignments' | 'visits'>,
): CustomerRelationshipSummary {
  const activeAssignmentCount = detail.assignments.filter(
    (a) => a.status === 'PENDING' || a.status === 'ASSIGNED' || a.status === 'IN_PROGRESS',
  ).length;
  const verifiedVisitCount = detail.visits.filter((v) => v.verificationStatus === 'VERIFIED').length;
  const lastVisitAt = detail.visits.reduce<string | null>((latest, v) => {
    if (!v.checkedInAt) return latest;
    if (!latest) return v.checkedInAt;
    return new Date(v.checkedInAt).getTime() > new Date(latest).getTime() ? v.checkedInAt : latest;
  }, null);

  return {
    recentAssignmentCount: detail.assignments.length,
    activeAssignmentCount,
    recentVisitCount: detail.visits.length,
    verifiedVisitCount,
    lastVisitAt,
  };
}
