import { Suspense } from 'react';

import { EndRejectedSession, LoginForm } from '@/features/auth';

export default function LoginPage() {
  return (
    <Suspense>
      <EndRejectedSession />
      <LoginForm />
    </Suspense>
  );
}
