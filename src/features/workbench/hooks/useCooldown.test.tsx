import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { getTools } from '../api/toolsClient';
import { rateLimits } from '../api/client';
import { useCooldown } from './useCooldown';

afterEach(() => {
  cleanup();
  rateLimits.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('counts down without polling the API and stops its timer when retries are permitted', async () => {
  vi.useFakeTimers();
  const fetch = vi
    .fn()
    .mockResolvedValue(
      Response.json(
        { error: { code: 'rate_limited', message: 'Wait' } },
        { status: 429, headers: { 'Retry-After': '2' } },
      ),
    );
  vi.stubGlobal('fetch', fetch);
  const { result } = renderHook(() => useCooldown('catalog'));
  await act(async () => {
    await getTools().catch(() => undefined);
  });
  expect(result.current).toBe(2);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000);
  });
  expect(result.current).toBe(0);
  expect(fetch).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
