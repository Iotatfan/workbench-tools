import { afterEach, expect, it, vi } from 'vitest';
import { addTool, getTools } from './toolsClient';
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
