import type { Project } from '../../src/shared/types';
import { ShortcutHelp } from './ShortcutHelp';

type ProjectLink = { project: Project; initials: string; color: string };

export function AppSidebar({ username, projectLinks, projectsLoading, route, projectHref, shortcutsKey, onJumpTo, onCreateProject, onNewView, onLogout }: {
  username: string;
  projectLinks: ProjectLink[];
  projectsLoading: boolean;
  route: { projectId?: number; viewId?: number; issue?: string };
  projectHref: (projectId: number, viewId?: number) => string;
  /** Renders the shortcut help trigger when set; changing it resets the help dialog. */
  shortcutsKey?: string;
  onJumpTo: () => void;
  onCreateProject: () => void;
  onNewView: (projectId: number) => void;
  onLogout: () => void;
}) {
  return <aside className="sidebar">
    <div className="sidebar-brand">
      <a className="brand" href="#"><span className="brand-mark">i</span>issues</a>
      <span className="avatar" aria-hidden="true" title={username}>{username.slice(0, 1).toUpperCase()}</span>
    </div>
    <button type="button" className="jump-to" aria-keyshortcuts="P" onClick={onJumpTo}>
      <span aria-hidden="true">⌕</span><span className="jump-to-label">Jump to…</span><kbd aria-hidden="true">P</kbd>
    </button>
    <div className="sidebar-heading"><span>Projects</span><button className="ghost" aria-label="Create project" onClick={onCreateProject}>+</button></div>
    <nav aria-label="Projects">{projectLinks.map(({ project: p, initials, color }) => {
      const expanded = route.projectId === p.projectId;
      const actionsId = 'project-actions-' + p.projectId;
      return <div className="project-nav-group" key={p.projectId}>
        <div className={'project-row' + (expanded && !route.viewId ? ' selected' : '')}>
          <a className="project-link" href={projectHref(p.projectId)}
            aria-expanded={expanded} aria-current={expanded && !route.viewId && !route.issue ? 'page' : undefined}>
            <span className="project-icon" aria-hidden="true" style={{ backgroundColor: color }}>{initials}</span>
            <strong>{p.title}</strong><small>{p.key}</small>
          </a>
          <button type="button" className="ghost project-actions-trigger" aria-label={'Actions for ' + p.title + ' (' + p.key + ')'} popoverTarget={actionsId}>⋯</button>
          <div id={actionsId} className="project-actions" popover="auto">
            <button type="button" className="ghost" onClick={event => {
              event.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover();
              onNewView(p.projectId);
            }}>New view</button>
          </div>
        </div>
        {expanded && p.views.length > 0 && <div className="project-views">{p.views.map(v => <a key={v.viewId} className={'view-link ' + (route.viewId === v.viewId ? 'selected' : '')} aria-current={route.viewId === v.viewId ? 'page' : undefined} href={projectHref(p.projectId, v.viewId)}>{v.title}</a>)}</div>}
      </div>;
    })}</nav>
    {!projectLinks.length && <p className="sidebar-empty muted small">{projectsLoading ? 'Loading projects…' : 'Your projects will appear here.'}</p>}
    <div className="sidebar-footer">
      {shortcutsKey && <ShortcutHelp key={shortcutsKey} />}
      <div className="user-row"><span className="username">{username}</span><button className="ghost" onClick={onLogout}>Log out</button></div>
    </div>
  </aside>;
}
