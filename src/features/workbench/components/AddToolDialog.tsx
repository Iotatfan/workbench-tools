import { useRef, useState } from 'react';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ui-sdk/react/dialog';
import { Input } from '@ui-sdk/react/input';
import { Textarea } from '@ui-sdk/react/textarea';
import { X, Plus, ArrowUpRight } from 'lucide-react';
import { addTool, ApiError, updateTool } from '../api/toolsClient';
import { validateToolInput } from '../validation/toolInput';
import { useCooldown } from '../hooks/useCooldown';
import type { SessionController } from '../hooks/useSession';
import type { Tool, ToolInput } from '../types';
const messages: Record<string, string> = {
  authentication_required:
    'Your session ended. Sign in as an approved contributor before saving again. Your inputs are still here.',
  contributor_not_whitelisted:
    'This contributor is no longer approved to save tools. You can still use existing tools.',
  invalid_csrf:
    'The session security check failed. Rechecking your session; retry explicitly after it succeeds.',
  tool_already_exists:
    'This URL is already in the shared catalog. Its existing details have been preserved.',
  payload_too_large:
    'The request exceeds 8 KiB. Please shorten the description.',
  rate_limited: 'Too many tool changes. Wait a moment before trying again.',
  tool_not_found:
    'This tool is no longer available to edit. Your inputs are still here.',
  service_unavailable:
    'The catalog service is temporarily unavailable. Your inputs are still here.',
};
export function AddToolDialog({
  auth,
  editingTool,
  returnFocus,
  onClose,
  onSaved,
  onDuplicate,
  onView,
}: {
  auth: SessionController;
  editingTool?: Tool;
  returnFocus?: () => HTMLElement | null;
  onClose: () => void;
  onSaved: (tool: Tool) => void;
  onDuplicate: () => Promise<Tool[] | null>;
  onView: (id: string) => void;
}) {
  const [input, setInput] = useState<ToolInput>({
    name: editingTool?.name ?? '',
    description: editingTool?.description ?? '',
    url: editingTool?.url ?? '',
    category: editingTool?.category ?? '',
  });
  const [fields, setFields] = useState<
    Partial<Record<keyof ToolInput, string>>
  >({});
  const [error, setError] = useState('');
  const [existing, setExisting] = useState<string>();
  const [pending, setPending] = useState(false);
  const [csrfBlocked, setCsrfBlocked] = useState(false);
  const recoveredCsrf = useRef(false);
  const cooldown = useCooldown('create');
  const sessionCooldown = useCooldown('session');
  const submitting = useRef(false);
  const wrongOwner =
    auth.status === 'approved' &&
    editingTool &&
    editingTool.createdByContributorId !== auth.session?.user.id;
  const canSave = auth.status === 'approved' && !!auth.session && !wrongOwner;
  const submitLabel = editingTool ? 'Save changes' : 'Add to catalog';
  const pendingLabel = editingTool ? 'Saving…' : 'Adding…';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (
      submitting.current ||
      cooldown ||
      csrfBlocked ||
      !canSave ||
      !auth.session
    )
      return;
    const checked = validateToolInput(input);
    setFields(checked.errors);
    setError('');
    setExisting(undefined);
    if (Object.keys(checked.errors).length) return;
    if (new TextEncoder().encode(JSON.stringify(checked.value)).length > 8192) {
      setError(messages.payload_too_large);
      return;
    }
    submitting.current = true;
    setPending(true);
    try {
      const { csrfToken } = auth.session;
      const saved = editingTool
        ? await updateTool(editingTool.id, checked.value, csrfToken)
        : await addTool(checked.value, csrfToken);
      onSaved(saved);
    } catch (err) {
      const api = err as ApiError;
      setError(messages[api.code] ?? api.message);
      if (api.fields) setFields(api.fields);
      if (api.code === 'invalid_csrf' && recoveredCsrf.current) {
        setCsrfBlocked(true);
        setError(
          'The session/origin security check still fails. Check the deployment Origin and cookie configuration before reopening the form.',
        );
      } else {
        if (api.code === 'invalid_csrf') recoveredCsrf.current = true;
        await auth.handleError(api);
      }
      if (api.code === 'tool_already_exists') {
        const catalog = await onDuplicate();
        const tool = catalog?.find(
          (t) =>
            t.id !== editingTool?.id &&
            (t.id === api.toolId || t.url === checked.value.url),
        );
        if (tool) setExisting(tool.id);
      }
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }
  return (
    <Dialog
      defaultOpen
      dismissible={!pending}
      closeOnOutsidePress={false}
      onOpenChange={(open, details) => {
        if (!open && submitting.current) details.cancel();
      }}
      onOpenChangeComplete={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogBackdrop className="add-tool-backdrop" />
      <DialogContent
        className="add-tool-dialog"
        initialFocus="#close-add-tool"
        finalFocus={returnFocus}
      >
        <div className="dialog-heading">
          <DialogTitle>{editingTool ? 'Edit tool' : 'Add tool'}</DialogTitle>
          <DialogClose
            id="close-add-tool"
            className="icon-button"
            aria-label="Close dialog"
            disabled={pending}
          >
            <X size={20} />
          </DialogClose>
        </div>
        <DialogDescription className="muted">
          Enter an HTTPS URL from your own GitHub Pages hostname or an external
          hostname approved for your account.
        </DialogDescription>
        <form
          onSubmit={submit}
          noValidate
        >
          {(['url', 'name', 'category', 'description'] as const).map((key) => (
            <label
              className="field"
              key={key}
              htmlFor={`add-${key}`}
            >
              {
                {
                  url: 'Deployed tool URL',
                  name: 'Tool name',
                  category: 'Category',
                  description: 'Description',
                }[key]
              }{' '}
              {key === 'description' && (
                <span className="muted">(optional)</span>
              )}
              {key === 'description' ? (
                <Textarea
                  id={`add-${key}`}
                  rows={3}
                  disabled={pending}
                  value={input[key]}
                  aria-invalid={!!fields[key]}
                  aria-describedby={fields[key] ? `error-${key}` : undefined}
                  onValueChange={(value) =>
                    setInput((current) => ({ ...current, [key]: value }))
                  }
                />
              ) : (
                <Input
                  id={`add-${key}`}
                  type={key === 'url' ? 'url' : 'text'}
                  required
                  disabled={pending}
                  value={input[key]}
                  placeholder={
                    key === 'url' ? 'https://tools.example.com/app/' : undefined
                  }
                  aria-invalid={!!fields[key]}
                  aria-describedby={fields[key] ? `error-${key}` : undefined}
                  onValueChange={(value) =>
                    setInput((current) => ({ ...current, [key]: value }))
                  }
                />
              )}
              {fields[key] && (
                <span
                  className="field-error"
                  id={`error-${key}`}
                >
                  {fields[key]}
                </span>
              )}
            </label>
          ))}
          {wrongOwner && (
            <p
              className="form-note"
              role="status"
            >
              Only the contributor who submitted this tool can edit it.
            </p>
          )}
          {auth.status !== 'approved' && (
            <div
              className="notice warning"
              role="status"
            >
              <div>
                <p>
                  {auth.message ||
                    'An approved contributor session is required.'}
                </p>
                {auth.status === 'signedOut' ? (
                  <p>
                    Copy your inputs before opening <code>/login</code> to sign
                    in again.
                  </p>
                ) : (
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={auth.status === 'checking' || sessionCooldown > 0}
                    onClick={() => void auth.refresh()}
                  >
                    {auth.status === 'checking'
                      ? 'Checking session…'
                      : sessionCooldown
                        ? `Retry in ${sessionCooldown}s`
                        : 'Recheck session'}
                  </button>
                )}
              </div>
            </div>
          )}
          {cooldown > 0 && (
            <p
              className="form-note"
              role="status"
            >
              Tool write rate limit reached. Retry in {cooldown}s.
            </p>
          )}
          {error && (
            <div
              className="notice error"
              role="alert"
            >
              {error}
              {existing && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    onClose();
                    onView(existing);
                  }}
                >
                  View existing tool <ArrowUpRight size={14} />
                </button>
              )}
            </div>
          )}
          <div className="dialog-footer">
            <DialogClose
              className="secondary-button"
              disabled={pending}
            >
              Cancel
            </DialogClose>
            <button
              className="primary-button"
              disabled={pending || !canSave || cooldown > 0 || csrfBlocked}
            >
              {!editingTool && <Plus size={16} />}
              {pending ? pendingLabel : submitLabel}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
