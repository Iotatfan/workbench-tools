import { useEffect, useRef, useState } from 'react';
import { X, Plus, ArrowUpRight } from 'lucide-react';
import { addTool, ApiError } from '../api/toolsClient';
import { validateToolInput } from '../validation/toolInput';
import { loginUrl } from '../api/authClient';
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
  onClose,
  onAdded,
  onDuplicate,
  onView,
}: {
  auth: SessionController;
  onClose: () => void;
  onAdded: (tool: Tool) => void;
  onDuplicate: () => Promise<Tool[] | null>;
  onView: (id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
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
  const [confirmLogin, setConfirmLogin] = useState(false);
  const [csrfBlocked, setCsrfBlocked] = useState(false);
  const recoveredCsrf = useRef(false);
  const cooldown = useCooldown('create');
  const sessionCooldown = useCooldown('session');
  const submitting = useRef(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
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
    <dialog
      ref={dialog}
      onCancel={(e) => {
        if (pending) e.preventDefault();
        else onClose();
      }}
      aria-labelledby="add-title"
    >
      <div className="dialog-heading">
        <div>
          <span className="eyebrow">GROW THE COLLECTION</span>
          <h2 id="add-title">A useful tool belongs here.</h2>
        </div>
        <button
          className="icon-button"
          aria-label="Close dialog"
          disabled={pending}
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      <p className="muted">
        Add to the shared catalog. Once accepted, this tool is visible to
        everyone. Only approved GitHub contributors can add tools. The hosting
        source must be approved separately.
      </p>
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
            {key === 'description' && <span className="muted">(optional)</span>}
            {key === 'description' ? (
              <textarea
                id={`add-${key}`}
                rows={3}
                value={input[key]}
                aria-invalid={!!fields[key]}
                aria-describedby={fields[key] ? `error-${key}` : undefined}
                onChange={(e) => setInput({ ...input, [key]: e.target.value })}
              />
            ) : (
              <input
                id={`add-${key}`}
                type={key === 'url' ? 'url' : 'text'}
                required
                value={input[key]}
                placeholder={
                  key === 'url'
                    ? 'https://account.github.io/tool/'
                    : key === 'category'
                      ? 'e.g. Developer'
                      : 'e.g. JSON Formatter'
                }
                aria-invalid={!!fields[key]}
                aria-describedby={fields[key] ? `error-${key}` : undefined}
                onChange={(e) => setInput({ ...input, [key]: e.target.value })}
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
        <p className="form-note">
          Only deployed HTTPS GitHub Pages URLs are supported. The server checks
          whether the hosting account is approved. Adding a URL does not deploy
          its code.
        </p>
        {auth.status !== 'approved' && (
          <div
            className="notice warning"
            role="status"
          >
            <div>
              <p>
                {auth.message ||
                  'An approved contributor session is required to submit. Your inputs remain in this tab.'}
              </p>
              {auth.status === 'signedOut' ? (
                <>
                  <p>
                    Continuing to GitHub leaves this page and discards this
                    draft. Copy your inputs first, or cancel to stay here.
                  </p>
                  <a
                    className="secondary-button"
                    href={loginUrl}
                    onClick={(e) => {
                      if (!confirmLogin) {
                        e.preventDefault();
                        setConfirmLogin(true);
                      }
                    }}
                  >
                    {confirmLogin
                      ? 'Continue to GitHub'
                      : 'Sign in with GitHub'}
                  </a>
                  {confirmLogin && (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => setConfirmLogin(false)}
                    >
                      Stay with draft
                    </button>
                  )}
                </>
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
          <button
            type="button"
            className="secondary-button"
            disabled={pending}
            onClick={onClose}
          >
            Cancel
          </button>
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
    </dialog>
  );
}
