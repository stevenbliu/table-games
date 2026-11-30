// features/auth/LoginPage.tsx
import React, { Suspense } from 'react';
import { useAppSelector } from '../../app/hooks';
import { selectAuthStatus } from './authSlice';
import { LoadingSpinner } from '../../shared/ui/LoadingSpinner/LoadingSpinner';
const LoginForm = React.lazy(() => import('./components/LoginForm/LoginForm'));
import styles from './components/LoginForm/styles.module.css';

export function LoginPage() {
  const authStatus = useAppSelector(selectAuthStatus);

  return (
    <div className={styles.loginContainer}>
      <div className={styles.loginCard}>
        <h2 style={{ color: '#222' }}>Welcome to Tabletop Arena</h2>

        {authStatus === 'loading' && <LoadingSpinner />}
        <Suspense fallback={<LoadingSpinner />}>
          {/* Stay on the current URL so a shared game link still opens. */}
          <LoginForm onSuccess={() => {}} />
        </Suspense>
      </div>
    </div>
  );
}

export default LoginPage;
