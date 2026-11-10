import type { Tool, ToolInput } from '../types';
import { canonicalToolUrl } from '../validation/toolInput';
import { ApiError, request } from './client';
export { ApiError } from './client';

export function parseTool(value: unknown): Tool {
  if (!value || typeof value !== 'object')
    throw new ApiError('invalid_response', 'Invalid catalog response.');
  const t = value as Tool;
  if (
    [
      'id',
      'name',
      'description',
      'url',
      'category',
      'githubLogin',
      'createdAt',
    ].some((k) => typeof t[k as keyof Tool] !== 'string') ||
    !t.id ||
    !t.name ||
    !t.category ||
    Number.isNaN(Date.parse(t.createdAt))
  ) {
    throw new ApiError('invalid_response', 'Invalid catalog response.');
  }
  canonicalToolUrl(t.url);
  return t;
}

export async function getTools(): Promise<Tool[]> {
  const data = (await request('catalog', '/tools')) as { tools?: unknown };
  if (!Array.isArray(data?.tools))
    throw new ApiError(
      'invalid_response',
      'Invalid catalog response. Please retry.',
    );
  const tools = data.tools.map(parseTool);
  if (new Set(tools.map((t) => t.id)).size !== tools.length)
    throw new ApiError(
      'invalid_response',
      'Invalid catalog response: duplicate tool IDs.',
    );
  return tools;
}

export async function addTool(
  input: ToolInput,
  csrfToken: string,
): Promise<Tool> {
  const { name, description, url, category } = input;
  const data = (await request('create', '/tools', {
    body: { name, description, url, category },
    csrfToken,
  })) as { tool?: unknown };
  try {
    return parseTool(data?.tool);
  } catch {
    throw new ApiError(
      'invalid_response',
      'The submission response could not be confirmed. It may have been saved; an explicit retry can find an existing entry.',
    );
  }
}
