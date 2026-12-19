import * as React from 'react';
import { AuthCardLayout } from '@/features/auth/auth-card-layout';
import { LoginForm } from '@/features/auth/login-form';
import { Skeleton } from '@/components/ui/skeleton';

export default function LoginPage() {
  return (
    <AuthCardLayout
      title="Welcome back"
      subtitle="Sign in to your TraceMind workspace."
    >
      <React.Suspense fallback={<Skeleton className="h-56 w-full" />}>
        <LoginForm />
      </React.Suspense>
    </AuthCardLayout>
  );
}
