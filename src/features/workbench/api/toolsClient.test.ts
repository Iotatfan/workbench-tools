import { afterEach, expect, it, vi } from 'vitest';
import { addTool, getTools, updateTool } from './toolsClient';
import { rateLimits } from './client';
afterEach(() => {
  vi.unstubAllGlobals();
  rateLimits.clear();
});
it('uses anonymous no-store requests to the catalog endpoint', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ tools: [] }));
  vi.stubGlobal('fetch', fetch);
  expect(await getTools()).toEqual([]);
  expect(fetch).toHaveBeenCalledWith(
    '/api/workbench/v1/tools',
    expect.objectContaining({
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
    }),
  );
});
it.each([
  [403, 'source_not_whitelisted'],
  [409, 'tool_already_exists'],
  [413, 'payload_too_large'],
  [429, 'rate_limited'],
  [503, 'service_unavailable'],
])('retains structured API error %s', async (status, code) => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        Response.json(
          { error: { code, message: 'Test error', toolId: 'existing' } },
          { status: status as number },
        ),
      ),
  );
  await expect(
    addTool(
      {
        name: 'A',
        description: '',
        category: 'Developer',
        url: 'https://a.github.io/',
      },
      'csrf',
    ),
  ).rejects.toMatchObject({ code, toolId: 'existing', status });
});
it('explains ambiguous POST network failure', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockRejectedValue(new Error('Connection lost')),
  );
  await expect(
    addTool(
      {
        name: 'A',
        description: '',
        category: 'Developer',
        url: 'https://a.github.io/',
      },
      'csrf',
    ),
  ).rejects.toThrow('may have been saved');
});

const editedInput = {
  name: 'Edited tool',
  description: 'Updated description',
  category: 'Developer',
  url: 'https://a.github.io/edited/',
};

it('updates a tool with its ID, session credentials, and CSRF token', async () => {
  const tool = {
    ...editedInput,
    id: 'tool-id',
    githubLogin: 'owner',
    createdAt: '2026-11-09T03:00:00Z',
    createdByContributorId: 'contributor-id',
  };
  const fetch = vi.fn().mockResolvedValue(Response.json({ tool }));
  vi.stubGlobal('fetch', fetch);

  await expect(updateTool(tool.id, editedInput, '')).rejects.toMatchObject({
    code: 'authentication_required',
  });
  expect(fetch).not.toHaveBeenCalled();

  await expect(updateTool(tool.id, tool, 'csrf')).resolves.toEqual(tool);
  expect(fetch).toHaveBeenCalledWith(
    '/api/workbench/v1/tools/tool-id',
    expect.objectContaining({
      method: 'PUT',
      credentials: 'include',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': 'csrf' },
    }),
  );
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual(editedInput);
});

it('shares a write cooldown between updates and submissions', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(
      Response.json(
        { error: { code: 'rate_limited', message: 'Try again later' } },
        { status: 429, headers: { 'Retry-After': '60' } },
      ),
    );
  vi.stubGlobal('fetch', fetch);

  await expect(
    updateTool('tool-id', editedInput, 'csrf'),
  ).rejects.toMatchObject({
    code: 'rate_limited',
  });
  await expect(addTool(editedInput, 'csrf')).rejects.toMatchObject({
    code: 'rate_limited',
  });
  expect(fetch).toHaveBeenCalledOnce();
});
