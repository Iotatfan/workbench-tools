import { describe, expect, it } from 'vitest';
import { canonicalToolUrl, validateToolInput } from './toolInput';
import fixtures from './url_rules.json';
it.each(fixtures)('matches backend URL fixture: $name', (fixture) => {
  if ('canonical' in fixture)
    expect(canonicalToolUrl(fixture.input)).toBe(fixture.canonical);
  else expect(() => canonicalToolUrl(fixture.input)).toThrow();
});
describe('GitHub Pages URL fixtures', () => {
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
    'https://approved.github.io.evil.test/',
    'https://nested.approved.github.io/',
    'https://user:pass@approved.github.io/',
    'https://approved.github.io:444/',
    'https://github.com/approved/tool',
    'https://custom.example/',
    'https://127.0.0.1/',
    'https://-bad.github.io/',
    'https://approved.github.io\\@evil.test/',
    'https:///approved.github.io/',
  ])('rejects %s', (input) => expect(() => canonicalToolUrl(input)).toThrow());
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
