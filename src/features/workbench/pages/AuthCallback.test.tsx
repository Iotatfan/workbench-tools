import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { AuthCallback } from './AuthCallback';
import type { SessionController } from '../hooks/useSession';
const session = {
  user: {
    id: 'contributor',
    githubUserId: '9007199254740993',
    githubLogin: 'alice',
  },
  csrfToken: 'csrf',
};
const auth: SessionController = {
  status: 'signedOut',
  session: null,
  message: '',
  refresh: vi.fn(),
  handleError: vi.fn(),
  signOut: vi.fn(),
};
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});
it.each([
  'oauth_failed',
  'contributor_not_whitelisted',
  'service_unavailable',
  '<script>untrusted</script>',
])('handles fixed callback error %s safely and removes query data', (error) => {
  window.history.replaceState(
    null,
    '',
    `/auth/callback?error=${encodeURIComponent(error)}&token=untrusted`,
  );
  const done = vi.fn();
  render(
    <AuthCallback
      auth={auth}
      onDone={done}
    />,
  );
  expect(window.location.search).toBe('');
  expect(document.body.textContent).not.toContain('<script>');
  expect(document.body.textContent).not.toContain('untrusted');
  expect(screen.getByRole('button', { name: 'Browse tools' })).toBeTruthy();
  expect(done).not.toHaveBeenCalled();
});
it('returns to catalog only after an approved session is confirmed', async () => {
  window.history.replaceState(null, '', '/auth/callback');
  const done = vi.fn();
  const view = render(
    <AuthCallback
      auth={{ ...auth, status: 'checking' }}
      onDone={done}
    />,
  );
  expect(done).not.toHaveBeenCalled();
  view.rerender(
    <AuthCallback
      auth={{ ...auth, status: 'approved', session }}
      onDone={done}
    />,
  );
  await waitFor(() => expect(done).toHaveBeenCalledOnce());
});
it('does not assume direct callback navigation establishes a session', () => {
  window.history.replaceState(null, '', '/auth/callback');
  const done = vi.fn();
  render(
    <AuthCallback
      auth={auth}
      onDone={done}
    />,
  );
  expect(screen.getByRole('status').textContent).toContain(
    'No approved session',
  );
  expect(
    screen
      .getByRole('link', { name: 'Sign in with GitHub' })
      .getAttribute('href'),
  ).toBe('/api/workbench/v1/auth/github');
  expect(done).not.toHaveBeenCalled();
});
