import * as React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/states';
import { type LucideIcon } from 'lucide-react';

export function ModuleFoundationView({
  title,
  description,
  icon: Icon,
  endpointPath,
  capabilities,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  endpointPath: string;
  capabilities: string[];
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
          <p className="mt-1 text-sm text-muted">{description}</p>
        </div>
        <Badge variant="outline">API Contract: {endpointPath}</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Icon className="h-4 w-4 text-secondary" />
            Module Foundation Capabilities
          </CardTitle>
          <CardDescription>
            Database schema, tenant isolation, and REST v1 boundary are established for this module.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 sm:grid-cols-2">
            {capabilities.map((cap) => (
              <li
                key={cap}
                className="flex items-center gap-2 rounded-lg border border-border bg-surface-subtle/50 px-3 py-2 text-sm text-foreground"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-secondary" />
                {cap}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <EmptyState
        icon={Icon}
        title={`${title} module ready for Phase 2 feature buildout`}
        description="No synthetic placeholder data is displayed. Connect live records once PostgreSQL/PostGIS migrations and module CRUD workflows are enabled."
      />
    </div>
  );
}
