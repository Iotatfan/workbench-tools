import type { ToolInput } from '../types';

const dnsLabel = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const dnsHostname = new RegExp(`^(?:${dnsLabel}\\.)+${dnsLabel}$`, 'i');
const githubPagesHostname =
  /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\.github\.io$/;
const numericFinalLabel = /\.(?:[0-9]+|0x[0-9a-f]*)$/;

export function canonicalToolUrl(value: string): string {
  const raw = value.trim();
  // The backend preserves literal percent signs in queries.
  const withoutQuery = raw.replace(/^([^?#]*)\?[^#]*/, '$1');

  if (
    !/^https:\/\/[^/]/i.test(raw) ||
    /[\\\u0000-\u0020\u007f]/u.test(raw) ||
    /%(?![a-f\d]{2})/i.test(withoutQuery)
  ) {
    throw new Error('Use a deployed HTTPS URL.');
  }

  // Check the raw hostname before URL can normalize encoded hosts or IP aliases.
  const rawHostname =
    raw.match(/^https:\/\/([^:/?#]+)(?::0*443)?(?=[/?#]|$)/i)?.[1] ?? '';
  if (rawHostname.length > 253 || !dnsHostname.test(rawHostname)) {
    throw new Error(
      'Use an HTTPS URL with a valid hostname and the default port.',
    );
  }

  const hostname = rawHostname.toLowerCase();
  if (
    numericFinalLabel.test(hostname) ||
    hostname === 'github.io' ||
    hostname === 'github.com' ||
    hostname === 'www.github.com' ||
    (hostname.endsWith('.github.io') && !githubPagesHostname.test(hostname))
  ) {
    throw new Error('Use a valid deployed tool hostname.');
  }

  const url = new URL(raw);
  if (url.hostname !== hostname) {
    throw new Error('Use a valid deployed tool hostname.');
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
