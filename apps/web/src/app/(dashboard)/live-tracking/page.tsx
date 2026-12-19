import { MapPin } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/states';

export default function LiveTrackingPage() {
  const plannedCapabilities = [
    'Tenant-isolated Socket.IO live location stream',
    'MapLibre GL JS spatial viewport and cluster controls',
    'Date-filtered historical route replay & dwell telemetry',
    'Mock-GPS & signal accuracy flagging',
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Live Tracking &amp; Routes
            </h1>
            <Badge variant="info">Coming Soon • Preview</Badge>
          </div>
          <p className="mt-1 text-sm text-muted">
            Real-time Socket.IO fleet telemetry and historical PostGIS route replay are scheduled for
            the dedicated GPS Intelligence phase.
          </p>
        </div>
        <Badge variant="outline" className="font-mono text-[11px]">
          /api/v1/gps/routes &amp; ws:/operations
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-secondary" />
            Planned GPS Intelligence Capabilities
          </CardTitle>
          <CardDescription>
            Live GPS tracking is not yet active in this release. Database schemas and tenant-isolated
            API boundaries are prepared for the upcoming GPS phase.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 sm:grid-cols-2">
            {plannedCapabilities.map((cap) => (
              <li
                key={cap}
                className="flex items-center gap-2 rounded-lg border border-border bg-surface-subtle/50 px-3 py-2 text-sm text-foreground"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-secondary" aria-hidden="true" />
                {cap}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <EmptyState
        icon={MapPin}
        title="Live GPS tracking is not yet available"
        description="No live location streams or fabricated employee coordinates are shown here. Real-time tracking will be enabled when the GPS Intelligence module is integrated."
      />
    </div>
  );
}
