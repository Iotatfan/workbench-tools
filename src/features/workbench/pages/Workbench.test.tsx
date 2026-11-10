import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { Workbench } from './Workbench';
import { getTools } from '../api/toolsClient';
import { getSession, logout } from '../api/authClient';
import { ApiError, rateLimits } from '../api/client';
import { preferencesStore, defaults } from '../storage/preferencesStore';
vi.mock('../api/toolsClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/toolsClient')>()),
  getTools: vi.fn(),
}));
vi.mock('../api/authClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/authClient')>()),
  getSession: vi.fn(),
  logout: vi.fn(),
}));
const tool = {
  id: 'one',
  name: 'JSON Formatter',
  description: '<script>literal text</script>',
  url: 'https://approved.github.io/old/',
  category: 'Developer',
  githubLogin: 'approved',
  createdAt: '2026-11-09T03:00:00Z',
};
beforeEach(() => {
  vi.mocked(getTools).mockReset();
  vi.mocked(getSession)
    .mockReset()
    .mockRejectedValue(
      new ApiError(
        'authentication_required',
        'Sign in',
        undefined,
        undefined,
        401,
      ),
    );
  vi.mocked(logout).mockReset().mockResolvedValue(undefined);
  rateLimits.clear();
  preferencesStore.update(() => defaults());
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});
it('distinguishes empty catalog and failed startup', async () => {
  vi.mocked(getTools).mockResolvedValueOnce([]);
  const view = render(<Workbench />);
  await screen.findByText('A fresh workbench.');
  view.unmount();
  vi.mocked(getTools).mockRejectedValueOnce(new Error('Offline'));
  render(<Workbench />);
  await screen.findByText('The catalog could not be loaded.');
  expect(screen.getByRole('alert').textContent).toContain('Offline');
});
it('searches locally and renders metadata as plain text', async () => {
  vi.mocked(getTools).mockResolvedValue([tool]);
  render(<Workbench />);
  await screen.findByRole('button', { name: 'JSON Formatter' });
  expect(screen.getByText(tool.description).querySelector('script')).toBeNull();
  fireEvent.change(screen.getByRole('textbox', { name: 'Search tools' }), {
    target: { value: 'no-match' },
  });
  expect(screen.getByText('No tools match these filters.')).toBeTruthy();
  expect(getTools).toHaveBeenCalledTimes(1);
});
it('launches only the freshly returned URL and unmounts revoked tools', async () => {
  vi.mocked(getTools)
    .mockResolvedValueOnce([tool])
    .mockResolvedValueOnce([
      { ...tool, url: 'https://approved.github.io/new/' },
    ])
    .mockResolvedValueOnce([]);
  render(<Workbench />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'JSON Formatter' }),
  );
  const frame = await screen.findByTitle('JSON Formatter — embedded tool');
  expect(frame.getAttribute('src')).toBe('https://approved.github.io/new/');
  expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 6000);
  fireEvent(window, new Event('focus'));
  await waitFor(() =>
    expect(screen.queryByTitle('JSON Formatter — embedded tool')).toBeNull(),
  );
});
it('retains stale catalog on failed refresh and prevents new launches', async () => {
  vi.mocked(getTools)
    .mockResolvedValueOnce([tool])
    .mockRejectedValueOnce(new Error('Offline'));
  render(<Workbench />);
  await screen.findByRole('button', { name: 'JSON Formatter' });
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  await screen.findByRole('alert');
  expect(
    (
      screen.getByRole('button', {
        name: 'JSON Formatter',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(screen.queryByTitle('JSON Formatter — embedded tool')).toBeNull();
});
it('keeps public tool use available when authentication is unavailable', async () => {
  vi.mocked(getSession).mockRejectedValue(
    new ApiError(
      'service_unavailable',
      'Unavailable',
      undefined,
      undefined,
      503,
    ),
  );
  vi.mocked(getTools).mockResolvedValue([tool]);
  render(<Workbench />);
  const launch = await screen.findByRole('button', { name: 'JSON Formatter' });
  expect(
    screen.queryByRole('button', { name: 'Retry sign-in status' }),
  ).toBeNull();
  expect(screen.queryByText(/Sign-in status is unavailable/)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Add tool' })).toBeNull();
  fireEvent.click(launch);
  expect(
    await screen.findByTitle('JSON Formatter — embedded tool'),
  ).toBeTruthy();
});
it('hides login and creation prompts for anonymous visitors, including the empty catalog', async () => {
  vi.mocked(getTools).mockResolvedValue([]);
  render(<Workbench />);
  await screen.findByText('A fresh workbench.');
  expect(
    screen.queryByRole('link', { name: 'Sign in with GitHub' }),
  ).toBeNull();
  expect(document.querySelector('a[href="/login"]')).toBeNull();
  expect(
    screen.queryByText('Add the first approved tool to the shared collection.'),
  ).toBeNull();
  expect(screen.getByText('Shared catalog')).toBeTruthy();
  expect(
    screen.queryByRole('button', { name: /Add tool|Add to catalog/ }),
  ).toBeNull();
});
it('rechecks approval before opening the add dialog and preserves preferences through logout', async () => {
  HTMLDialogElement.prototype.showModal = vi.fn();
  const session = {
    user: {
      id: 'contributor',
      githubUserId: '9007199254740993',
      githubLogin: 'alice',
    },
    csrfToken: 'csrf',
  };
  vi.mocked(getSession).mockResolvedValue(session);
  vi.mocked(getTools).mockResolvedValue([tool]);
  preferencesStore.update((p) => ({ ...p, favoriteIds: ['one'] }));
  render(<Workbench />);
  const header = screen.getByRole('banner');
  fireEvent.click(
    await within(header).findByRole('button', { name: 'Add tool' }),
  );
  await screen.findByText('A useful tool belongs here.');
  expect(getSession).toHaveBeenCalledTimes(2);
  fireEvent.click(
    screen.getByRole('button', { name: 'Close dialog', hidden: true }),
  );
  fireEvent.click(within(header).getByLabelText('Account: alice'));
  fireEvent.click(within(header).getByRole('button', { name: 'Sign out' }));
  await waitFor(() =>
    expect(
      within(header).queryByRole('button', { name: 'Add tool' }),
    ).toBeNull(),
  );
  expect(
    within(header).queryByRole('link', { name: 'Sign in with GitHub' }),
  ).toBeNull();
  expect(within(header).queryByLabelText('Account: alice')).toBeNull();
  expect(logout).toHaveBeenCalledWith('csrf');
  expect(preferencesStore.getSnapshot().value.favoriteIds).toEqual(['one']);
});
it('prevents opening a dialog if the contributor was revoked after initial load', async () => {
  vi.mocked(getSession)
    .mockResolvedValueOnce({
      user: { id: 'contributor', githubUserId: '1', githubLogin: 'alice' },
      csrfToken: 'csrf',
    })
    .mockRejectedValueOnce(
      new ApiError(
        'contributor_not_whitelisted',
        'Revoked',
        undefined,
        undefined,
        403,
      ),
    );
  vi.mocked(getTools).mockResolvedValue([tool]);
  render(<Workbench />);
  fireEvent.click(await screen.findByRole('button', { name: 'Add tool' }));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Add tool' })).toBeNull(),
  );
  expect(
    screen.queryByRole('link', { name: 'Sign in with GitHub' }),
  ).toBeNull();
  expect(
    screen.queryByText(/This GitHub contributor is not approved/),
  ).toBeNull();
  expect(screen.queryByText('A useful tool belongs here.')).toBeNull();
  expect(screen.getByRole('button', { name: 'JSON Formatter' })).toBeTruthy();
});

it('exposes GitHub login only on the direct login route and returns to the public catalog', async () => {
  window.history.replaceState(null, '', '/login');
  vi.mocked(getTools).mockResolvedValue([tool]);
  render(<Workbench />);
  expect(
    await screen.findByRole('heading', { name: 'Contributor sign-in' }),
  ).toBeTruthy();
  const login = await screen.findByRole('link', {
    name: 'Sign in with GitHub',
  });
  expect(login.getAttribute('href')).toBe('/api/workbench/v1/auth/github');
  expect(within(screen.getByRole('banner')).queryByRole('link')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Browse tools' }));
  expect(window.location.pathname).toBe('/');
  expect(
    screen.queryByRole('link', { name: 'Sign in with GitHub' }),
  ).toBeNull();
  expect(
    await screen.findByRole('button', { name: 'JSON Formatter' }),
  ).toBeTruthy();
});

it('redirects an approved contributor from login to the catalog', async () => {
  window.history.replaceState(null, '', '/login');
  vi.mocked(getSession).mockResolvedValue({
    user: { id: 'contributor', githubUserId: '1', githubLogin: 'alice' },
    csrfToken: 'csrf',
  });
  vi.mocked(getTools).mockResolvedValue([tool]);
  render(<Workbench />);
  await screen.findByRole('button', { name: 'Add tool' });
  await waitFor(() => expect(window.location.pathname).toBe('/'));
  expect(
    screen.queryByRole('heading', { name: 'Contributor sign-in' }),
  ).toBeNull();
  expect(screen.getByLabelText('Account: alice')).toBeTruthy();
});

it('keeps session recovery on the login route and allows an explicit retry', async () => {
  window.history.replaceState(null, '', '/login');
  vi.mocked(getSession)
    .mockRejectedValueOnce(
      new ApiError(
        'service_unavailable',
        'Unavailable',
        undefined,
        undefined,
        503,
      ),
    )
    .mockResolvedValueOnce({
      user: { id: 'contributor', githubUserId: '1', githubLogin: 'alice' },
      csrfToken: 'csrf',
    });
  vi.mocked(getTools).mockResolvedValue([tool]);
  render(<Workbench />);
  const retry = await screen.findByRole('button', {
    name: 'Retry sign-in status',
  });
  expect(screen.getByRole('status').textContent).toContain(
    'Sign-in status is unavailable',
  );
  expect(
    within(screen.getByRole('banner')).queryByRole('button', {
      name: 'Retry sign-in status',
    }),
  ).toBeNull();
  fireEvent.click(retry);
  await screen.findByRole('button', { name: 'Add tool' });
  expect(window.location.pathname).toBe('/');
  expect(getSession).toHaveBeenCalledTimes(2);
});

it('keeps pending session checks invisible while the public catalog is usable', async () => {
  vi.mocked(getSession).mockReturnValue(new Promise(() => {}));
  vi.mocked(getTools).mockResolvedValue([tool]);
  render(<Workbench />);
  const launch = await screen.findByRole('button', { name: 'JSON Formatter' });
  expect(
    screen.queryByText(/Checking sign-in|Retry sign-in status/),
  ).toBeNull();
  expect(screen.queryByRole('button', { name: 'Add tool' })).toBeNull();
  fireEvent.click(launch);
  expect(
    await screen.findByTitle('JSON Formatter — embedded tool'),
  ).toBeTruthy();
});

it('updates route content when browser history returns to login', async () => {
  vi.mocked(getTools).mockResolvedValue([tool]);
  render(<Workbench />);
  await screen.findByRole('button', { name: 'JSON Formatter' });
  window.history.pushState(null, '', '/login');
  fireEvent(window, new PopStateEvent('popstate'));
  await screen.findByRole('link', { name: 'Sign in with GitHub' });
  fireEvent.click(
    within(screen.getByRole('navigation')).getByRole('button', {
      name: /All tools/,
    }),
  );
  expect(window.location.pathname).toBe('/');
  expect(
    screen.queryByRole('link', { name: 'Sign in with GitHub' }),
  ).toBeNull();
});
