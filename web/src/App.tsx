import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ApiClient, ApiError } from '../../src/shared/client';
import { DEFAULT_STATUSES, type IssuePageSize, type IssueSort, type IssueSortColumn, type Issue, type Project, type ProjectView, type ViewInput } from '../../src/shared/types';
import { ErrorNotice, Modal, message } from './ui';
import { IssueDetail } from './IssueDetail';
import { QuickCreateIssue, type IssueDraft } from './QuickCreateIssue';
import { IssueStatusPicker } from './IssueStatusPicker';
import { AddSubTasks } from './AddSubTasks';
import { IssueFilterBar, IssueTable, useGroupByStatus } from './IssueTable';
import { ProjectSettings } from './ProjectSettings';
import { ArchiveDoneIssues } from './ArchiveDoneIssues';
import { ViewSettings } from './ViewSettings';
import { AppSidebar } from './AppSidebar';
import { ProjectPicker, useProjectPickerShortcut } from './ProjectPicker';
import { projectsWithIcons } from './projectIcons';
import { groupIssueRows } from './issueRows';
import { useIssueTableScroll } from './useIssueTableScroll';
import { useIssueTableKeyboard } from './useIssueTableKeyboard';
import { IssueBoard } from './IssueBoard';
import { boardCells, boardLanes, boardReorderTarget, moveBoardSelection } from './boardLanes';
function readRoute() {
  const match = location.hash.match(/^#\/projects\/(\d+)(?:\/views\/(\d+))?(\/board)?(?:\/issues\/([^/]+))?$/);
  return { projectId: match ? Number(match[1]) : undefined, viewId: match?.[2] ? Number(match[2]) : undefined, board: !!match?.[3], issue: match?.[4] };
}
const BOARD_LAYOUT_KEY = 'issues.boardLayout';
function prefersBoard() { return localStorage.getItem(BOARD_LAYOUT_KEY) === 'true'; }
/** Reads the route and remembers the layout of issue lists, so navigation without an explicit layout keeps it. */
function readAndRememberRoute() {
  const route = readRoute();
  if (route.projectId !== undefined && !route.issue) localStorage.setItem(BOARD_LAYOUT_KEY, String(route.board));
  return route;
}
function projectPath(projectId: number, viewId?: number, issue?: string, board = prefersBoard()) { return '/projects/' + projectId + (viewId ? '/views/' + viewId : '') + (board ? '/board' : '') + (issue ? '/issues/' + issue : ''); }
function navigate(projectId?: number, issue?: string, viewId?: number, board = prefersBoard()) { location.hash = projectId ? projectPath(projectId, viewId, issue, board) : ''; }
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
  const [route, setRoute] = useState(readAndRememberRoute);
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
  const [groupByStatus, setGroupByStatus] = useGroupByStatus();
  const [revision, setRevision] = useState(0);
  const [changing, setChanging] = useState<number>();
  const [statusPickerIssue, setStatusPickerIssue] = useState<Issue>();
  // Selected and focused once the list refreshes, after a status change or board reorder.
  const [focusAfterRefreshId, setFocusAfterRefreshId] = useState<number>();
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
  const [archiveDone, setArchiveDone] = useState(false);
  const [viewEditor, setViewEditor] = useState<{ projectId: number; view?: ProjectView; initialView?: ViewInput }>();
  const project = projects.find(p => p.projectId === route.projectId);
  const view = project?.views.find(v => v.viewId === route.viewId);
  const viewMissing = !!route.viewId && !!project && !view;
  const tableKey = username && project && !viewMissing ? projectPath(project.projectId, route.viewId, undefined, route.board) : undefined;
  const boardColumns = useMemo(() => project ? project.issueStatuses.filter(s => !view?.filters.statusIds.length || view.filters.statusIds.includes(s.statusId)) : [], [project, view]);
  const cells = useMemo(() => route.board ? boardCells(boardLanes(issues), boardColumns) : [], [route.board, issues, boardColumns]);
  // The board can omit expanded sub-tasks whose status has no column; only shown cards are selectable.
  const selectableIssues = useMemo(() => {
    if (!route.board) return issueRows.map(row => row.issue);
    const shown = new Set(cells.flat(2));
    return issues.filter(issue => shown.has(issue.issueId));
  }, [route.board, issueRows, issues, cells]);
  const moveSelection = useMemo(() => route.board
    ? (_: Issue[], selectedId: number | undefined, key: 'h' | 'j' | 'k' | 'l') => moveBoardSelection(cells, selectedId, key) : undefined, [route.board, cells]);
  const issueHref = (issue: Issue) => '#' + projectPath(project!.projectId, route.viewId, issue.issueKey, route.board);
  const tableRef = useIssueTableScroll(tableKey, route.issue);
  const { selectedIssueId, setSelectedIssueId } = useIssueTableKeyboard({
    tableKey, tableRef, issues: selectableIssues, moveSelection, enabled: !!tableKey && !route.issue, loading,
    onCreate: () => setQuickCreate(true),
    onOpen: issue => navigate(project!.projectId, issue.issueKey, route.viewId, route.board),
    onChangeStatus: issue => { if (changing === undefined) setStatusPickerIssue(issue); },
    onAddSubTasks: setSubTaskParent,
    onAdjustPriority: async (issue, delta) => {
      setError('');
      if (route.board) {
        // Swap with the neighbouring card in the cell, as a drag would; ±1 priority could swap with another lane.
        const target = boardReorderTarget(cells, issue.issueId, delta);
        if (!target) return;
        try { await api.moveIssue(issue.issueId, issue.status.statusId, target.beforeIssueId); setLoading(true); setFocusAfterRefreshId(issue.issueId); }
        catch (error) { setError(message(error)); }
        finally { setRevision(r => r + 1); }
        return;
      }
      try { await api.adjustIssuePriority(issue.issueId, delta); setRevision(r => r + 1); }
      catch (error) { setError(message(error)); }
    },
  });
  const openProjectPicker = useCallback(() => setProjectPicker(true), []);
  useProjectPickerShortcut(!!username && !route.issue, openProjectPicker);
  const editorProject = projects.find(p => p.projectId === viewEditor?.projectId);
  useEffect(() => {
    const listener = () => {
      const hash = location.hash;
      setRoute(readAndRememberRoute()); setError(''); setQuickCreate(false); setProjectPicker(false);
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
  useEffect(() => { setSearch(''); setStatusFilter(''); setLabelFilters([]); setPage(1); setSettings(false); setArchiveDone(false); setViewEditor(undefined); }, [route.projectId, route.viewId]);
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
    if (statusPickerIssue || loading || focusAfterRefreshId === undefined) return;
    const element = tableRef.current?.querySelector<HTMLElement>(`[data-issue-id="${focusAfterRefreshId}"]`);
    setSelectedIssueId(element ? focusAfterRefreshId : undefined);
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    setFocusAfterRefreshId(undefined);
  }, [statusPickerIssue, loading, focusAfterRefreshId, tableRef, setSelectedIssueId]);
  if (checking) return <div className="loading-screen">Loading Issues…</div>;
  if (!username) return <Login api={api} initialError={error} onLogin={user => { setError(''); setUsername(user); }} />;
  const listProject = project && !route.issue && !viewMissing ? project : undefined;
  return <div className="app-shell">
    <AppSidebar username={username} projectLinks={projectLinks} projectsLoading={projectsLoading} route={route}
      projectHref={(projectId, viewId) => '#' + projectPath(projectId, viewId)} shortcutsKey={tableKey}
      onJumpTo={() => setProjectPicker(true)} onCreateProject={() => setCreateProject(true)}
      onNewView={projectId => setViewEditor({ projectId })}
      onLogout={async () => {
        try { await api.logout(); setUsername(undefined); setProjects([]); setIssues([]); setError(''); } catch (error) { setError(message(error)); }
      }} />
    <main className="main-content">
      {listProject && <>
        <div className="top-bar">
          <div className="breadcrumb"><a href={'#' + projectPath(listProject.projectId)}>{listProject.title}</a><span className="breadcrumb-separator" aria-hidden="true">/</span><h1>{view?.title ?? 'All issues'}</h1></div>
          <nav className="layout-toggle" aria-label="Layout">
            <a href={'#' + projectPath(listProject.projectId, route.viewId, undefined, false)} aria-current={!route.board ? 'page' : undefined}>Table</a>
            <a href={'#' + projectPath(listProject.projectId, route.viewId, undefined, true)} aria-current={route.board ? 'page' : undefined}>Board</a>
          </nav>
          <div className="heading-actions">{view && <><button className="secondary" onClick={() => setViewEditor({ projectId: listProject.projectId, view })}>Edit view</button><button className="secondary" onClick={() => setViewEditor({ projectId: listProject.projectId, initialView: { title: ('Copy of ' + view.title).slice(0, 300), filters: view.filters } })}>Duplicate view</button></>}{!view && <button className="secondary" onClick={() => setArchiveDone(true)}>Archive done</button>}<button className="secondary" aria-label="Project settings" onClick={() => setSettings(true)}>Settings</button><button className="primary" aria-keyshortcuts="N" title="New issue (N)" onClick={() => setQuickCreate(true)}>New issue <kbd aria-hidden="true">N</kbd></button></div>
        </div>
        {view && <p className="view-summary">Labels (all): {view.filters.labels.join(', ') || 'Any'} · Statuses (any): {view.filters.statusIds.map(id => listProject.issueStatuses.find(s => s.statusId === id)?.title ?? id).join(', ') || 'Any'} · Types (any): {view.filters.issueTypes.join(', ') || 'Any'}</p>}
      </>}
      <ErrorNotice error={error} />
      <div role="status">{saveNotice && <span className="save-toast">{saveNotice.text}</span>}</div>
      {viewMissing ? <div className="welcome"><h1>View not found</h1><a href={'#' + projectPath(project!.projectId)}>Back to project</a></div> : project ? route.issue ? <IssueDetail key={projectPath(project.projectId, route.viewId, route.issue, route.board)} api={api} username={username} project={project} projects={projects} issueKey={route.issue === 'new' ? undefined : route.issue}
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
          <IssueFilterBar project={project} board={route.board} sort={sort} total={total} complete={complete}
            search={search} onSearch={value => { setSearch(value); setPage(1); }}
            statusFilter={statusFilter} onStatusFilter={value => { setStatusFilter(value); setPage(1); }}
            labelFilters={labelFilters} onRemoveLabel={label => { setLabelFilters(previous => previous.filter(value => value !== label)); setPage(1); }}
            groupByStatus={groupByStatus} onGroupByStatus={setGroupByStatus} />
          {route.board ? <IssueBoard issues={issues} loading={loading} columns={boardColumns} statuses={project.issueStatuses} boardRef={tableRef} changing={changing} issueHref={issueHref}
            selectedIssueId={selectedIssueId} onSelect={setSelectedIssueId}
            onChangeStatus={async (issue, statusId) => {
              try { await changeIssueStatus(issue, statusId); } catch (error) { setError(message(error)); }
            }}
            onMove={async (issue, statusId, beforeIssueId) => {
              setError('');
              try { await api.moveIssue(issue.issueId, statusId, beforeIssueId); }
              catch (error) { setError(message(error)); }
              finally { setRevision(r => r + 1); }
            }} />
          : <IssueTable project={project} rows={issueRows} loading={loading} grouped={groupByStatus && sort.sortBy === 'status'} sort={sort} onSort={sortIssues}
            selectedIssueId={selectedIssueId} onSelect={setSelectedIssueId} changing={changing}
            onChangeStatus={async (issue, statusId) => {
              try { await changeIssueStatus(issue, statusId); } catch (error) { setError(message(error)); }
            }}
            labelFilters={labelFilters} onAddLabelFilter={label => { setLabelFilters(previous => previous.includes(label) ? previous : [...previous, label]); setPage(1); }}
            onAddSubTasks={setSubTaskParent} issueHref={issueHref} tableRef={tableRef}
            filtered={!!view || !!search || !!statusFilter || labelFilters.length > 0} onCreate={() => setQuickCreate(true)}
            pagination={{ page, pageSize, total, pageCount, onPage: setPage, onPageSize: size => { setPageSize(size); setPage(1); } }} />}
        </> : <div className="welcome"><span className="empty-icon">▦</span><h1>{projectsLoading ? 'Loading projects…' : route.projectId ? 'Project not found' : 'Make room for the work.'}</h1><p className="muted">Start with a project. Add issues. Keep moving.</p><button className="primary" onClick={() => setCreateProject(true)}>+ Create project</button></div>}
    </main>
    {projectPicker && <ProjectPicker projects={projects} onClose={() => setProjectPicker(false)}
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
        // The issue that followed: the next row, or on the board the card J would select.
        const index = issueRows.findIndex(({ issue }) => issue.issueId === statusPickerIssue.issueId);
        const nextIssueId = route.board ? moveBoardSelection(cells, statusPickerIssue.issueId, 'j') ?? statusPickerIssue.issueId
          : issueRows[index + 1]?.issue.issueId ?? statusPickerIssue.issueId;
        await changeIssueStatus(statusPickerIssue, statusId);
        // Wait for the refreshed order and dialog closure before moving focus.
        setLoading(true);
        setFocusAfterRefreshId(nextIssueId);
      }} onClose={() => setStatusPickerIssue(undefined)} />}
    {subTaskParent && project && <AddSubTasks api={api} project={project} parent={subTaskParent} onClose={() => setSubTaskParent(undefined)} onCreated={() => setRevision(r => r + 1)} />}
    {viewEditor && editorProject && <ViewSettings api={api} project={editorProject} view={viewEditor.view} initialView={viewEditor.initialView} onClose={() => setViewEditor(undefined)}
      onSaved={async saved => { await refreshProjects(); setRevision(r => r + 1); navigate(saved.projectId, undefined, saved.viewId); }}
      onDeleted={async () => { await refreshProjects(); setRevision(r => r + 1); navigate(editorProject.projectId); }} />}
    {createProject && <CreateProject api={api} onClose={() => setCreateProject(false)} onCreated={async p => { await refreshProjects(); navigate(p.projectId); }} />}
    {archiveDone && project && <ArchiveDoneIssues api={api} project={project} onClose={() => setArchiveDone(false)}
      onArchived={result => { setRevision(r => r + 1); setSaveNotice({ text: 'Archived ' + result.issueKeys.length + (result.issueKeys.length === 1 ? ' issue' : ' issues') }); }} />}
    {settings && project && <ProjectSettings api={api} project={project} onClose={() => setSettings(false)} onSaved={() => { void refreshProjects().catch(error => setError(message(error))); setRevision(r => r + 1); }}
      onDeleted={() => { void refreshProjects().then(list => navigate(list[0]?.projectId)).catch(error => setError(message(error))); }} />}
  </div>;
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
