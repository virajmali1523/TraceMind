import * as React from 'react';
import { AuthCardLayout } from '@/features/auth/auth-card-layout';
import { LoginForm } from '@/features/auth/login-form';
import { Skeleton } from '@/components/ui/skeleton';

export default function LoginPage() {
  return (
    <AuthCardLayout
      title="Sign in to TraceMind"
      subtitle="Web portal for Super Admins, Organization Admins, and Team Leaders."
    >
      <React.Suspense fallback={<Skeleton className="h-56 w-full" />}>
        <LoginForm />
      </React.Suspense>
    </AuthCardLayout>
  );
}
