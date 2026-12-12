export type Tool = {
  id: string;
  name: string;
  description: string;
  url: string;
  category: string;
  githubLogin: string;
  createdAt: string;
  createdByContributorId?: string;
};
export type ToolInput = Pick<Tool, 'name' | 'description' | 'url' | 'category'>;
export type LaunchMode = 'embedded' | 'external';
export type Session = {
  user: { id: string; githubUserId: string; githubLogin: string };
  csrfToken: string;
};
export type LocalPreferences = {
  schemaVersion: 1;
  favoriteIds: string[];
  recent: { toolId: string; openedAt: string }[];
  preferences: {
    view: 'grid' | 'list';
    sort: 'name' | 'recent';
    launchModeByToolId: Record<string, LaunchMode>;
  };
};
