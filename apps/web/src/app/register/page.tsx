import { AuthCardLayout } from '@/features/auth/auth-card-layout';
import { RegisterOrganizationForm } from '@/features/auth/register-organization-form';

export default function RegisterPage() {
  return (
    <AuthCardLayout
      title="Register your organization"
      subtitle="Provision an isolated multi-tenant workspace for your field operations team."
    >
      <RegisterOrganizationForm />
    </AuthCardLayout>
  );
}
