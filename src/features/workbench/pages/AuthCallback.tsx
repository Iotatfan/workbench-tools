import { useEffect, useState } from 'react';
import { loginUrl } from '../api/authClient';
import type { SessionController } from '../hooks/useSession';
import { useCooldown } from '../hooks/useCooldown';

const messages: Record<string, string> = {
  oauth_failed: 'GitHub sign-in failed.',
  contributor_not_whitelisted: 'This GitHub contributor is not approved.',
  service_unavailable: 'GitHub sign-in is temporarily unavailable.',
};

export function AuthCallback({
  auth,
  onDone,
}: {
  auth: SessionController;
  onDone: () => void;
}) {
  const [callbackError] = useState(() => {
    const query = new URLSearchParams(window.location.search);
    return query.has('error')
      ? (messages[query.get('error')!] ?? messages.oauth_failed)
      : '';
  });
  const seconds = useCooldown('session');
  useEffect(() => {
    window.history.replaceState(null, '', '/auth/callback');
  }, []);
  useEffect(() => {
    if (!callbackError && auth.status === 'approved') onDone();
  }, [callbackError, auth.status, onDone]);
  return (
    <section
      className="empty-state auth-callback"
      aria-labelledby="callback-title"
    >
      <h1 id="callback-title">GitHub sign-in</h1>
      <p role="status">
        {callbackError ||
          auth.message ||
          (auth.status === 'checking'
            ? 'Checking sign-in…'
            : 'No approved session found.')}
      </p>
      <div className="callback-actions">
        <button
          className="secondary-button"
          onClick={onDone}
        >
          Browse tools
        </button>
        {!callbackError && auth.status === 'unavailable' && (
          <button
            className="secondary-button"
            disabled={seconds > 0}
            onClick={() => void auth.refresh()}
          >
            {seconds ? `Retry in ${seconds}s` : 'Retry session check'}
          </button>
        )}
        {auth.status !== 'checking' && (
          <a
            className="primary-button"
            href={loginUrl}
          >
            Sign in with GitHub
          </a>
        )}
      </div>
    </section>
  );
}
