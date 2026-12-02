import { useEffect } from 'react';
import { Github } from 'lucide-react';
import { loginUrl } from '../api/authClient';
import { useCooldown } from '../hooks/useCooldown';
import type { SessionController } from '../hooks/useSession';

export function Login({
  auth,
  onDone,
}: {
  auth: SessionController;
  onDone: () => void;
}) {
  const seconds = useCooldown('session');

  useEffect(() => {
    if (auth.status === 'approved' && auth.session) {
      onDone();
    }
  }, [auth.status, auth.session, onDone]);

  return (
    <section
      className="empty-state auth-login"
      aria-labelledby="login-title"
    >
      <h1 id="login-title">Contributor sign-in</h1>
      <p role="status">
        {auth.status === 'checking'
          ? 'Checking sign-in…'
          : auth.message ||
            'Sign-in is available to approved GitHub contributors.'}
      </p>
      <div className="callback-actions">
        <button
          className="secondary-button"
          onClick={onDone}
        >
          Browse tools
        </button>
        {auth.status === 'checking' ? (
          <button
            className="primary-button"
            disabled
          >
            Sign in with GitHub
          </button>
        ) : (
          auth.status !== 'approved' && (
            <a
              className="primary-button login-button"
              href={loginUrl}
            >
              <Github size={16} />
              Sign in with GitHub
            </a>
          )
        )}
        {auth.status === 'unavailable' && (
          <button
            className="secondary-button"
            disabled={seconds > 0}
            onClick={() => void auth.refresh()}
          >
            {seconds ? `Retry in ${seconds}s` : 'Retry sign-in status'}
          </button>
        )}
      </div>
    </section>
  );
}
