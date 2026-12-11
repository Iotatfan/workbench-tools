import { describe, expect, it } from 'vitest';
import { canonicalToolUrl, validateToolInput } from './toolInput';
import fixtures from './url_rules.json';
it.each(fixtures)('matches backend URL fixture: $name', (fixture) => {
  if ('canonical' in fixture)
    expect(canonicalToolUrl(fixture.input)).toBe(fixture.canonical);
  else expect(() => canonicalToolUrl(fixture.input)).toThrow();
});
describe('tool URL validation', () => {
  it.each([
    [
      'https://APPROVED.github.io:443/Tool/../Case/?b=2&a=1#State',
      'https://approved.github.io/Case/?b=2&a=1#State',
    ],
    ['https://unknown.github.io/tool/', 'https://unknown.github.io/tool/'],
    ['https://revoked.github.io/tool', 'https://revoked.github.io/tool'],
    ['HTTPS://approved.github.io/Case', 'https://approved.github.io/Case'],
  ])('canonicalizes %s without deciding source eligibility', (input, output) =>
    expect(canonicalToolUrl(input)).toBe(output),
  );
  it.each([
    'http://approved.github.io/',
    'https://nested.approved.github.io/',
    'https://user:pass@approved.github.io/',
    'https://approved.github.io:444/',
    'https://github.com/approved/tool',
    'https://127.0.0.1/',
    'https://%65xample.com/',
    `https://${'a'.repeat(64)}.example.com/`,
    `https://${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(62)}/`,
    'https://-bad.github.io/',
    'https://approved.github.io\\@evil.test/',
    'https:///approved.github.io/',
    'https://tools.example.com/app#view?zoom=100%',
  ])('rejects %s', (input) => expect(() => canonicalToolUrl(input)).toThrow());
  it('accepts backend URLs with literal percent signs and Unicode in queries', () => {
    expect(
      canonicalToolUrl('https://tools.example.com/app?zoom=100%&q=a\u00a0b#view'),
    ).toBe('https://tools.example.com/app?zoom=100%&q=a%C2%A0b#view');
  });
  it('counts Unicode code points and trims metadata', () => {
    const input = {
      name: '😀'.repeat(100),
      description: '  plain text  ',
      category: 'Developer',
      url: 'https://a.github.io/',
    };
    expect(validateToolInput(input).errors).toEqual({});
    expect(validateToolInput(input).value.description).toBe('plain text');
    expect(
      validateToolInput({ ...input, name: input.name + '😀' }).errors.name,
    ).toBeTruthy();
  });
});
