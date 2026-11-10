import {
  ArrowUpRight,
  Star,
  Code2,
  FileText,
  Palette,
  Wrench,
} from 'lucide-react';
import type { Tool } from '../types';
const icons = [Code2, FileText, Palette, Wrench];
export function ToolCard({
  tool,
  favorite,
  disabled,
  onFavorite,
  onOpen,
}: {
  tool: Tool;
  favorite: boolean;
  disabled: boolean;
  onFavorite: () => void;
  onOpen: () => void;
}) {
  const index =
    [...tool.category].reduce((n, c) => n + c.charCodeAt(0), 0) % icons.length;
  const Icon = icons[index];
  return (
    <article className="tool-card">
      <div className="card-top">
        <div className={`tool-icon color-${index}`}>
          <Icon size={23} />
        </div>
        <button
          className={`icon-button favorite ${favorite ? 'selected' : ''}`}
          aria-label={`${favorite ? 'Unfavorite' : 'Favorite'} ${tool.name}`}
          aria-pressed={favorite}
          onClick={onFavorite}
        >
          <Star
            size={17}
            fill={favorite ? 'currentColor' : 'none'}
          />
        </button>
      </div>
      <div className="card-content">
        <span className="category-label">{tool.category}</span>
        <h3>
          <button
            disabled={disabled}
            onClick={onOpen}
          >
            {tool.name}
          </button>
        </h3>
        <p>
          {tool.description || 'A useful addition to your everyday toolkit.'}
        </p>
      </div>
      <div className="card-bottom">
        <span title={`Hosted by ${tool.githubLogin}`}>@{tool.githubLogin}</span>
        <button
          className="text-button"
          disabled={disabled}
          onClick={onOpen}
        >
          Open tool <ArrowUpRight size={15} />
        </button>
      </div>
    </article>
  );
}
