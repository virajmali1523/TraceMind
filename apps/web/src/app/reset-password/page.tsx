import * as React from 'react';
import { AuthCardLayout } from '@/features/auth/auth-card-layout';
import { ResetPasswordForm } from '@/features/auth/reset-password-form';
import { Skeleton } from '@/components/ui/skeleton';

export default function ResetPasswordPage() {
  return (
    <AuthCardLayout
      title="Create a new password"
      subtitle="Verify your reset token and choose a new password for your account."
    >
      <React.Suspense fallback={<Skeleton className="h-48 w-full" />}>
        <ResetPasswordForm />
      </React.Suspense>
    </AuthCardLayout>
  );
}
