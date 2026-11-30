// features/auth/components/LoginForm/GuestLogin.tsx
import { useState, type FormEvent } from 'react';
import { useLoginAsGuestMutation } from '../../api/authApi';
import Button from '../../../../shared/ui/Button/Button';
import styles from './styles.module.css';

export function GuestLogin({ onLogin }: { onLogin: () => void }) {
  const [loginAsGuest, { isLoading, isError }] = useLoginAsGuestMutation();
  const [name, setName] = useState('');

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await loginAsGuest({ username: name }).unwrap();
      onLogin();
    } catch (error) {
      console.error('Guest login failed:', error);
    }
  };

  return (
    <form className={styles.guestLogin} onSubmit={handleSubmit}>
      <label htmlFor="guest-name">Your name</label>
      <input
        id="guest-name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={20}
        placeholder="Leave blank for a random one"
        autoComplete="nickname"
        autoFocus
      />
      <Button className={styles.guestLoginButton} disabled={isLoading}>
        {isLoading ? 'Loading...' : 'Play as Guest'}
      </Button>
      {isError && (
        <p role="alert" className={styles.loginError}>
          Couldn't reach the server. Try again.
        </p>
      )}
    </form>
  );
}

export default GuestLogin;
