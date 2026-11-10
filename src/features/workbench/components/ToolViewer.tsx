import { ArrowLeft, ExternalLink, RotateCw } from 'lucide-react';
import { useState } from 'react';
import type { LaunchMode, Tool } from '../types';
export function ToolViewer({
  tool,
  mode,
  onMode,
  onBack,
  onExternal,
  disabled,
}: {
  tool: Tool;
  mode: LaunchMode;
  onMode: (mode: LaunchMode) => void;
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
          Back to tools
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
            Open externally <ExternalLink size={15} />
          </a>
        )}
      </div>
      <div className="viewer-note">
        Embedded tools may appear blank or be blocked by browser privacy
        settings. Use Open externally if needed. Leaving or switching tools can
        lose unsaved work.
      </div>
      <div className="launch-options">
        <span>Preferred launch:</span>
        <button
          className={mode === 'embedded' ? 'active' : ''}
          disabled={disabled}
          onClick={() => onMode('embedded')}
        >
          Embedded
        </button>
        <button
          className={mode === 'external' ? 'active' : ''}
          disabled={disabled}
          onClick={() => onMode('external')}
        >
          External
        </button>
      </div>
      {mode === 'embedded' ? (
        <iframe
          key={`${tool.id}:${tool.url}:${revision}`}
          src={tool.url}
          title={`${tool.name} — embedded tool`}
          sandbox="allow-scripts allow-same-origin"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="external-state">
          <ExternalLink size={32} />
          <h2>Ready in a new tab.</h2>
          <p>Use Open externally above to launch {tool.name}.</p>
          <p className="muted">
            Your tool’s inputs and outputs stay with its website.
          </p>
        </div>
      )}
    </section>
  );
}
