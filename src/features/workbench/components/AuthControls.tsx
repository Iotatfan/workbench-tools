import { Plus, UserRound } from 'lucide-react';
import { useCooldown } from '../hooks/useCooldown';
import type { SessionController } from '../hooks/useSession';

export function CreationAction({
  auth,
  onAdd,
  id,
  disabled = false,
}: {
  auth: SessionController;
  onAdd: () => void;
  id?: string;
  disabled?: boolean;
}) {
  const createSeconds = useCooldown('create');

  if (auth.status !== 'approved' || !auth.session) {
    return null;
  }

  return (
    <button
      id={id}
      className="primary-button"
      disabled={disabled || createSeconds > 0}
      onClick={onAdd}
    >
      <Plus size={17} />
      {createSeconds ? `Retry in ${createSeconds}s` : 'Add tool'}
    </button>
  );
}

export function AuthControls({
  auth,
  onAdd,
  onSignOut,
}: {
  auth: SessionController;
  onAdd: () => void;
  onSignOut: () => void;
}) {
  const logoutSeconds = useCooldown('logout');

  return (
    <>
      <CreationAction
        auth={auth}
        onAdd={onAdd}
        id="add-tool-header"
      />
      {auth.status === 'approved' && auth.session && (
        <details
          className="account-control"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.currentTarget.open = false;
              e.currentTarget.querySelector('summary')?.focus();
            }
          }}
        >
          <summary
            aria-label={`Account: ${auth.session.user.githubLogin}`}
            title={auth.session.user.githubLogin}
          >
            <UserRound size={17} />
            <span className="account-name">
              {auth.session.user.githubLogin}
            </span>
          </summary>
          <div className="account-popover">
            <span>
              Signed in as <strong>{auth.session.user.githubLogin}</strong>
            </span>
            <button
              className="secondary-button"
              disabled={logoutSeconds > 0}
              onClick={onSignOut}
            >
              {logoutSeconds
                ? `Retry sign out in ${logoutSeconds}s`
                : 'Sign out'}
            </button>
          </div>
        </details>
      )}
    </>
  );
}
