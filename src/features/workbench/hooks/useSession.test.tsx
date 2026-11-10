import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { getSession, logout } from '../api/authClient';
import { ApiError } from '../api/client';
import { useSession } from './useSession';
vi.mock('../api/authClient', () => ({ getSession: vi.fn(), logout: vi.fn() }));
const session = {
  user: {
    id: 'contributor',
    githubUserId: '9007199254740993',
    githubLogin: 'alice',
  },
  csrfToken: 'csrf',
};
beforeEach(() => {
  vi.mocked(getSession).mockReset();
  vi.mocked(logout).mockReset();
});
afterEach(cleanup);

it.each([
  [401, 'authentication_required', 'signedOut'],
  [403, 'contributor_not_whitelisted', 'signedOut'],
  [503, 'service_unavailable', 'unavailable'],
  [429, 'rate_limited', 'unavailable'],
])('gates submission for session %s %s', async (status, code, expected) => {
  vi.mocked(getSession).mockRejectedValue(
    new ApiError(
      code as string,
      'Error',
      undefined,
      undefined,
      status as number,
    ),
  );
  const { result } = renderHook(useSession);
  await waitFor(() => expect(result.current.status).toBe(expected));
  expect(result.current.session).toBeNull();
});
it('coalesces startup and overlapping session checks', async () => {
  let resolve!: (value: typeof session) => void;
  vi.mocked(getSession).mockReturnValue(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const { result } = renderHook(useSession);
  let first!: ReturnType<typeof result.current.refresh>;
  act(() => {
    first = result.current.refresh();
    expect(result.current.refresh()).toBe(first);
  });
  expect(getSession).toHaveBeenCalledOnce();
  await act(async () => {
    resolve(session);
    await first;
  });
  expect(result.current.status).toBe('approved');
});
it('clears session on revoked contributor and ignores an older in-flight success', async () => {
  vi.mocked(getSession).mockResolvedValueOnce(session);
  const { result } = renderHook(useSession);
  await waitFor(() => expect(result.current.status).toBe('approved'));
  let resolve!: (value: typeof session) => void;
  vi.mocked(getSession).mockReturnValue(
    new Promise((r) => {
      resolve = r;
    }),
  );
  let refresh!: ReturnType<typeof result.current.refresh>;
  act(() => {
    refresh = result.current.refresh();
  });
  await act(async () => {
    await result.current.handleError(
      new ApiError(
        'contributor_not_whitelisted',
        'Revoked',
        undefined,
        undefined,
        403,
      ),
    );
  });
  await act(async () => {
    resolve(session);
    await refresh;
  });
  expect(result.current.status).toBe('signedOut');
  expect(result.current.session).toBeNull();
});
it('refreshes CSRF without replaying a mutation; source rejection retains approval', async () => {
  vi.mocked(getSession)
    .mockResolvedValueOnce(session)
    .mockResolvedValueOnce({ ...session, csrfToken: 'rotated' });
  const { result } = renderHook(useSession);
  await waitFor(() => expect(result.current.status).toBe('approved'));
  await act(async () => {
    await result.current.handleError(
      new ApiError('source_not_whitelisted', 'Source'),
    );
  });
  expect(result.current.session).toEqual(session);
  await act(async () => {
    await result.current.handleError(new ApiError('invalid_csrf', 'CSRF'));
  });
  expect(result.current.session?.csrfToken).toBe('rotated');
  expect(logout).not.toHaveBeenCalled();
});
it.each([false, true])(
  'handles logout success/failure without claiming an unconfirmed logout (%s)',
  async (failure) => {
    vi.mocked(getSession).mockResolvedValue(session);
    if (failure)
      vi.mocked(logout).mockRejectedValue(
        new ApiError('network_error', 'Lost'),
      );
    else vi.mocked(logout).mockResolvedValue(undefined);
    const { result } = renderHook(useSession);
    await waitFor(() => expect(result.current.status).toBe('approved'));
    await act(async () => {
      expect(await result.current.signOut()).toBe(!failure);
    });
    expect(logout).toHaveBeenCalledWith('csrf');
    expect(result.current.status).toBe(failure ? 'unavailable' : 'signedOut');
    expect(result.current.session).toBeNull();
  },
);
