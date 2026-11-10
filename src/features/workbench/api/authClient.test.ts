import { afterEach, expect, it, vi } from 'vitest';
import { getSession, logout, loginUrl } from './authClient';
import { addTool, getTools } from './toolsClient';
import { rateLimits, retryDeadline } from './client';

const session = {
  user: {
    id: 'contributor',
    githubUserId: '9007199254740993',
    githubLogin: 'alice',
  },
  csrfToken: 'csrf-secret',
};
const input = {
  name: 'Tool',
  description: '',
  category: 'Developer',
  url: 'https://org.github.io/tool/',
};
afterEach(() => {
  vi.unstubAllGlobals();
  rateLimits.clear();
  vi.useRealTimers();
});

it('inspects credentialed sessions and preserves large GitHub IDs as strings', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json(session));
  vi.stubGlobal('fetch', fetch);
  expect(await getSession()).toEqual(session);
  expect(fetch).toHaveBeenCalledWith(
    '/api/workbench/v1/auth/session',
    expect.objectContaining({
      credentials: 'include',
      cache: 'no-store',
      method: 'GET',
    }),
  );
  expect(loginUrl).toBe('/api/workbench/v1/auth/github');
});
it.each([
  { ...session, user: { ...session.user, githubUserId: 9007199254740993 } },
  { ...session, csrfToken: '' },
  { user: null },
])('rejects malformed sessions', async (data) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(data)));
  await expect(getSession()).rejects.toMatchObject({
    code: 'invalid_response',
  });
});
it('submits only documented metadata with credentials and CSRF, leaving Origin to the browser', async () => {
  const tool = {
    ...input,
    id: 'tool',
    githubLogin: 'org',
    createdAt: '2026-11-10T03:00:00Z',
  };
  const fetch = vi
    .fn()
    .mockResolvedValue(Response.json({ tool }, { status: 201 }));
  vi.stubGlobal('fetch', fetch);
  expect(
    await addTool({ ...input, admin: true } as typeof input, 'csrf-secret'),
  ).toEqual(tool);
  const options = fetch.mock.calls[0][1];
  expect(options.credentials).toBe('include');
  expect(options.headers).toEqual({
    'Content-Type': 'application/json',
    'X-CSRF-Token': 'csrf-secret',
  });
  expect(JSON.parse(options.body)).toEqual(input);
});
it('rejects creation without CSRF before any network call', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  await expect(addTool(input, '')).rejects.toMatchObject({ status: 401 });
  expect(fetch).not.toHaveBeenCalled();
});
it('accepts logout 204 without JSON and sends session-bound CSRF', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetch);
  await expect(logout('csrf-secret')).resolves.toBeUndefined();
  expect(fetch).toHaveBeenCalledWith(
    '/api/workbench/v1/auth/logout',
    expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      headers: { 'X-CSRF-Token': 'csrf-secret' },
    }),
  );
});
it('does not claim logout succeeded for an unexpected success response', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ ok: true })),
  );
  await expect(logout('csrf')).rejects.toThrow(
    'Sign out could not be confirmed',
  );
});
it('honors operation-specific cooldowns without blocking public reads or replaying creation', async () => {
  vi.useFakeTimers();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json(
        { error: { code: 'rate_limited', message: 'Wait' } },
        { status: 429, headers: { 'Retry-After': '12' } },
      ),
    )
    .mockResolvedValueOnce(Response.json({ tools: [] }));
  vi.stubGlobal('fetch', fetch);
  await expect(addTool(input, 'csrf')).rejects.toMatchObject({
    status: 429,
    retryAt: Date.now() + 12000,
  });
  await expect(addTool(input, 'csrf')).rejects.toMatchObject({
    code: 'rate_limited',
  });
  expect(await getTools()).toEqual([]);
  await vi.advanceTimersByTimeAsync(12000);
  expect(fetch).toHaveBeenCalledTimes(2);
});
it('falls back to 60 seconds for unavailable Retry-After', () => {
  expect(retryDeadline(null, 1000)).toBe(61000);
  expect(retryDeadline('garbage', 1000)).toBe(61000);
});
it('treats an abort after submission as ambiguous without automatic retry', async () => {
  vi.useFakeTimers();
  const fetch = vi.fn(
    (_url, options) =>
      new Promise((_resolve, reject) =>
        options.signal.addEventListener('abort', () =>
          reject(new Error('Timeout')),
        ),
      ),
  );
  vi.stubGlobal('fetch', fetch);
  const outcome = expect(addTool(input, 'csrf')).rejects.toThrow(
    'may have been saved',
  );
  await vi.advanceTimersByTimeAsync(15000);
  await outcome;
  expect(fetch).toHaveBeenCalledOnce();
});
