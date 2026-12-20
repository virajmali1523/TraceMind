'use client';

import * as React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, MapPin } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { InlineErrorBanner } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import {
  buildCustomerUpdatePayload,
  customerRecordToFormValues,
  EMPTY_CUSTOMER_FORM,
  validateAndBuildCustomerPayload,
  type CustomerFormErrors,
  type CustomerFormValues,
} from './customer-helpers';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import { type CustomerRecord, operationsService } from '@/services/operations.service';

export function CustomerFormModal({
  open,
  editingCustomer,
  onClose,
  onSaved,
}: {
  open: boolean;
  editingCustomer: CustomerRecord | null;
  onClose: () => void;
  onSaved?: (saved: CustomerRecord) => void;
}) {
  const { user } = useAuth();
  const initialSnapshot = React.useMemo(
    () => (editingCustomer ? customerRecordToFormValues(editingCustomer) : EMPTY_CUSTOMER_FORM),
    [editingCustomer],
  );

  const formKey = `${user?.id ?? 'anon'}-${user?.organizationId ?? 'none'}-${editingCustomer?.id ?? 'create'}-${open ? 'open' : 'closed'}`;

  return (
    <CustomerFormModalInner
      key={formKey}
      open={open}
      editingCustomer={editingCustomer}
      initialSnapshot={initialSnapshot}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function CustomerFormModalInner({
  open,
  editingCustomer,
  initialSnapshot,
  onClose,
  onSaved,
}: {
  open: boolean;
  editingCustomer: CustomerRecord | null;
  initialSnapshot: CustomerFormValues;
  onClose: () => void;
  onSaved?: (saved: CustomerRecord) => void;
}) {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const isEditing = Boolean(editingCustomer);

  const [form, setForm] = React.useState<CustomerFormValues>(initialSnapshot);
  const [errors, setErrors] = React.useState<CustomerFormErrors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);

  const isDirty = React.useMemo(
    () => JSON.stringify(form) !== JSON.stringify(initialSnapshot),
    [form, initialSnapshot],
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editingCustomer) {
        const { payload, errors: validationErrors } = buildCustomerUpdatePayload(
          form,
          editingCustomer,
        );
        if (!payload || Object.keys(validationErrors).length > 0) {
          setErrors(validationErrors);
          throw new Error('VALIDATION_FAILED');
        }
        return operationsService.updateCustomer(editingCustomer.id, payload);
      }

      const { payload, errors: validationErrors } = validateAndBuildCustomerPayload(form);
      if (!payload || Object.keys(validationErrors).length > 0) {
        setErrors(validationErrors);
        throw new Error('VALIDATION_FAILED');
      }
      return operationsService.createCustomer(payload);
    },
    onSuccess: (saved) => {
      notify({
        tone: 'success',
        title: isEditing ? 'Customer updated' : 'Customer created',
        description: `${saved.name} was ${isEditing ? 'updated' : 'added'} in your organization directory.`,
      });
      setErrors({});
      setFormError(null);
      setConfirmDiscard(false);
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
      void queryClient.invalidateQueries({ queryKey: ['customer-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
      onSaved?.(saved);
      onClose();
    },
    onError: (err) => {
      if (err instanceof Error && err.message === 'VALIDATION_FAILED') {
        setFormError('Please review and fix the highlighted form fields before saving.');
        return;
      }
      const message =
        err instanceof ApiClientError ? err.message : 'Unable to save customer site.';
      setFormError(message);
      notify({
        tone: 'error',
        title: 'Save failed',
        description: message,
      });
    },
  });

  const handleFieldChange = <K extends keyof CustomerFormValues>(
    field: K,
    value: CustomerFormValues[K],
  ) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setConfirmDiscard(false);
    setFormError(null);
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const requestClose = () => {
    if (saveMutation.isPending) return;
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  };

  const renderFieldError = (id: string, message?: string) =>
    message ? (
      <p id={`${id}-error`} className="mt-1 flex items-center gap-1 text-xs text-danger-text">
        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </p>
    ) : null;

  return (
    <Modal
      open={open}
      onClose={requestClose}
      title={isEditing ? 'Edit Customer Site' : 'Add Customer Site'}
      description="Customer profiles are shared within your organization. Coordinates are persisted as PostGIS points for visit geofence checks."
    >
      <form
        noValidate
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (saveMutation.isPending) return;
          setFormError(null);
          saveMutation.mutate();
        }}
      >
        {isEditing && isDirty ? (
          <div className="flex items-center justify-between rounded-lg border border-warning/30 bg-warning-tint px-3 py-2 text-xs text-warning-text">
            <span>You have unsaved edits to this customer profile.</span>
            <Badge variant="warning">Unsaved changes</Badge>
          </div>
        ) : null}

        {confirmDiscard ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger/30 bg-danger-tint px-3 py-2.5 text-xs text-danger-text"
          >
            <span>Discard unsaved customer changes?</span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setConfirmDiscard(false)}
              >
                Keep Editing
              </Button>
              <Button
                type="button"
                size="sm"
                variant="danger"
                onClick={() => {
                  setConfirmDiscard(false);
                  onClose();
                }}
              >
                Discard Changes
              </Button>
            </div>
          </div>
        ) : null}

        {formError ? <InlineErrorBanner message={formError} /> : null}

        <section aria-labelledby="customer-section-basic" className="space-y-3">
          <div className="border-b border-border pb-1.5">
            <h3
              id="customer-section-basic"
              className="text-xs font-semibold uppercase tracking-wider text-muted"
            >
              Basic Information
            </h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="cust-name" required>
                Customer / Site Name
              </Label>
              <Input
                id="cust-name"
                placeholder="e.g., Skyline Residences Phase II"
                value={form.name}
                error={Boolean(errors.name)}
                aria-describedby={errors.name ? 'cust-name-error' : undefined}
                onChange={(e) => handleFieldChange('name', e.target.value)}
              />
              {renderFieldError('cust-name', errors.name)}
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="cust-company">Company / Account Organization</Label>
              <Input
                id="cust-company"
                placeholder="e.g., Skyline Developers LLP"
                value={form.companyName}
                error={Boolean(errors.companyName)}
                aria-describedby={errors.companyName ? 'cust-company-error' : undefined}
                onChange={(e) => handleFieldChange('companyName', e.target.value)}
              />
              {renderFieldError('cust-company', errors.companyName)}
            </div>
          </div>
        </section>

        <section aria-labelledby="customer-section-contact" className="space-y-3">
          <div className="border-b border-border pb-1.5">
            <h3
              id="customer-section-contact"
              className="text-xs font-semibold uppercase tracking-wider text-muted"
            >
              Contact Information
            </h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="cust-email">Email Address</Label>
              <Input
                id="cust-email"
                type="email"
                autoComplete="email"
                placeholder="contact@example.com"
                value={form.email}
                error={Boolean(errors.email)}
                aria-describedby={errors.email ? 'cust-email-error' : undefined}
                onChange={(e) => handleFieldChange('email', e.target.value)}
              />
              {renderFieldError('cust-email', errors.email)}
            </div>
            <div>
              <Label htmlFor="cust-phone">Phone Number</Label>
              <Input
                id="cust-phone"
                type="tel"
                autoComplete="tel"
                placeholder="+1 555 010 2030"
                value={form.phone}
                error={Boolean(errors.phone)}
                aria-describedby={errors.phone ? 'cust-phone-error' : undefined}
                onChange={(e) => handleFieldChange('phone', e.target.value)}
              />
              {renderFieldError('cust-phone', errors.phone)}
            </div>
          </div>
        </section>

        <section aria-labelledby="customer-section-address" className="space-y-3">
          <div className="border-b border-border pb-1.5">
            <h3
              id="customer-section-address"
              className="text-xs font-semibold uppercase tracking-wider text-muted"
            >
              Address Information
            </h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="cust-address">Street Address</Label>
              <Input
                id="cust-address"
                placeholder="100 Market Street, Suite 400"
                value={form.addressLine1}
                error={Boolean(errors.addressLine1)}
                aria-describedby={errors.addressLine1 ? 'cust-address-error' : undefined}
                onChange={(e) => handleFieldChange('addressLine1', e.target.value)}
              />
              {renderFieldError('cust-address', errors.addressLine1)}
            </div>
            <div>
              <Label htmlFor="cust-city">City</Label>
              <Input
                id="cust-city"
                placeholder="New York"
                value={form.city}
                error={Boolean(errors.city)}
                aria-describedby={errors.city ? 'cust-city-error' : undefined}
                onChange={(e) => handleFieldChange('city', e.target.value)}
              />
              {renderFieldError('cust-city', errors.city)}
            </div>
            <div>
              <Label htmlFor="cust-state">State / Province</Label>
              <Input
                id="cust-state"
                placeholder="NY"
                value={form.state}
                error={Boolean(errors.state)}
                aria-describedby={errors.state ? 'cust-state-error' : undefined}
                onChange={(e) => handleFieldChange('state', e.target.value)}
              />
              {renderFieldError('cust-state', errors.state)}
            </div>
            <div>
              <Label htmlFor="cust-postal">Postal Code</Label>
              <Input
                id="cust-postal"
                placeholder="10005"
                value={form.postalCode}
                error={Boolean(errors.postalCode)}
                aria-describedby={errors.postalCode ? 'cust-postal-error' : undefined}
                onChange={(e) => handleFieldChange('postalCode', e.target.value)}
              />
              {renderFieldError('cust-postal', errors.postalCode)}
            </div>
            <div>
              <Label htmlFor="cust-country">Country</Label>
              <Input
                id="cust-country"
                placeholder="United States"
                value={form.country}
                error={Boolean(errors.country)}
                aria-describedby={errors.country ? 'cust-country-error' : undefined}
                onChange={(e) => handleFieldChange('country', e.target.value)}
              />
              {renderFieldError('cust-country', errors.country)}
            </div>
          </div>
        </section>

        <section aria-labelledby="customer-section-location" className="space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-1.5">
            <h3
              id="customer-section-location"
              className="text-xs font-semibold uppercase tracking-wider text-muted"
            >
              Location & Geofence Configuration
            </h3>
            <span className="inline-flex items-center gap-1 text-[11px] text-muted">
              <MapPin className="h-3 w-3" aria-hidden="true" />
              Manual entry only
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="cust-lat">Latitude (Optional)</Label>
              <Input
                id="cust-lat"
                type="number"
                step="any"
                placeholder="19.0653"
                className="font-mono"
                value={form.latitude}
                error={Boolean(errors.latitude)}
                aria-describedby={errors.latitude ? 'cust-lat-error' : undefined}
                onChange={(e) => handleFieldChange('latitude', e.target.value)}
              />
              {renderFieldError('cust-lat', errors.latitude)}
            </div>
            <div>
              <Label htmlFor="cust-lng">Longitude (Optional)</Label>
              <Input
                id="cust-lng"
                type="number"
                step="any"
                placeholder="72.8681"
                className="font-mono"
                value={form.longitude}
                error={Boolean(errors.longitude)}
                aria-describedby={errors.longitude ? 'cust-lng-error' : undefined}
                onChange={(e) => handleFieldChange('longitude', e.target.value)}
              />
              {renderFieldError('cust-lng', errors.longitude)}
            </div>
            <div>
              <Label htmlFor="cust-radius" required>
                Geofence Radius (m)
              </Label>
              <Input
                id="cust-radius"
                type="number"
                min={25}
                max={5000}
                step={1}
                className="font-mono"
                value={form.geofenceRadiusM}
                error={Boolean(errors.geofenceRadiusM)}
                aria-describedby={errors.geofenceRadiusM ? 'cust-radius-error' : undefined}
                onChange={(e) => handleFieldChange('geofenceRadiusM', e.target.value)}
              />
              {renderFieldError('cust-radius', errors.geofenceRadiusM)}
            </div>
          </div>
          <p className="text-xs text-muted">
            Provide both latitude and longitude together (valid range: 25m–5,000m geofence), or leave both blank when location is not yet configured.
          </p>
        </section>

        <section aria-labelledby="customer-section-notes" className="space-y-2">
          <Label htmlFor="cust-notes">Additional Operational Notes</Label>
          <textarea
            id="cust-notes"
            rows={3}
            maxLength={2000}
            placeholder="Gate access instructions, primary site contact availability, or inspection notes..."
            className="flex w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:bg-surface-subtle"
            value={form.notes}
            onChange={(e) => handleFieldChange('notes', e.target.value)}
          />
          {renderFieldError('cust-notes', errors.notes)}
        </section>

        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
          <Button
            type="button"
            variant="outline"
            onClick={requestClose}
            disabled={saveMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            isLoading={saveMutation.isPending}
            data-testid="submit-customer-form"
          >
            {isEditing ? 'Save Customer Changes' : 'Create Customer Site'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
