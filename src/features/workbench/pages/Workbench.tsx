import { useCallback, useEffect, useRef, useState } from 'react';
import { Input, InputClear, InputGroup } from '@ui-sdk/react/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import {
  Check,
  ChevronDown,
  Clock3,
  Grid2X2,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  Star,
  Wrench,
  X,
} from 'lucide-react';
import { getTools } from '../api/toolsClient';
import { useCooldown } from '../hooks/useCooldown';
import { useSession } from '../hooks/useSession';
import { AuthControls, CreationAction } from '../components/AuthControls';
import { AuthCallback } from './AuthCallback';
import { Login } from './Login';
import { preferencesStore, usePreferences } from '../storage/preferencesStore';
import { AddToolDialog } from '../components/AddToolDialog';
import { ToolCard } from '../components/ToolCard';
import { ToolViewer } from '../components/ToolViewer';
import type { LocalPreferences, Tool } from '../types';
type Section = 'all' | 'favorites' | 'recent';
type Page = 'catalog' | 'login' | 'callback';
type ToolDialog =
  | { source: 'header' | 'empty' }
  | { source: 'edit'; tool: Tool };
type CatalogPreferences = LocalPreferences['preferences'];
const sortOptions: { value: CatalogPreferences['sort']; label: string }[] = [
  { value: 'name', label: 'Name: A–Z' },
  { value: 'recent', label: 'Recently opened' },
];

function CatalogSelect<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <Select
      items={options}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <SelectTrigger
        className="catalog-select"
        aria-label={label}
      >
        <SelectValue />
        <ChevronDown
          size={14}
          aria-hidden="true"
        />
      </SelectTrigger>
      <SelectContent
        className="catalog-select-menu"
        align="start"
        sideOffset={4}
      >
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
const currentPage = (): Page => {
  if (window.location.pathname === '/login') return 'login';
  if (window.location.pathname === '/auth/callback') return 'callback';
  return 'catalog';
};

