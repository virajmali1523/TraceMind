import { AuthCardLayout } from '@/features/auth/auth-card-layout';
import { ForgotPasswordForm } from '@/features/auth/forgot-password-form';

export default function ForgotPasswordPage() {
  return (
    <AuthCardLayout
      title="Forgot your password?"
      subtitle="Enter your registered email address to request password reset instructions."
    >
      <ForgotPasswordForm />
    </AuthCardLayout>
  );
}
