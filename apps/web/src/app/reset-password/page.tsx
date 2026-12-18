import * as React from 'react';
import { AuthCardLayout } from '@/features/auth/auth-card-layout';
import { ResetPasswordForm } from '@/features/auth/reset-password-form';
import { Skeleton } from '@/components/ui/skeleton';

export default function ResetPasswordPage() {
  return (
    <AuthCardLayout
      title="Set a new password"
      subtitle="Enter your reset token and choose a strong password."
    >
      <React.Suspense fallback={<Skeleton className="h-48 w-full" />}>
        <ResetPasswordForm />
      </React.Suspense>
    </AuthCardLayout>
  );
}
