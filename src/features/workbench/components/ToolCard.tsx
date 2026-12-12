import { useId } from 'react';
import { Star } from 'lucide-react';
import type { Tool } from '../types';

export function ToolCard({
  tool,
  favorite,
  disabled,
  onFavorite,
  onOpen,
  onEdit,
}: {
  tool: Tool;
  favorite: boolean;
  disabled: boolean;
  onFavorite: () => void;
  onOpen: () => void;
  onEdit?: () => void;
}) {
  const nameId = useId();
  const metadataId = useId();
  const descriptionId = useId();

  return (
    <article className="tool-card">
      <button
        type="button"
        className="tool-card-open"
        aria-labelledby={nameId}
        aria-describedby={
          tool.description ? `${metadataId} ${descriptionId}` : metadataId
        }
        disabled={disabled}
        onClick={onOpen}
      >
        <span className="tool-card-summary">
          <span
            id={nameId}
            className="tool-card-name"
          >
            {tool.name}
          </span>
          <span
            id={metadataId}
            className="tool-card-meta"
          >
            <span>{tool.category}</span>
            <span title={`GitHub account @${tool.githubLogin}`}>
              @{tool.githubLogin}
            </span>
          </span>
        </span>
        {tool.description && (
          <span
            id={descriptionId}
            className="tool-card-description"
          >
            {tool.description}
          </span>
        )}
      </button>
      <div className="tool-card-actions">
        {onEdit && (
          <button
            type="button"
            id={`edit-tool-${tool.id}`}
            className="tool-card-edit icon-button"
            aria-label={`Edit ${tool.name}`}
            onClick={onEdit}
          >
            Edit
          </button>
        )}
        <button
          type="button"
          className={`icon-button favorite ${favorite ? 'selected' : ''}`}
          aria-label={`${favorite ? 'Unfavorite' : 'Favorite'} ${tool.name}`}
          aria-pressed={favorite}
          onClick={onFavorite}
        >
          <Star
            size={17}
            fill={favorite ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        </button>
      </div>
    </article>
  );
}
