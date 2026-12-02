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
import { addTool, ApiError } from '../api/toolsClient';
import { validateToolInput } from '../validation/toolInput';
import { useCooldown } from '../hooks/useCooldown';
import type { SessionController } from '../hooks/useSession';
import type { Tool, ToolInput } from '../types';
const messages: Record<string, string> = {
  authentication_required:
    'Your session ended. Sign in as an approved contributor before submitting again. Your inputs are still here.',
  contributor_not_whitelisted:
    'This contributor is not approved to add tools. You can still use existing tools.',
  invalid_csrf:
    'The session security check failed. Rechecking your session; retry explicitly after it succeeds.',
  source_not_whitelisted:
    'This GitHub hosting account is not whitelisted. Only the catalog owner can maintain approved sources.',
  tool_already_exists:
    'This URL is already in the shared catalog. Its existing details have been preserved.',
  payload_too_large:
    'The submission exceeds 8 KiB. Please shorten the description.',
  rate_limited: 'Too many submissions. Wait a moment before trying again.',
  service_unavailable:
    'The catalog service is temporarily unavailable. Your inputs are still here.',
};
export function AddToolDialog({
  auth,
  returnFocus,
  onClose,
  onAdded,
  onDuplicate,
  onView,
}: {
  auth: SessionController;
  returnFocus?: () => HTMLElement | null;
  onClose: () => void;
  onAdded: (tool: Tool) => void;
  onDuplicate: () => Promise<Tool[] | null>;
  onView: (id: string) => void;
}) {
  const [input, setInput] = useState<ToolInput>({
    name: '',
    description: '',
    url: '',
    category: '',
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
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (
      submitting.current ||
      cooldown ||
      csrfBlocked ||
      auth.status !== 'approved' ||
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
      onAdded(await addTool(checked.value, auth.session.csrfToken));
    } catch (err) {
      const api = err as ApiError;
      setError(messages[api.code] ?? api.message);
      if (api.fields) setFields(api.fields);
      if (api.code === 'invalid_csrf' && recoveredCsrf.current) {
        setCsrfBlocked(true);
        setError(
          'The session/origin security check still fails. Submission is paused. Check the deployment Origin and cookie configuration before reopening the form.',
        );
      } else {
        if (api.code === 'invalid_csrf') recoveredCsrf.current = true;
        await auth.handleError(api);
      }
      if (api.code === 'tool_already_exists') {
        const catalog = await onDuplicate();
        const tool = catalog?.find(
          (t) => t.id === api.toolId || t.url === checked.value.url,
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
          <DialogTitle>Add tool</DialogTitle>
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
          Use an HTTPS GitHub Pages URL from an approved host.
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
                  value={input[key]}
                  placeholder={
                    key === 'url'
                      ? 'https://account.github.io/tool/'
                      : undefined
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
              Submission rate limit reached. Retry in {cooldown}s.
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
              disabled={
                pending ||
                auth.status !== 'approved' ||
                !auth.session ||
                cooldown > 0 ||
                csrfBlocked
              }
            >
              <Plus size={16} />
              {pending ? 'Adding…' : 'Add to catalog'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
