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
import { addTool, ApiError, getTools, updateTool } from '../api/toolsClient';
import type { SessionController } from '../hooks/useSession';
import type { Tool } from '../types';
vi.mock('../api/toolsClient', async (importOriginal) => {
  const client = await importOriginal<typeof import('../api/toolsClient')>();
  return {
    ...client,
    addTool: vi.fn(client.addTool),
    updateTool: vi.fn(client.updateTool),
  };
});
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
  vi.mocked(updateTool).mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
async function setup(
  overrides: Partial<SessionController> = {},
  url = tool.url,
  editingTool?: Tool,
) {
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
    onSaved: vi.fn(),
    onDuplicate: vi.fn().mockResolvedValue([tool]),
    onView: vi.fn(),
    editingTool,
  };
  const view = render(<AddToolDialog {...props} />);
  if (!editingTool) {
    await user.type(screen.getByLabelText('Deployed tool URL'), url);
    await user.type(screen.getByLabelText('Tool name'), tool.name);
    await user.type(screen.getByLabelText('Category'), tool.category);
  }
  return { ...props, user, view };
}
it('submits an external HTTPS URL and reads the resulting catalog entry', async () => {
  const externalTool = {
    ...tool,
    id: 'external',
    url: 'https://tools.example.com/Tool/?mode=edit#view',
    githubLogin: 'different-contributor',
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ tool: externalTool }, { status: 201 }),
    )
    .mockResolvedValueOnce(Response.json({ tools: [tool, externalTool] }));
  vi.stubGlobal('fetch', fetch);

  const props = await setup(
    {},
    'HTTPS://TOOLS.EXAMPLE.COM:443/app/../Tool/?mode=edit#view',
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Add to catalog', hidden: true }),
  );
  await waitFor(() => expect(props.onSaved).toHaveBeenCalledWith(externalTool));
  expect(fetch).toHaveBeenCalledWith(
    '/api/workbench/v1/tools',
    expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': 'csrf',
      },
      body: JSON.stringify({
        name: externalTool.name,
        description: externalTool.description,
        url: externalTool.url,
        category: externalTool.category,
      }),
    }),
  );
  await expect(getTools()).resolves.toEqual([tool, externalTool]);
});
it('shows the approval error and preserves a rejected external URL', async () => {
  const url = 'https://unapproved.example.com/tool/';
  const message =
    'Submit a URL on your GitHub Pages hostname or an external hostname approved for your account.';
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        Response.json(
          { error: { code: 'source_not_whitelisted', message } },
          { status: 403 },
        ),
      ),
  );
  const props = await setup({}, url);
  fireEvent.click(
    screen.getByRole('button', { name: 'Add to catalog', hidden: true }),
  );
  const alert = await screen.findByRole('alert', { hidden: true });
  expect(alert.textContent).toContain(message);
  expect(
    (screen.getByLabelText('Deployed tool URL') as HTMLInputElement).value,
  ).toBe(url);
  expect((screen.getByLabelText('Tool name') as HTMLInputElement).value).toBe(
    tool.name,
  );
  expect(props.onSaved).not.toHaveBeenCalled();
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
  expect(props.onSaved).not.toHaveBeenCalled();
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
  await waitFor(() => expect(props.onSaved).toHaveBeenCalledWith(tool));
});

it('preserves an edit draft and blocks saving if the recovered user is not the owner', async () => {
  const csrfError = new ApiError(
    'invalid_csrf',
    'CSRF',
    undefined,
    undefined,
    403,
  );
  vi.mocked(updateTool).mockRejectedValue(csrfError);
  const editingTool = { ...tool, createdByContributorId: 'contributor' };
  const { view, user, ...props } = await setup({}, tool.url, editingTool);
  const name = screen.getByLabelText('Tool name') as HTMLInputElement;
  await user.type(name, ' updated');
  const button = screen.getByRole('button', {
    name: 'Save changes',
    hidden: true,
  }) as HTMLButtonElement;
  fireEvent.click(button);
  await waitFor(() =>
    expect(props.auth.handleError).toHaveBeenCalledWith(csrfError),
  );

  const session = props.auth.session!;
  view.rerender(
    <AddToolDialog
      {...props}
      auth={{
        ...props.auth,
        session: { ...session, user: { ...session.user, id: 'other' } },
      }}
    />,
  );
  expect(name.value).toBe(`${tool.name} updated`);
  expect(button.disabled).toBe(true);
  fireEvent.submit(button.closest('form')!);
  expect(updateTool).toHaveBeenCalledOnce();
  expect(props.onSaved).not.toHaveBeenCalled();
});
