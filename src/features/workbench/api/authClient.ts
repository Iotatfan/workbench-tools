import type { Session } from '../types';
import { ApiError, apiUrl, request } from './client';

export const loginUrl = apiUrl('/auth/github');

export async function getSession(): Promise<Session> {
  const data = (await request('session', '/auth/session')) as Session;

  if (
    !data ||
    typeof data.csrfToken !== 'string' ||
    !data.csrfToken ||
    !data.user ||
    typeof data.user.id !== 'string' ||
    !data.user.id ||
    typeof data.user.githubLogin !== 'string' ||
    !data.user.githubLogin ||
    typeof data.user.githubUserId !== 'string' ||
    !/^[1-9]\d*$/.test(data.user.githubUserId)
  ) {
    throw new ApiError(
      'invalid_response',
      'The session response is invalid. Please retry.',
    );
  }

  return {
    user: {
      id: data.user.id,
      githubUserId: data.user.githubUserId,
      githubLogin: data.user.githubLogin,
    },
    csrfToken: data.csrfToken,
  };
}

export async function logout(csrfToken: string) {
  await request('logout', '/auth/logout', { csrfToken });
}
