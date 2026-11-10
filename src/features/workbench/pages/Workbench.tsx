import { useCallback, useEffect, useRef, useState } from 'react';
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
import type { Tool } from '../types';
type Section = 'all' | 'favorites' | 'recent';
type Page = 'catalog' | 'login' | 'callback';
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
  const [category, setCategory] = useState('All categories');
  const [adding, setAdding] = useState(false);
  const [active, setActive] = useState<Tool | null>(null);
  const [notice, setNotice] = useState('');
  const [launchPending, setLaunchPending] = useState(false);
  const { value: local, warning } = usePreferences();
  const pending = useRef<Promise<Tool[] | null> | null>(null);
  const lastSuccessfulRead = useRef(0);
  const refresh = useCallback((): Promise<Tool[] | null> => {
    if (pending.current) return pending.current;
    setBusy(true);
    pending.current = getTools()
      .then((list) => {
        lastSuccessfulRead.current = Date.now();
        setTools(list);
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
  async function openAdd() {
    if (auth.status !== 'approved') return;
    const session = await auth.refresh();
    if (session) setAdding(true);
  }
  async function signOut() {
    const confirmed = await auth.signOut();
    if (confirmed) setAdding(false);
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
  const recents = tools.filter((t) =>
    local.recent.some((r) => r.toolId === t.id),
  );
  const categories = [...new Set(tools.map((t) => t.category))].sort((a, b) =>
    a.localeCompare(b),
  );
  const visible = (
    section === 'favorites' ? favorites : section === 'recent' ? recents : tools
  )
    .filter(
      (t) =>
        (category === 'All categories' || t.category === category) &&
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
    setCategory('All categories');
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
            <div className="header-navigation">
              <span className="workspace-label">YOUR WORKSPACE</span>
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
            </div>
            <div className="header-actions">
              <span className="shared-label">
                <span className="status-dot" />
                Shared catalog
              </span>
              <AuthControls
                auth={auth}
                onAdd={() => void openAdd()}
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
              Catalog requests are paused. Retry in {catalogCooldown}s. New
              launches require a successful fresh catalog check.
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
              {error}{' '}
              {loaded &&
                'Showing the last successful catalog. New launches are paused until refresh succeeds.'}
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
              onMode={(mode) =>
                preferencesStore.update((p) => ({
                  ...p,
                  preferences: {
                    ...p.preferences,
                    launchModeByToolId: {
                      ...p.preferences.launchModeByToolId,
                      [active.id]: mode,
                    },
                  },
                }))
              }
              onExternal={() => markRecent(active.id)}
              onBack={() => setActive(null)}
            />
          ) : (
            <>
              <section className="collection-heading">
                <div>
                  <h2>
                    {title}
                    <span className="count-badge">
                      {section === 'favorites'
                        ? favorites.length
                        : section === 'recent'
                          ? recents.length
                          : tools.length}
                    </span>
                  </h2>
                </div>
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
                <label className="search-box">
                  <Search size={18} />
                  <input
                    aria-label="Search tools"
                    placeholder="Search your toolkit…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {query && (
                    <button
                      className="icon-button"
                      aria-label="Clear search"
                      onClick={() => setQuery('')}
                    >
                      <X size={15} />
                    </button>
                  )}
                </label>
                <div className="select-wrap">
                  <select
                    aria-label="Filter category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option>All categories</option>
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                  <ChevronDown size={14} />
                </div>
                <div className="select-wrap">
                  <select
                    aria-label="Sort tools"
                    value={local.preferences.sort}
                    onChange={(e) =>
                      preferencesStore.update((p) => ({
                        ...p,
                        preferences: {
                          ...p.preferences,
                          sort: e.target.value as 'name' | 'recent',
                        },
                      }))
                    }
                  >
                    <option value="name">Name: A–Z</option>
                    <option value="recent">Recently opened</option>
                  </select>
                  <ChevronDown size={14} />
                </div>
                <div
                  className="view-toggle"
                  aria-label="Catalog view"
                >
                  {(
                    [
                      ['grid', Grid2X2],
                      ['list', List],
                    ] as const
                  ).map(([view, Icon]) => (
                    <button
                      key={view}
                      aria-label={`${view} view`}
                      aria-pressed={local.preferences.view === view}
                      className={
                        local.preferences.view === view ? 'active' : ''
                      }
                      onClick={() =>
                        preferencesStore.update((p) => ({
                          ...p,
                          preferences: { ...p.preferences, view },
                        }))
                      }
                    >
                      <Icon size={17} />
                    </button>
                  ))}
                </div>
              </div>
              {!loaded ? (
                <div
                  className="empty-state"
                  role="status"
                >
                  <Wrench size={34} />
                  <h3>
                    {busy
                      ? 'Getting your tools ready…'
                      : 'The catalog could not be loaded.'}
                  </h3>
                  <p>
                    {busy
                      ? 'Connecting to the shared collection.'
                      : 'Use Retry above to reconnect.'}
                  </p>
                </div>
              ) : visible.length === 0 ? (
                <div className="empty-state">
                  <Wrench size={34} />
                  <h3>
                    {!tools.length
                      ? 'A fresh workbench.'
                      : query || category !== 'All categories'
                        ? 'No tools match these filters.'
                        : section === 'favorites'
                          ? 'Keep your best tools close.'
                          : 'Your next task starts here.'}
                  </h3>
                  <p>
                    {!tools.length
                      ? auth.status === 'approved'
                        ? 'Add the first approved tool to the shared collection.'
                        : 'No tools are available yet. Refresh the catalog to check for updates.'
                      : section === 'favorites'
                        ? 'Use the star on a tool to save it here.'
                        : 'Explore all tools or adjust your search.'}
                  </p>
                  {!tools.length && (
                    <CreationAction
                      auth={auth}
                      onAdd={() => void openAdd()}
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
      {adding && (
        <AddToolDialog
          auth={auth}
          onClose={() => setAdding(false)}
          onAdded={(tool) => {
            setTools((p) => [...p.filter((t) => t.id !== tool.id), tool]);
            setAdding(false);
            setNotice(`${tool.name} was added to the shared catalog.`);
            void refreshAfterSubmission();
          }}
          onDuplicate={refreshAfterSubmission}
          onView={(id) => void launch(id)}
        />
      )}
    </div>
  );
}
