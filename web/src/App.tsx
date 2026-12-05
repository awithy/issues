import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ApiClient, ApiError } from '../../src/shared/client';
import { DEFAULT_STATUSES, ISSUE_PAGE_SIZES, type IssuePageSize, type IssueSort, type IssueSortColumn, type Issue, type Project, type ProjectView, type ViewInput } from '../../src/shared/types';
import { ErrorNotice, Modal, message } from './ui';
import { IssueDetail } from './IssueDetail';
import { QuickCreateIssue, type IssueDraft } from './QuickCreateIssue';
import { IssueStatusPicker } from './IssueStatusPicker';
import { AddSubTasks } from './AddSubTasks';
import { IssueTypeIcon } from './IssueTypeIcon';
import { ProjectSettings } from './ProjectSettings';
import { ViewSettings } from './ViewSettings';
import { ShortcutHelp } from './ShortcutHelp';
import { ProjectPicker } from './ProjectPicker';
import { projectsWithIcons } from './projectIcons';
import { groupIssueRows } from './issueRows';
import { useIssueTableScroll } from './useIssueTableScroll';
import { useIssueTableKeyboard } from './useIssueTableKeyboard';
import { IssueBoard } from './IssueBoard';
function readRoute() {
  const match = location.hash.match(/^#\/projects\/(\d+)(?:\/views\/(\d+))?(\/board)?(?:\/issues\/([^/]+))?$/);
  return { projectId: match ? Number(match[1]) : undefined, viewId: match?.[2] ? Number(match[2]) : undefined, board: !!match?.[3], issue: match?.[4] };
}
function projectPath(projectId: number, viewId?: number, issue?: string, board = false) { return '/projects/' + projectId + (viewId ? '/views/' + viewId : '') + (board ? '/board' : '') + (issue ? '/issues/' + issue : ''); }
function navigate(projectId?: number, issue?: string, viewId?: number, board = false) { location.hash = projectId ? projectPath(projectId, viewId, issue, board) : ''; }
export function App() {
  const [projectRevision, setProjectRevision] = useState(0);
  const api = useMemo(() => new ApiClient('/api', undefined, undefined, () => setProjectRevision(r => r + 1)), []);
  const projectRequest = useRef(0);
  const [username, setUsername] = useState<string>();
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const [saveNotice, setSaveNotice] = useState<{ text: string }>();
  useEffect(() => {
    if (!saveNotice) return;
    const timeout = window.setTimeout(() => setSaveNotice(undefined), 3_000);
    return () => window.clearTimeout(timeout);
  }, [saveNotice]);
  const [route, setRoute] = useState(readRoute);
  const [projects, setProjects] = useState<Project[]>([]);
  const projectLinks = useMemo(() => projectsWithIcons(projects), [projects]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [issues, setIssues] = useState<Issue[]>([]);
  const issueRows = useMemo(() => groupIssueRows(issues), [issues]);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<IssueSort>({ sortBy: 'status', sortDirection: 'asc' });
  function sortIssues(sortBy: IssueSortColumn) {
    setSort(previous => ({ sortBy, sortDirection: previous.sortBy === sortBy && previous.sortDirection === 'asc' ? 'desc' : 'asc' }));
    setPage(1);
  }
  const [pageSize, setPageSize] = useState<IssuePageSize>(100);
  const [total, setTotal] = useState(0);
  const [complete, setComplete] = useState(0);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [labelFilters, setLabelFilters] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [changing, setChanging] = useState<number>();
  const [statusPickerIssue, setStatusPickerIssue] = useState<Issue>();
  const [statusPickerNextIssueId, setStatusPickerNextIssueId] = useState<number>();
  async function changeIssueStatus(issue: Issue, statusId: number) {
    setChanging(issue.issueId); setError('');
    try {
      const updated = await api.updateIssue(issue.issueId, { statusId });
      setIssues(previous => previous.map(i => i.issueId === issue.issueId ? updated : i));
      setRevision(r => r + 1);
    } finally { setChanging(undefined); }
  }
  const [createProject, setCreateProject] = useState(false);
  const [quickCreate, setQuickCreate] = useState(false);
  const [projectPicker, setProjectPicker] = useState(false);
  const [newIssueDraft, setNewIssueDraft] = useState<{ hash: string; values: IssueDraft }>();
  const [subTaskParent, setSubTaskParent] = useState<Issue>();
  const [settings, setSettings] = useState(false);
  const [viewEditor, setViewEditor] = useState<{ projectId: number; view?: ProjectView; initialView?: ViewInput }>();
  const project = projects.find(p => p.projectId === route.projectId);
  const view = project?.views.find(v => v.viewId === route.viewId);
  const viewMissing = !!route.viewId && !!project && !view;
  const tableKey = username && project && !viewMissing ? projectPath(project.projectId, route.viewId, undefined, route.board) : undefined;
  const boardColumns = project ? project.issueStatuses.filter(s => !view?.filters.statusIds.length || view.filters.statusIds.includes(s.statusId)) : [];
  const issueHref = (issue: Issue) => '#' + projectPath(project!.projectId, route.viewId, issue.issueKey, route.board);
  const tableRef = useIssueTableScroll(tableKey, route.issue);
  const { selectedIssueId, setSelectedIssueId } = useIssueTableKeyboard({
    tableKey, tableRef, rows: route.board ? [] : issueRows, enabled: !!tableKey && !route.issue, loading,
    onCreate: () => setQuickCreate(true),
    onSwitchProject: () => setProjectPicker(true),
    onOpen: issue => navigate(project!.projectId, issue.issueKey, route.viewId, route.board),
    onChangeStatus: issue => { if (changing === undefined) setStatusPickerIssue(issue); },
    onAddSubTasks: setSubTaskParent,
    onAdjustPriority: async (issue, delta) => {
      setError('');
      try { await api.adjustIssuePriority(issue.issueId, delta); setRevision(r => r + 1); }
      catch (error) { setError(message(error)); }
    },
  });
  const editorProject = projects.find(p => p.projectId === viewEditor?.projectId);
  useEffect(() => {
    const listener = () => {
      const hash = location.hash;
      setRoute(readRoute()); setError(''); setQuickCreate(false); setProjectPicker(false);
      setNewIssueDraft(draft => draft?.hash === hash ? draft : undefined);
    };
    addEventListener('hashchange', listener); return () => removeEventListener('hashchange', listener);
  }, []);
  useEffect(() => {
    let active = true;
    api.me().then(user => { if (active) setUsername(user.username); })
      .catch(error => { if (active && !(error instanceof ApiError && error.status === 401)) setError(message(error)); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [api]);
  const refreshProjects = useCallback(async () => {
    const request = ++projectRequest.current;
    const list = await api.projects('recent');
    if (request === projectRequest.current) setProjects(list);
    return list;
  }, [api]);
  useEffect(() => {
    if (!username) return;
    let active = true; setProjectsLoading(true);
    refreshProjects().then(list => { if (active && !readRoute().projectId && list.length) navigate(list[0].projectId); })
      .catch(error => { if (active) setError(message(error)); }).finally(() => { if (active) setProjectsLoading(false); });
    return () => { active = false; ++projectRequest.current; };
  }, [username, refreshProjects, projectRevision]);
  useEffect(() => { setSearch(''); setStatusFilter(''); setLabelFilters([]); setPage(1); setSettings(false); setViewEditor(undefined); }, [route.projectId, route.viewId]);
  useEffect(() => {
    if (!username || !project || viewMissing) { setIssues([]); setTotal(0); setComplete(0); return; }
    let active = true; setLoading(true);
    const timeout = setTimeout(() => {
      if (route.board) {
        // The board shows every matching issue in workflow/priority order, without pagination.
        api.issues(project.projectId, { search, labels: labelFilters, viewId: route.viewId, includeSubTasks: true, sortBy: 'status', sortDirection: 'asc' })
          .then(list => {
            if (!active) return;
            setIssues(list); setTotal(list.length); setComplete(list.filter(i => i.status.isComplete).length);
          }).catch(error => { if (active) setError(message(error)); })
          .finally(() => { if (active) setLoading(false); });
        return;
      }
      api.issuesPage(project.projectId, { page, pageSize }, { search, statusId: statusFilter ? Number(statusFilter) : undefined, labels: labelFilters, viewId: route.viewId, includeSubTasks: true, ...sort })
        .then(result => {
          if (!active) return;
          setIssues(result.items); setTotal(result.total); setComplete(result.complete); setPage(result.page);
        }).catch(error => { if (active) setError(message(error)); })
        .finally(() => { if (active) setLoading(false); });
    }, 150);
    return () => { active = false; clearTimeout(timeout); };
  }, [api, username, project?.projectId, route.issue, route.viewId, route.board, viewMissing, search, statusFilter, labelFilters, page, pageSize, sort, revision]);
  useEffect(() => {
    if (statusPickerIssue || loading || statusPickerNextIssueId === undefined) return;
    const row = tableRef.current?.querySelector<HTMLTableRowElement>(`tr[data-issue-id="${statusPickerNextIssueId}"]`);
    setSelectedIssueId(row ? statusPickerNextIssueId : undefined);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    setStatusPickerNextIssueId(undefined);
  }, [statusPickerIssue, loading, statusPickerNextIssueId, tableRef, setSelectedIssueId]);
  if (checking) return <div className="loading-screen">Loading Issues…</div>;
  if (!username) return <Login api={api} initialError={error} onLogin={user => { setError(''); setUsername(user); }} />;
  return <div className="app-shell">
    <header className="app-header"><a className="brand" href="#"><span className="brand-mark">i</span>issues</a>
      <div className="user-menu"><span className="avatar">{username.slice(0, 1).toUpperCase()}</span><span>{username}</span><button className="ghost" onClick={async () => {
        try { await api.logout(); setUsername(undefined); setProjects([]); setIssues([]); setError(''); } catch (error) { setError(message(error)); }
      }}>Log out</button></div>
    </header>
    <div className="workspace"><aside className="sidebar"><div className="sidebar-heading"><span>PROJECTS</span><button className="ghost" aria-label="Create project" onClick={() => setCreateProject(true)}>+</button></div>
      <nav aria-label="Projects">{projectLinks.map(({ project: p, initials, color }) => {
        const expanded = route.projectId === p.projectId;
        const actionsId = 'project-actions-' + p.projectId;
        return <div className="project-nav-group" key={p.projectId}>
          <div className={'project-row' + (expanded && !route.viewId ? ' selected' : '')}>
            <a className="project-link" href={'#' + projectPath(p.projectId)}
              aria-expanded={expanded} aria-current={expanded && !route.viewId && !route.issue ? 'page' : undefined}>
              <span className="project-icon" aria-hidden="true" style={{ backgroundColor: color }}>{initials}</span>
              <strong>{p.title}</strong><small>{p.key}</small>
            </a>
            <button type="button" className="ghost project-actions-trigger" aria-label={'Actions for ' + p.title + ' (' + p.key + ')'} popoverTarget={actionsId}>⋯</button>
            <div id={actionsId} className="project-actions" popover="auto">
              <button type="button" className="ghost" onClick={event => {
                event.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover();
                setViewEditor({ projectId: p.projectId });
              }}>New view</button>
            </div>
          </div>
          {expanded && p.views.length > 0 && <div className="project-views">{p.views.map(v => <a key={v.viewId} className={'view-link ' + (route.viewId === v.viewId ? 'selected' : '')} aria-current={route.viewId === v.viewId ? 'page' : undefined} href={'#' + projectPath(p.projectId, v.viewId)}>{v.title}</a>)}</div>}
        </div>;
      })}</nav>
      {!projects.length && <p className="muted small">{projectsLoading ? 'Loading projects…' : 'Your projects will appear here.'}</p>}
    </aside>
    <main className="main-content"><ErrorNotice error={error} />
      <div role="status">{saveNotice && <span className="save-toast">{saveNotice.text}</span>}</div>
      {viewMissing ? <div className="welcome"><h1>View not found</h1><a href={'#/projects/' + project!.projectId}>Back to project</a></div> : project ? route.issue ? <IssueDetail key={projectPath(project.projectId, route.viewId, route.issue)} api={api} username={username} project={project} projects={projects} issueKey={route.issue === 'new' ? undefined : route.issue}
        draft={route.issue === 'new' ? newIssueDraft?.values : undefined}
        onBack={() => navigate(project.projectId, undefined, route.viewId, route.board)}
        onSaved={issue => {
          setRevision(r => r + 1);
          const current = readRoute();
          if (current.projectId !== route.projectId || current.viewId !== route.viewId || current.board !== route.board || current.issue !== route.issue) return;
          setSaveNotice({ text: route.issue === 'new' ? 'Created ' + issue.issueKey : 'Changes saved' });
          navigate(project.projectId, undefined, route.viewId, route.board);
        }}
        onMoved={issue => {
          setRevision(r => r + 1);
          if (location.hash !== '#' + projectPath(project.projectId, route.viewId, route.issue, route.board)) return;
          setSaveNotice({ text: 'Moved ' + route.issue + ' to ' + issue.issueKey });
          location.replace('#' + projectPath(issue.projectId, undefined, issue.issueKey));
        }}
        onDeleted={() => { setRevision(r => r + 1); navigate(project.projectId, undefined, route.viewId, route.board); }} />
        : <>
          <div className="page-heading"><div><div className="eyebrow">{project.key} / {view ? 'VIEW' : 'PROJECT'}</div><h1>{view?.title ?? project.title}</h1>{view && <p className="muted">A saved view of {project.title}.</p>}</div>
            <div className="heading-actions">{view && <><button className="secondary" onClick={() => setViewEditor({ projectId: project.projectId, view })}>Edit view</button><button className="secondary" onClick={() => setViewEditor({ projectId: project.projectId, initialView: { title: ('Copy of ' + view.title).slice(0, 300), filters: view.filters } })}>Duplicate view</button></>}<button className="secondary" onClick={() => setSettings(true)}>Project settings</button><button className="primary" aria-keyshortcuts="N" title="Create issue (N)" onClick={() => setQuickCreate(true)}>+ Create issue</button></div>
          </div>
          {view && <p className="view-summary muted small">Labels (all): {view.filters.labels.join(', ') || 'Any'} · Statuses (any): {view.filters.statusIds.map(id => project.issueStatuses.find(s => s.statusId === id)?.title ?? id).join(', ') || 'Any'} · Types (any): {view.filters.issueTypes.join(', ') || 'Any'}</p>}
          <div className="table-toolbar"><div className="toolbar-left"><h2>Issues <span className="count">{total}</span></h2><span className="divider" /><span className="muted small">{complete} complete</span>
            <nav className="layout-toggle" aria-label="Layout">
              <a href={'#' + projectPath(project.projectId, route.viewId)} aria-current={!route.board ? 'page' : undefined}>Table</a>
              <a href={'#' + projectPath(project.projectId, route.viewId, undefined, true)} aria-current={route.board ? 'page' : undefined}>Board</a>
            </nav></div>
            <div className="filters"><input aria-label="Search issues" placeholder="Search issues…" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} />
              {!route.board && <select aria-label="Filter by status" value={statusFilter} onChange={event => { setStatusFilter(event.target.value); setPage(1); }}><option value="">All statuses</option>{project.issueStatuses.map(s => <option key={s.statusId} value={s.statusId}>{s.title}</option>)}</select>}
            </div>
          </div>
          {labelFilters.length > 0 && <div className="label-filters" role="group" aria-label="Active label filters"><span className="muted small">Labels (all):</span>{labelFilters.map(label => <button className="label" key={label} aria-label={'Remove label filter ' + label} onClick={() => { setLabelFilters(previous => previous.filter(value => value !== label)); setPage(1); }}>{label}<span aria-hidden="true">×</span></button>)}</div>}
          {route.board ? <>
            <IssueBoard issues={issues} loading={loading} columns={boardColumns} statuses={project.issueStatuses} boardRef={tableRef} changing={changing} issueHref={issueHref}
              onChangeStatus={async (issue, statusId) => {
                try { await changeIssueStatus(issue, statusId); } catch (error) { setError(message(error)); }
              }}
              onMove={async (issue, statusId, beforeIssueId) => {
                setError('');
                try { await api.moveIssue(issue.issueId, statusId, beforeIssueId); }
                catch (error) { setError(message(error)); }
                finally { setRevision(r => r + 1); }
              }} />
            <p className="table-hint">Drag cards between columns to change status, or up and down to change priority. Sub-Tasks are grouped in a lane under their parent and stay in that lane.</p>
          </> : <>
          <div className="table-wrap" ref={tableRef} aria-busy={loading}><table className="issues-table"><thead><tr><SortHeader column="key" title="Key" sort={sort} onSort={sortIssues} /><SortHeader column="type" title="Type" sort={sort} onSort={sortIssues} /><th>Title</th><SortHeader column="status" title="Status" sort={sort} onSort={sortIssues} /><th scope="col" title="Lower numbers come first within each status">Priority</th><SortHeader column="assignee" title="Assignee" sort={sort} onSort={sortIssues} /><th>Labels</th><th scope="col" aria-label="Actions" /></tr></thead>
            <tbody>{issueRows.map(({ issue, depth }) => <tr key={issue.issueId} data-issue-id={issue.issueId} tabIndex={-1} className={selectedIssueId === issue.issueId ? 'selected' : undefined} aria-current={selectedIssueId === issue.issueId ? 'true' : undefined} onClick={event => {
              setSelectedIssueId(issue.issueId);
              if (!(event.target instanceof Element && event.target.closest('a, button, input, textarea, select, [contenteditable], [role="button"]'))) event.currentTarget.focus({ preventScroll: true });
            }}><td style={{ paddingInlineStart: 18 + depth * 24 }}><a className="issue-key" href={'#' + projectPath(project.projectId, route.viewId, issue.issueKey)}>{issue.issueKey}</a></td>
              <td style={{ paddingInlineStart: 18 + depth * 24 }}><IssueTypeIcon type={issue.issueType} /></td>
              <td style={{ paddingInlineStart: 18 + depth * 24 }}><a className="issue-title" href={'#' + projectPath(project.projectId, route.viewId, issue.issueKey)}>{issue.title}</a>{issue.blocked && <span className="blocked-badge">Blocked</span>}{issue.attachments.length > 0 && <span className="file-count" title="Attachments"> ↗ {issue.attachments.length}</span>}</td>
              <td><select className={'status-pill ' + (issue.status.title.toLowerCase() === 'in progress' ? 'in-progress' : issue.status.isComplete ? 'complete' : '')} aria-label={'Status of ' + issue.issueKey} value={issue.status.statusId} disabled={changing === issue.issueId} onChange={async event => {
                try { await changeIssueStatus(issue, Number(event.target.value)); }
                catch (error) { setError(message(error)); }
              }}>{project.issueStatuses.map(s => <option key={s.statusId} value={s.statusId}>{s.title}</option>)}</select></td>
              <td>{issue.priority}</td>
              <td><span className={!issue.assignee ? 'muted' : ''}>{issue.assignee || 'Unassigned'}</span></td>
              <td><div className="labels">{issue.labels.map((label, index) => <button className="label" key={index} aria-label={'Filter by label ' + label} aria-pressed={labelFilters.includes(label)} onClick={() => { setLabelFilters(previous => previous.includes(label) ? previous : [...previous, label]); setPage(1); }}>{label}</button>)}</div></td>
              <td className="issue-actions"><button className="ghost" aria-label={'Add sub-tasks to ' + issue.issueKey} aria-keyshortcuts={selectedIssueId === issue.issueId ? 'Shift+N' : undefined} title="Add sub-tasks" onClick={() => setSubTaskParent(issue)}><IssueTypeIcon type="Sub-Task" /></button></td>
            </tr>)}</tbody></table>
            {!issues.length && <div className="empty-state"><span className="empty-icon">☷</span><h3>{loading ? 'Loading issues…' : view || search || statusFilter || labelFilters.length ? 'No matching issues' : 'A fresh start'}</h3>
              {!loading && <><p>{view || search || statusFilter || labelFilters.length ? 'Try different search, status, or label filters, or edit the view filters.' : 'Create your first issue and give the work a place to live.'}</p>{!view && !search && !statusFilter && !labelFilters.length && <button className="secondary" onClick={() => setQuickCreate(true)}>Create first issue</button>}</>}
            </div>}
          </div>
          <nav className="pagination" aria-label="Issue pagination">
            <label>Items per page <select value={pageSize} onChange={event => { setPageSize(Number(event.target.value) as IssuePageSize); setPage(1); }}>
              {ISSUE_PAGE_SIZES.map(size => <option key={size} value={size}>{size}</option>)}
            </select></label>
            <span className="muted small" aria-live="polite">{loading ? 'Loading issues…' : total ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total} issues` : '0 issues'}</span>
            <div className="pagination-actions">
              <button className="secondary" disabled={loading || page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button>
              <span className="small">Page {page} of {pageCount}</span>
              <button className="secondary" disabled={loading || page >= pageCount} onClick={() => setPage(p => p + 1)}>Next</button>
            </div>
          </nav>
          <p className="table-hint">Click a row to select it, or an issue key/title to edit details. Click a label to filter. Click Key, Type, Status, or Assignee to sort. Status sorting uses priority within each status (lower first). Sub-Tasks stay visible regardless of status when their parent matches the filters, and are grouped beneath parents on this page. Other filters still apply.</p>
          </>}
        </> : <div className="welcome"><span className="empty-icon">▦</span><h1>{projectsLoading ? 'Loading projects…' : route.projectId ? 'Project not found' : 'Make room for the work.'}</h1><p className="muted">Start with a project. Add issues. Keep moving.</p><button className="primary" onClick={() => setCreateProject(true)}>+ Create project</button></div>}
    </main></div>
    {tableKey && <ShortcutHelp key={tableKey} />}
    {projectPicker && tableKey && !route.issue && <ProjectPicker projects={projects} onClose={() => setProjectPicker(false)}
      onSelect={projectId => { setProjectPicker(false); navigate(projectId); }} />}
    {quickCreate && project && !route.issue && !viewMissing && <QuickCreateIssue api={api} projectId={project.projectId}
      onClose={() => setQuickCreate(false)}
      onCreated={issue => {
        setRevision(r => r + 1);
        const current = readRoute();
        if (current.projectId !== project.projectId || current.viewId !== route.viewId || current.issue) return;
        setQuickCreate(false);
        setSaveNotice({ text: 'Created ' + issue.issueKey });
      }}
      onMoreOptions={values => {
        setNewIssueDraft({ hash: '#' + projectPath(project.projectId, route.viewId, 'new', route.board), values });
        navigate(project.projectId, 'new', route.viewId, route.board);
      }} />}
    {statusPickerIssue && project && <IssueStatusPicker issue={statusPickerIssue} statuses={project.issueStatuses}
      onSave={async statusId => {
        const index = issueRows.findIndex(({ issue }) => issue.issueId === statusPickerIssue.issueId);
        const nextIssueId = issueRows[index + 1]?.issue.issueId ?? statusPickerIssue.issueId;
        await changeIssueStatus(statusPickerIssue, statusId);
        // Wait for the refreshed order and dialog closure before moving focus.
        setLoading(true);
        setStatusPickerNextIssueId(nextIssueId);
      }} onClose={() => setStatusPickerIssue(undefined)} />}
    {subTaskParent && project && <AddSubTasks api={api} project={project} parent={subTaskParent} onClose={() => setSubTaskParent(undefined)} onCreated={() => setRevision(r => r + 1)} />}
    {viewEditor && editorProject && <ViewSettings api={api} project={editorProject} view={viewEditor.view} initialView={viewEditor.initialView} onClose={() => setViewEditor(undefined)}
      onSaved={async saved => { await refreshProjects(); setRevision(r => r + 1); navigate(saved.projectId, undefined, saved.viewId); }}
      onDeleted={async () => { await refreshProjects(); setRevision(r => r + 1); navigate(editorProject.projectId); }} />}
    {createProject && <CreateProject api={api} onClose={() => setCreateProject(false)} onCreated={async p => { await refreshProjects(); navigate(p.projectId); }} />}
    {settings && project && <ProjectSettings api={api} project={project} onClose={() => setSettings(false)} onSaved={() => { void refreshProjects().catch(error => setError(message(error))); setRevision(r => r + 1); }}
      onDeleted={() => { void refreshProjects().then(list => navigate(list[0]?.projectId)).catch(error => setError(message(error))); }} />}
  </div>;
}
function SortHeader({ column, title, sort, onSort }: { column: IssueSortColumn; title: string; sort: IssueSort; onSort: (column: IssueSortColumn) => void }) {
  const active = sort.sortBy === column;
  return <th scope="col" aria-sort={active ? sort.sortDirection === 'asc' ? 'ascending' : 'descending' : 'none'}>
    <button className="sort-header" onClick={() => onSort(column)} aria-label={'Sort by ' + title} title={'Sort by ' + title + (active && sort.sortDirection === 'asc' ? ' descending' : ' ascending')}>
      {title}<span aria-hidden="true">{active ? sort.sortDirection === 'asc' ? '↑' : '↓' : '↕'}</span>
    </button>
  </th>;
}
function Login({ api, initialError, onLogin }: { api: ApiClient; initialError: string; onLogin: (username: string) => void }) {
  const [username, setUsername] = useState(''); const [password, setPassword] = useState('');
  const [error, setError] = useState(initialError); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) { event.preventDefault(); setBusy(true); setError(''); try { const user = await api.login(username, password); onLogin(user.username); } catch (error) { setError(message(error)); } finally { setBusy(false); } }
  return <div className="login-page"><div className="login-card"><div className="brand"><span className="brand-mark">i</span>issues</div><h1>Welcome back.</h1><p className="muted">Less overhead. More getting things done.</p><ErrorNotice error={error} />
    <form onSubmit={submit}><label className="field">Username<input autoFocus required autoComplete="username" value={username} onChange={event => setUsername(event.target.value)} /></label><label className="field">Password<input required type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} /></label><button className="primary" disabled={busy}>{busy ? 'Logging in…' : 'Log in →'}</button></form>
    <p className="login-footnote">Your team’s simple place to track work.</p>
  </div></div>;
}
function CreateProject({ api, onClose, onCreated }: { api: ApiClient; onClose: () => void; onCreated: (project: Project) => Promise<void> }) {
  const [title, setTitle] = useState(''); const [key, setKey] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  return <Modal title="Create project" onClose={onClose}><ErrorNotice error={error} /><form onSubmit={async event => {
    event.preventDefault(); setBusy(true); setError(''); try { const project = await api.createProject(title, key); await onCreated(project); onClose(); } catch (error) { setError(message(error)); } finally { setBusy(false); }
  }}><label className="field">Project title<input autoFocus required value={title} onChange={event => setTitle(event.target.value)} placeholder="Website" maxLength={300} /></label>
    <label className="field">Project key<input required value={key} onChange={event => setKey(event.target.value.toUpperCase())} placeholder="WEB" pattern="[A-Z][A-Z0-9]{0,11}" maxLength={12} /><small>Issue keys will look like {key || 'WEB'}-1. The project key cannot be changed later.</small></label>
    <p className="muted small">Default statuses: {DEFAULT_STATUSES.map(status => status.title).join(' → ')}.</p>
    <div className="modal-actions"><button className="secondary" type="button" onClick={onClose}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Creating…' : 'Create project'}</button></div>
  </form></Modal>;
}
