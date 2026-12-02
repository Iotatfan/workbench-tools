import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AddToolDialog } from './AddToolDialog';
import { addTool, ApiError } from '../api/toolsClient';
import type { SessionController } from '../hooks/useSession';
vi.mock('../api/toolsClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/toolsClient')>()),
  addTool: vi.fn(),
}));
const tool = {
  id: 'existing',
  name: 'Formatter',
  description: '',
  url: 'https://approved.github.io/',
  category: 'Developer',
  githubLogin: 'approved',
  createdAt: '2026-11-09T03:00:00Z',
};
beforeEach(() => {
  vi.mocked(addTool).mockReset();
});
afterEach(cleanup);
async function setup(overrides: Partial<SessionController> = {}) {
  const user = userEvent.setup();
  const props = {
    auth: {
      status: 'approved',
      session: {
        user: {
          id: 'contributor',
          githubLogin: 'different-contributor',
          githubUserId: '9007199254740993',
        },
        csrfToken: 'csrf',
      },
      message: '',
      refresh: vi.fn(),
      handleError: vi.fn().mockResolvedValue(undefined),
      signOut: vi.fn(),
      ...overrides,
    } satisfies SessionController,
    onClose: vi.fn(),
    onAdded: vi.fn(),
    onDuplicate: vi.fn().mockResolvedValue([tool]),
    onView: vi.fn(),
  };
  render(<AddToolDialog {...props} />);
  await user.type(screen.getByLabelText('Deployed tool URL'), tool.url);
  await user.type(screen.getByLabelText('Tool name'), tool.name);
  await user.type(screen.getByLabelText('Category'), tool.category);
  return { ...props, user };
}
it('preserves inputs and explains a rejected hosting account', async () => {
  vi.mocked(addTool).mockRejectedValue(
    new ApiError('source_not_whitelisted', 'Rejected'),
  );
  const props = await setup();
  fireEvent.click(
    screen.getByRole('button', { name: 'Add to catalog', hidden: true }),
  );
  await waitFor(() =>
    expect(screen.getByRole('alert', { hidden: true }).textContent).toContain(
      'not whitelisted',
    ),
  );
  expect((screen.getByLabelText('Tool name') as HTMLInputElement).value).toBe(
    tool.name,
  );
  expect(props.onClose).not.toHaveBeenCalled();
});
it('does not submit an unauthenticated draft and explains direct login without a link', async () => {
  await setup({ status: 'signedOut', session: null });
  const button = screen.getByRole('button', {
    name: 'Add to catalog',
    hidden: true,
  });
  expect((button as HTMLButtonElement).disabled).toBe(true);
  fireEvent.submit(button.closest('form')!);
  expect(addTool).not.toHaveBeenCalled();
  expect(screen.queryByRole('link', { hidden: true })).toBeNull();
  expect(screen.getByText('/login')).toBeTruthy();
  expect(screen.getByText(/Copy your inputs before opening/)).toBeTruthy();
  expect((screen.getByLabelText('Tool name') as HTMLInputElement).value).toBe(
    tool.name,
  );
});
it('rechecks CSRF once and requires an explicit retry without losing the draft', async () => {
  vi.mocked(addTool).mockRejectedValue(
    new ApiError('invalid_csrf', 'CSRF', undefined, undefined, 403),
  );
  const props = await setup();
  const submit = screen.getByRole('button', {
    name: 'Add to catalog',
    hidden: true,
  });
  fireEvent.click(submit);
  await waitFor(() => expect(props.auth.handleError).toHaveBeenCalledOnce());
  expect(addTool).toHaveBeenCalledOnce();
  expect((screen.getByLabelText('Tool name') as HTMLInputElement).value).toBe(
    tool.name,
  );
  await waitFor(() =>
    expect((submit as HTMLButtonElement).disabled).toBe(false),
  );
  fireEvent.click(submit);
  await waitFor(() =>
    expect((submit as HTMLButtonElement).disabled).toBe(true),
  );
  expect(props.auth.handleError).toHaveBeenCalledOnce();
  expect(screen.getByRole('alert', { hidden: true }).textContent).toContain(
    'origin security check',
  );
});
it('refreshes duplicates and offers the existing record without overwriting it', async () => {
  vi.mocked(addTool).mockRejectedValue(
    new ApiError('tool_already_exists', 'Duplicate', tool.id),
  );
  const props = await setup();
  fireEvent.click(
    screen.getByRole('button', { name: 'Add to catalog', hidden: true }),
  );
  const button = await screen.findByRole('button', {
    name: 'View existing tool',
    hidden: true,
  });
  fireEvent.click(button);
  expect(props.onDuplicate).toHaveBeenCalledOnce();
  expect(props.onView).toHaveBeenCalledWith(tool.id);
  expect(props.onAdded).not.toHaveBeenCalled();
});
it('prevents repeated submissions while pending', async () => {
  let resolve!: (value: typeof tool) => void;
  vi.mocked(addTool).mockReturnValue(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const props = await setup();
  const button = screen.getByRole('button', {
    name: 'Add to catalog',
    hidden: true,
  });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(addTool).toHaveBeenCalledOnce();
  expect((button as HTMLButtonElement).disabled).toBe(true);
  await props.user.keyboard('{Escape}');
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(props.onClose).not.toHaveBeenCalled();
  resolve(tool);
  await waitFor(() => expect(props.onAdded).toHaveBeenCalledWith(tool));
});
