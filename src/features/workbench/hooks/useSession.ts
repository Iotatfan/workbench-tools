import { useCallback, useEffect, useRef, useState } from 'react';
import { getSession, logout } from '../api/authClient';
import { ApiError } from '../api/client';
import type { Session } from '../types';

type AuthState = {
  status: 'checking' | 'signedOut' | 'approved' | 'unavailable';
  session: Session | null;
  message: string;
};

export const approvedContributorMessage =
  'This GitHub contributor is not approved. Existing tools remain available without signing in.';

export function useSession() {
  const [state, setState] = useState<AuthState>({
    status: 'checking',
    session: null,
    message: '',
  });
  const stateRef = useRef(state);
  const version = useRef(0);
  const mounted = useRef(true);
  const pending = useRef<Promise<Session | null> | null>(null);
  const loggingOut = useRef(false);

  const publish = useCallback((next: AuthState) => {
    stateRef.current = next;
    if (mounted.current) {
      setState(next);
    }
  }, []);

  const invalidate = useCallback(
    (status: AuthState['status'], message = '') => {
      version.current++;
      pending.current = null;
      publish({ status, session: null, message });
    },
    [publish],
  );

  const refresh = useCallback((): Promise<Session | null> => {
    if (loggingOut.current) {
      return Promise.resolve(null);
    }

    if (pending.current) {
      return pending.current;
    }

    const generation = ++version.current;
    publish({ status: 'checking', session: null, message: '' });

    const task = getSession()
      .then((session) => {
        if (version.current !== generation || !mounted.current) {
          return null;
        }

        publish({ status: 'approved', session, message: '' });
        return session;
      })
      .catch((error: unknown) => {
        if (version.current !== generation || !mounted.current) {
          return null;
        }

        const api = error as ApiError;
        const signedOut =
          api.status === 401 ||
          api.code === 'authentication_required' ||
          api.code === 'contributor_not_whitelisted';

        publish({
          status: signedOut ? 'signedOut' : 'unavailable',
          session: null,
          message:
            api.code === 'contributor_not_whitelisted'
              ? approvedContributorMessage
              : signedOut
                ? ''
                : 'Sign-in status is unavailable. Existing tools still work; retry the session check to add tools.',
        });
        return null;
      })
      .finally(() => {
        if (version.current === generation) {
          pending.current = null;
        }
      });

    pending.current = task;
    return task;
  }, [publish]);

  const handleError = useCallback(
    async (error: ApiError) => {
      if (error.status === 401 || error.code === 'authentication_required') {
        invalidate(
          'signedOut',
          'Your session ended. Sign in again to add tools.',
        );
      } else if (error.code === 'contributor_not_whitelisted') {
        invalidate('signedOut', approvedContributorMessage);
      } else if (error.code === 'invalid_csrf') {
        invalidate('unavailable');
        await refresh();
      }
    },
    [invalidate, refresh],
  );

  const signOut = useCallback(async () => {
    const session = stateRef.current.session;

    if (!session || loggingOut.current) {
      return false;
    }

    loggingOut.current = true;
    invalidate('checking');

    try {
      await logout(session.csrfToken);
      invalidate('signedOut');
      return true;
    } catch (error) {
      const api = error as ApiError;
      if (
        api.status === 401 ||
        api.code === 'authentication_required' ||
        api.code === 'contributor_not_whitelisted'
      ) {
        invalidate(
          'signedOut',
          api.code === 'contributor_not_whitelisted'
            ? approvedContributorMessage
            : '',
        );
        return true;
      }
      invalidate(
        'unavailable',
        'Sign out could not be confirmed. Submission is paused; recheck your session before retrying.',
      );
      return false;
    } finally {
      loggingOut.current = false;
    }
  }, [invalidate]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const focus = () => {
      void refresh();
    };
    window.addEventListener('focus', focus);
    return () => {
      mounted.current = false;
      window.removeEventListener('focus', focus);
    };
  }, [refresh]);

  return { ...state, refresh, handleError, signOut };
}

export type SessionController = ReturnType<typeof useSession>;
