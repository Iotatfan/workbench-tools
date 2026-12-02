import { ArrowLeft, ExternalLink, RotateCw } from 'lucide-react';
import { useState } from 'react';
import type { LaunchMode, Tool } from '../types';
export function ToolViewer({
  tool,
  mode,
  onBack,
  onExternal,
  disabled,
}: {
  tool: Tool;
  mode: LaunchMode;
  onBack: () => void;
  onExternal: () => void;
  disabled: boolean;
}) {
  const [revision, setRevision] = useState(0);
  return (
    <section
      className="viewer"
      aria-label={`${tool.name} viewer`}
    >
      <div className="viewer-toolbar">
        <button
          className="secondary-button"
          onClick={onBack}
        >
          <ArrowLeft size={16} />
          Back
        </button>
        <div className="viewer-title">
          <strong>{tool.name}</strong>
          <span className="muted">@{tool.githubLogin}</span>
        </div>
        <button
          className="icon-button"
          disabled={disabled || mode !== 'embedded'}
          onClick={() => setRevision((v) => v + 1)}
          aria-label="Reload embedded tool"
        >
          <RotateCw size={17} />
        </button>
        {!disabled && (
          <a
            className="secondary-button"
            href={tool.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onExternal}
          >
            Open in new tab <ExternalLink size={15} />
          </a>
        )}
      </div>
      {mode === 'embedded' ? (
        <>
          <div className="viewer-note">
            Save your work before leaving this tool.
          </div>
          <iframe
            key={`${tool.id}:${tool.url}:${revision}`}
            src={tool.url}
            title={`${tool.name} — embedded tool`}
            sandbox="allow-scripts allow-same-origin"
            referrerPolicy="no-referrer"
          />
        </>
      ) : (
        <div className="external-state">
          <ExternalLink size={32} />
          <h2>Open this tool in a new tab</h2>
        </div>
      )}
    </section>
  );
}
