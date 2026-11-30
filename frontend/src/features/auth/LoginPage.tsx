// features/auth/LoginPage.tsx
import React, { Suspense } from 'react';
import { useAppSelector } from '../../app/hooks';
import { selectAuthStatus } from './authSlice';
import { LoadingSpinner } from '../../shared/ui/LoadingSpinner/LoadingSpinner';
const Showcase = React.lazy(() => import('../game/catan/Showcase'));
const LoginForm = React.lazy(() => import('./components/LoginForm/LoginForm'));
import styles from './components/LoginForm/styles.module.css';

export function LoginPage() {
  const authStatus = useAppSelector(selectAuthStatus);

  return (
    <div className={styles.loginContainer}>
      <div className={styles.scene} aria-hidden="true">
        <Suspense fallback={null}>
          <Showcase />
        </Suspense>
      </div>
      <div className={styles.loginCard}>
        <h1>GameHub</h1>
        <p>Pick a name and settle the island.</p>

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