export function Workbench() {
  const auth = useSession();
  const catalogCooldown = useCooldown('catalog');
  const [page, setPage] = useState(currentPage);
  const finishAuthPage = useCallback(() => {
    window.history.replaceState(null, '', '/');
    setPage('catalog');
  }, []);
  useEffect(() => {
    const onPopState = () => setPage(currentPage());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [tools, setTools] = useState<Tool[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [section, setSection] = useState<Section>('all');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [toolDialog, setToolDialog] = useState<ToolDialog | null>(null);
  const [active, setActive] = useState<Tool | null>(null);
  const [notice, setNotice] = useState('');
  const [launchPending, setLaunchPending] = useState(false);
  const { value: local, warning } = usePreferences();
  const pending = useRef<Promise<Tool[] | null> | null>(null);
  const lastSuccessfulRead = useRef(0);
  const catalogVersion = useRef(0);
  const refresh = useCallback((): Promise<Tool[] | null> => {
    if (pending.current) return pending.current;
    const version = catalogVersion.current;
    setBusy(true);
    pending.current = getTools()
      .then((list) => {
        if (version !== catalogVersion.current) return null;
        lastSuccessfulRead.current = Date.now();
        setTools(list);
        setCategory((current) =>
          list.some((tool) => tool.category === current) ? current : '',
        );
        setLoaded(true);
        setError('');
        setActive((current) => {
          if (!current) return null;
          const fresh = list.find((t) => t.id === current.id);
          if (!fresh) return null;
          // A changed URL must pass a new explicit launch, never silently navigate an active frame.
          return fresh.url === current.url ? fresh : null;
        });
        return list;
      })
      .catch((err) => {
        if (version !== catalogVersion.current) return null;
        setError(
          err instanceof Error
            ? err.message
            : 'Catalog unavailable. Please retry.',
        );
        return null;
      })
      .finally(() => {
        pending.current = null;
        setBusy(false);
      });
    return pending.current;
  }, []);
  const refreshAfterSubmission = async () => {
    if (pending.current) await pending.current;
    return refresh();
  };
  useEffect(() => {
    void refresh();
    const focus = () => {
      if (Date.now() - lastSuccessfulRead.current >= 5000) void refresh();
    };
    window.addEventListener('focus', focus);
    return () => window.removeEventListener('focus', focus);
  }, [refresh]);
  async function openAdd(source: 'header' | 'empty') {
    if (auth.status !== 'approved') return;
    const session = await auth.refresh();
    if (session) setToolDialog({ source });
  }
  async function signOut() {
    const confirmed = await auth.signOut();
    if (confirmed) setToolDialog(null);
  }
  function acceptSavedTool(tool: Tool) {
    // Ignore any read that started before the save was confirmed.
    catalogVersion.current++;
    setTools((current) => [
      ...current.filter((entry) => entry.id !== tool.id),
      tool,
    ]);
    setActive((current) => {
      if (current?.id !== tool.id) return current;
      return current.url === tool.url ? tool : null;
    });
    setToolDialog(null);
    setNotice(
      toolDialog?.source === 'edit'
        ? `${tool.name} was updated.`
        : `${tool.name} was added to the shared catalog.`,
    );
    void refreshAfterSubmission();
  }
  const markRecent = (id: string) =>
    preferencesStore.update((p) => ({
      ...p,
      recent: [
        { toolId: id, openedAt: new Date().toISOString() },
        ...p.recent.filter((r) => r.toolId !== id),
      ].slice(0, 30),
    }));
  async function launch(id: string) {
    if (launchPending) return;
    setLaunchPending(true);
    const list = await refresh();
    const tool = list?.find((t) => t.id === id);
    if (tool && new URL(tool.url).origin !== window.location.origin) {
      setActive(tool);
      markRecent(id);
    } else if (list)
      setNotice(
        tool
          ? 'This tool must be hosted on a different origin from Workbench.'
          : 'This tool is no longer available in the catalog.',
      );
    setLaunchPending(false);
  }
  const favorites = tools.filter((t) => local.favoriteIds.includes(t.id));
  const contributorId =
    auth.status === 'approved' ? auth.session?.user.id : undefined;
  const recents = tools.filter((t) =>
    local.recent.some((r) => r.toolId === t.id),
  );
  const categoryOptions = [
    { value: '', label: 'All categories' },
    ...[...new Set(tools.map((tool) => tool.category))]
      .sort((a, b) => a.localeCompare(b))
      .map((category) => ({ value: category, label: category })),
  ];
  const visible = (
    section === 'favorites' ? favorites : section === 'recent' ? recents : tools
  )
    .filter(
      (t) =>
        (!category || t.category === category) &&
        `${t.name} ${t.description} ${t.category} ${t.githubLogin}`
          .toLocaleLowerCase()
          .includes(query.toLocaleLowerCase()),
    )
    .sort((a, b) => {
      if (local.preferences.sort === 'recent' || section === 'recent') {
        const time = (id: string) =>
          Date.parse(
            local.recent.find((r) => r.toolId === id)?.openedAt ?? '',
          ) || 0;
        if (time(b.id) !== time(a.id)) return time(b.id) - time(a.id);
      }
      return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
    });
  const navigate = (next: Section) => {
    if (page !== 'catalog') finishAuthPage();
    setSection(next);
    setActive(null);
    setCategory('');
    setQuery('');
  };
  const title =
    section === 'favorites'
      ? 'Your favorites'
      : section === 'recent'
        ? 'Recently opened'
        : 'All tools';
  return (
    <div className="app-shell">
      <div className="main-shell">
        <header className="topbar">
          <div className="header-content">
            <nav
              className="header-nav"
              aria-label="Tool collections"
            >
              {(
                [
                  ['all', LayoutGrid, 'All tools', tools.length],
                  ['favorites', Star, 'Favorites', favorites.length],
                  ['recent', Clock3, 'Recents', recents.length],
                ] as const
              ).map(([key, Icon, label, count]) => (
                <button
                  key={key}
                  className={`nav-item ${section === key ? 'active' : ''}`}
                  aria-current={section === key ? 'page' : undefined}
                  onClick={() => navigate(key)}
                >
                  <Icon size={18} />
                  {label}
                  <span>{count}</span>
                </button>
              ))}
            </nav>
            <div className="header-actions">
              <AuthControls
                auth={auth}
                onAdd={() => void openAdd('header')}
                onSignOut={() => void signOut()}
              />
            </div>
          </div>
        </header>
        <main>
          {catalogCooldown > 0 && (
            <div
              className="notice warning"
              role="status"
            >
              Catalog paused. Retry in {catalogCooldown}s to open tools.
            </div>
          )}
          {warning && (
            <div
              className="notice warning"
              role="status"
            >
              {warning}
            </div>
          )}
          {error && (
            <div
              className="notice error"
              role="alert"
            >
              {error} {loaded && 'Refresh the catalog to open tools.'}
              <button
                className="text-button"
                disabled={busy || catalogCooldown > 0}
                onClick={() => void refresh()}
              >
                Retry
              </button>
            </div>
          )}
          {notice && (
            <div
              className="notice"
              role="status"
            >
              <Check size={16} />
              {notice}
              <button
                className="icon-button"
                aria-label="Dismiss notification"
                onClick={() => setNotice('')}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {page === 'login' ? (
            <Login
              auth={auth}
              onDone={finishAuthPage}
            />
          ) : page === 'callback' ? (
            <AuthCallback
              auth={auth}
              onDone={finishAuthPage}
            />
          ) : active ? (
            <ToolViewer
              tool={active}
              disabled={!!error || busy}
              mode={
                local.preferences.launchModeByToolId[active.id] ?? 'embedded'
              }
              onExternal={() => markRecent(active.id)}
              onBack={() => setActive(null)}
            />
          ) : (
            <>
              <section className="collection-heading">
                <h1>{title}</h1>
                <button
                  className="refresh-button"
                  disabled={busy || catalogCooldown > 0}
                  onClick={() => void refresh()}
                >
                  <RefreshCw
                    size={15}
                    className={busy ? 'spin' : ''}
                  />
                  {busy ? 'Refreshing' : 'Refresh'}
                </button>
              </section>
              <div className="filter-bar">
                <InputGroup className="search-box">
                  <Search
                    size={18}
                    aria-hidden="true"
                  />
                  <Input
                    aria-label="Search tools"
                    placeholder="Search tools"
                    value={query}
                    onValueChange={setQuery}
                  />
                  <InputClear
                    className="icon-button"
                    aria-label="Clear search"
                  >
                    <X
                      size={15}
                      aria-hidden="true"
                    />
                  </InputClear>
                </InputGroup>
                <CatalogSelect
                  label="Filter category"
                  options={categoryOptions}
                  value={category}
                  onChange={setCategory}
                />
                <CatalogSelect
                  label="Sort tools"
                  options={sortOptions}
                  value={local.preferences.sort}
                  onChange={(sort) =>
                    preferencesStore.update((p) => ({
                      ...p,
                      preferences: { ...p.preferences, sort },
                    }))
                  }
                />
                <SegmentedControl<CatalogPreferences['view']>
                  className="view-toggle"
                  aria-label="Catalog view"
                  value={local.preferences.view}
                  onValueChange={(view) => {
                    if (!view) return;
                    preferencesStore.update((p) => ({
                      ...p,
                      preferences: { ...p.preferences, view },
                    }));
                  }}
                >
                  {(
                    [
                      ['grid', Grid2X2],
                      ['list', List],
                    ] as const
                  ).map(([view, Icon]) => (
                    <SegmentedControlItem
                      key={view}
                      aria-label={`${view} view`}
                      value={view}
                    >
                      <Icon
                        size={17}
                        aria-hidden="true"
                      />
                    </SegmentedControlItem>
                  ))}
                </SegmentedControl>
              </div>
              {!loaded ? (
                <div
                  className="empty-state"
                  role="status"
                >
                  <Wrench size={34} />
                  <h2>
                    {busy || !error ? 'Loading tools…' : 'Catalog unavailable'}
                  </h2>
                </div>
              ) : visible.length === 0 ? (
                <div className="empty-state">
                  <Wrench size={34} />
                  <h2>
                    {!tools.length
                      ? 'No tools yet'
                      : query || category
                        ? 'No tools match these filters.'
                        : section === 'favorites'
                          ? 'No favorites yet'
                          : 'No recently opened tools'}
                  </h2>
                  {tools.length > 0 &&
                    !query &&
                    !category &&
                    section === 'favorites' && (
                      <p>Star a tool to save it here.</p>
                    )}
                  {!tools.length && (
                    <CreationAction
                      auth={auth}
                      onAdd={() => void openAdd('empty')}
                      id="add-tool-empty"
                    />
                  )}
                </div>
              ) : (
                <div
                  className={`tool-collection ${local.preferences.view}`}
                  aria-label="Tools"
                >
                  {visible.map((tool) => (
                    <ToolCard
                      key={tool.id}
                      tool={tool}
                      disabled={
                        !!error || launchPending || busy || catalogCooldown > 0
                      }
                      favorite={local.favoriteIds.includes(tool.id)}
                      onEdit={
                        contributorId &&
                        tool.createdByContributorId === contributorId
                          ? () => setToolDialog({ source: 'edit', tool })
                          : undefined
                      }
                      onFavorite={() =>
                        preferencesStore.update((p) => ({
                          ...p,
                          favoriteIds: p.favoriteIds.includes(tool.id)
                            ? p.favoriteIds.filter((id) => id !== tool.id)
                            : [...p.favoriteIds, tool.id],
                        }))
                      }
                      onOpen={() => void launch(tool.id)}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </main>
      </div>
      {toolDialog && (
        <AddToolDialog
          auth={auth}
          editingTool={
            toolDialog.source === 'edit' ? toolDialog.tool : undefined
          }
          returnFocus={() =>
            document.getElementById(
              toolDialog.source === 'edit'
                ? `edit-tool-${toolDialog.tool.id}`
                : `add-tool-${toolDialog.source}`,
            ) ??
            (toolDialog.source === 'edit'
              ? document.querySelector<HTMLInputElement>('.search-box input')
              : null) ??
            document.getElementById('add-tool-header') ??
            document.querySelector<HTMLButtonElement>('.header-nav .active')
          }
          onClose={() => setToolDialog(null)}
          onSaved={acceptSavedTool}
          onDuplicate={refreshAfterSubmission}
          onView={(id) => void launch(id)}
        />
      )}
    </div>
  );
}
