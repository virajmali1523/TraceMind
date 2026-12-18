import { AuthCardLayout } from '@/features/auth/auth-card-layout';
import { ForgotPasswordForm } from '@/features/auth/forgot-password-form';

export default function ForgotPasswordPage() {
  return (
    <AuthCardLayout
      title="Reset your password"
      subtitle="Enter your work email address to initiate a password reset."
    >
      <ForgotPasswordForm />
    </AuthCardLayout>
  );
}
