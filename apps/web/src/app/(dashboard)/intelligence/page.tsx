import { Sparkles } from 'lucide-react';
import { ModuleFoundationView } from '@/components/layout/module-foundation-view';

export default function IntelligencePage() {
  return (
    <ModuleFoundationView
      title="AI Operations Intelligence"
      description="Typed boundary prepared for Python FastAPI + Gemini daily summaries and anomaly detection."
      icon={Sparkles}
      endpointPath="/api/v1/intelligence/status"
      capabilities={[
        'Daily operational summary generation',
        'Route & check-in anomaly detection',
        'Natural-language analytics queries',
        'Server-side-only AI credential isolation',
      ]}
    />
  );
}
