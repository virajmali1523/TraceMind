import { MapPin } from 'lucide-react';
import { ModuleFoundationView } from '@/components/layout/module-foundation-view';

export default function LiveTrackingPage() {
  return (
    <ModuleFoundationView
      title="Live Tracking & Routes"
      description="Real-time Socket.IO fleet telemetry and historical PostGIS route replay on MapLibre GL."
      icon={MapPin}
      endpointPath="/api/v1/gps/routes & ws:/operations"
      capabilities={[
        'Tenant-isolated Socket.IO live location stream',
        'MapLibre GL JS spatial viewport',
        'Date-filtered route replay & speed telemetry',
        'Mock-GPS & accuracy flagging',
      ]}
    />
  );
}
