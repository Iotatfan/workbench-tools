import type { ToolInput } from '../types';

export function canonicalToolUrl(value: string): string {
  const raw = value.trim();

  if (
    !/^https:\/\/[^/]/i.test(raw) ||
    /[\\\s\u0000-\u001f\u007f]/u.test(raw) ||
    /%(?![a-f\d]{2})/i.test(raw)
  ) {
    throw new Error('Use a deployed HTTPS GitHub Pages URL.');
  }

  const authority = raw.match(/^https:\/\/([^/?#]+)/i)?.[1] ?? '';
  if (authority.includes('@') || authority.endsWith(':')) {
    throw new Error('Credentials and empty ports are not supported.');
  }

  const url = new URL(raw);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\.github\.io$/.test(url.hostname)
  ) {
    throw new Error(
      'Use https://account.github.io/tool/ without credentials or a non-default port.',
    );
  }

  return url.href;
}

export function validateToolInput(input: ToolInput) {
  const value = Object.fromEntries(
    Object.entries(input).map(([k, v]) => [k, v.trim()]),
  ) as ToolInput;
  const errors: Partial<Record<keyof ToolInput, string>> = {};

  for (const [key, max, required] of [
    ['name', 100, true],
    ['description', 1000, false],
    ['category', 50, true],
    ['url', 2048, true],
  ] as const) {
    if (value[key].includes('\0')) {
      errors[key] = 'NUL characters are not allowed.';
    } else if (required && !value[key]) {
      errors[key] = 'This field is required.';
    } else if ([...value[key]].length > max) {
      errors[key] = `Use at most ${max} characters.`;
    }
  }

  if (!errors.url) {
    try {
      value.url = canonicalToolUrl(value.url);
    } catch (error) {
      errors.url = (error as Error).message;
    }
  }

  return { value, errors };
}
