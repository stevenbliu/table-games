// features/auth/components/LoginForm/LoginForm.tsx
import GuestLogin from './GuestLogin';

// Email and social sign-in (CredentialsForm, SocialLogin) have no server support
// yet, so only guests can sign in.
export default function LoginForm({ onSuccess }: { onSuccess: () => void }) {
  return <GuestLogin onLogin={onSuccess} />;
}
