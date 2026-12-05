import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import { ApiClient } from '../../src/shared/client';
import type { Attachment, Issue, IssueInput, IssueType, Project } from '../../src/shared/types';
import { ISSUE_TYPES } from '../../src/shared/types';
import { ErrorNotice, MarkdownField, message } from './ui';
import { IssueLabelField, mergeLabels } from './IssueLabelField';
import { IssueLinks } from './IssueLinks';
import { IssueComments } from './IssueComments';
import { IssueSubTasks } from './IssueSubTasks';
import { ImageAttachments } from './ImageAttachments';
import { MoveIssue } from './MoveIssue';
import './issueDetail.css';
import type { IssueDraft } from './QuickCreateIssue';
const saveShortcut = { 'aria-keyshortcuts': 'Control+S Meta+S' };
function localDateTime(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, -1);
}
export function IssueDetail({ api, username, project, projects, issueKey, draft, onBack, onSaved, onMoved, onDeleted }: {
  api: ApiClient; username: string; project: Project; projects: Project[]; issueKey?: string; draft?: IssueDraft; onBack: () => void;
  onSaved: (issue: Issue) => void; onMoved: (issue: Issue) => void; onDeleted: () => void;
}) {
  const [issue, setIssue] = useState<Issue>();
  const [title, setTitle] = useState(draft?.title ?? '');
  const [issueType, setIssueType] = useState<IssueType>(draft?.issueType ?? 'Issue');
  const [parentIssueId, setParentIssueId] = useState<number | null>(null);
  const [parents, setParents] = useState<Issue[]>([]);
  const [parentsLoading, setParentsLoading] = useState(false);
  const [description, setDescription] = useState(draft?.description ?? '');
  const [notes, setNotes] = useState('');
  const [statusId, setStatusId] = useState(project.issueStatuses[0].statusId);
  const [priority, setPriority] = useState('0');
  const [blocked, setBlocked] = useState(false);
  const [labels, setLabels] = useState<string[]>([]);
  const [labelDraft, setLabelDraft] = useState('');
  const [assignee, setAssignee] = useState('');
  const [resolutionDate, setResolutionDate] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(!!issueKey);
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState('');
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape' && !event.repeat) {
        event.preventDefault();
        onBack();
      } else if (formRef.current && event.key.toLowerCase() === 's' &&
        (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        if (!busy && !event.repeat) formRef.current.requestSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onBack]);
  useEffect(() => {
    if (!issueKey) return;
    let active = true;
    api.issue(issueKey).then(data => {
      if (!active) return;
      setIssue(data); setTitle(data.title); setDescription(data.description); setNotes(data.notes);
      setIssueType(data.issueType); setParentIssueId(data.parentIssueId); setBlocked(data.blocked ?? false);
      setPriority(String(data.priority)); setStatusId(data.status.statusId); setLabels([...new Set(data.labels)]); setAssignee(data.assignee); setAttachments(data.attachments); setResolutionDate(data.resolutionDate);
    }).catch(error => { if (active) setError(message(error)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, issueKey]);
  useEffect(() => {
    if (issueType !== 'Sub-Task') return;
    let active = true; setParentsLoading(true);
    api.projects().then(projects => Promise.all(projects.map(p => api.issues(p.projectId))))
      .then(lists => { if (active) setParents(lists.flat()); })
      .catch(error => { if (active) setError(message(error)); })
      .finally(() => { if (active) setParentsLoading(false); });
    return () => { active = false; };
  }, [api, issueType]);
  const parent = parents.find(p => p.issueId === parentIssueId);
  const addAttachment = (attachment: Attachment) => setAttachments(previous => [...previous, attachment]);
  const paste = { api, issueId: issue?.issueId, onUploaded: addAttachment };
  async function run(work: () => Promise<void>) {
    setBusy(true); setError('');
    try { await work(); } catch (error) { setError(message(error)); } finally { setBusy(false); }
  }
  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(async () => {
      const data: IssueInput = { title, issueType, parentIssueId, description, notes, statusId, priority: Number(priority), assignee, resolutionDate, labels: mergeLabels(labels, labelDraft) };
      if (blocked !== (issue?.blocked ?? false)) data.blocked = blocked;
      const result = issue ? await api.updateIssue(issue.issueId, data) : await api.createIssue(project.projectId, data);
      onSaved(result);
    });
  }
  const destinations = projects.filter(p => p.projectId !== issue?.projectId);
  const saveHint = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘S' : 'Ctrl S';
  return <section className="issue-detail">
    <div className="top-bar">
      <div className="breadcrumb">
        <button type="button" className="back-link" onClick={onBack} aria-keyshortcuts="Escape" title="Back to issues (Esc)"><span aria-hidden="true">← </span><span className="sr-only">Back to issues: </span>{project.title}</button>
        <span className="breadcrumb-separator" aria-hidden="true">/</span>
        <h1>{issue?.issueKey ?? issueKey ?? 'Create issue'}</h1>
      </div>
      {issue && <div className="heading-actions">
        {!!destinations.length && <button type="button" className="secondary" disabled={busy} onClick={() => setMoving(true)}>Move issue</button>}
        <button type="button" className="danger ghost" disabled={busy} onClick={() => {
          if (confirm('Permanently delete ' + issue.issueKey + ' and all its attachments? This cannot be undone.')) void run(async () => { await api.deleteIssue(issue.issueId); onDeleted(); });
        }}>Delete issue</button>
        <button type="submit" form={formId} className="primary" disabled={busy} {...saveShortcut} title="Save changes (Ctrl+S / ⌘S)">{busy ? 'Working…' : 'Save changes'}<kbd aria-hidden="true">{saveHint}</kbd></button>
      </div>}
    </div>
    <div className="page-content issue-detail-body">
    <ErrorNotice error={error} />
    {loading ? <p className="muted">Loading issue…</p> : issueKey && !issue ? null : <>
      <form id={formId} ref={formRef} onSubmit={save}>
        <div className="detail-layout"><div className="detail-main">
          <label className="field title-field">Title<input autoFocus={!issueKey} required maxLength={300} value={title} onChange={event => setTitle(event.target.value)} placeholder="What needs to happen?" /></label>
          <MarkdownField label="Description" value={description} onChange={setDescription} paste={paste} />
          <MarkdownField label="Notes" value={notes} onChange={setNotes} paste={paste} />
        </div><aside className="detail-meta">
          <h3>Properties</h3>
          <label className="field">Issue type<select aria-label="Issue type" value={issueType} disabled={issueType === 'Sub-Task' && parentIssueId !== null} onChange={event => setIssueType(event.target.value)}>
            {ISSUE_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
          </select>{issueType === 'Sub-Task' && parentIssueId !== null && <small>Clear the parent before choosing another type.</small>}</label>
          {issueType === 'Sub-Task' && <>
            <label className="field">Parent issue<select aria-label="Parent issue" required value={parentIssueId ?? ''} onChange={event => setParentIssueId(event.target.value ? Number(event.target.value) : null)}>
              <option value="">{parentsLoading ? 'Loading parents…' : 'No parent'}</option>
              {parentIssueId !== null && !parent && <option value={parentIssueId}>Issue #{parentIssueId}</option>}
              {parents.filter(p => p.issueId !== issue?.issueId).map(p => <option key={p.issueId} value={p.issueId}>{p.issueKey} — {p.title}</option>)}
            </select><small>A Sub-Task requires a parent. To remove it, clear the parent, choose another type, then save.</small></label>
            {parent && <p className="small parent-link"><a href={'#/projects/' + parent.projectId + '/issues/' + parent.issueKey}>View parent {parent.issueKey}</a></p>}
          </>}
          <label className="field">Status<select value={statusId} onChange={event => setStatusId(Number(event.target.value))}>
            {project.issueStatuses.map(status => <option key={status.statusId} value={status.statusId}>{status.title}</option>)}
          </select></label>
          <label className="field">Blocked<input type="checkbox" checked={blocked} onChange={event => setBlocked(event.target.checked)} /></label>
          <label className="field">Priority<input aria-label="Priority" type="number" required step="1" min={-2147483648} max={2147483647} value={priority} onChange={event => setPriority(event.target.value)} /><small>Lower numbers come first within a status. Default: 0. Changing status assigns the next priority at the end of that status.</small></label>
          <label className="field">Assignee<input value={assignee} onChange={event => setAssignee(event.target.value)} placeholder="Name or username" maxLength={300} /></label>
          <IssueLabelField api={api} projectId={project.projectId} labels={labels} onLabelsChange={setLabels} draft={labelDraft} onDraftChange={setLabelDraft} />
          <label className="field">Resolution date<input aria-label="Resolution date" type="datetime-local" step="0.001" value={resolutionDate ? localDateTime(resolutionDate) : ''} onChange={event => setResolutionDate(event.target.value ? new Date(event.target.value).toISOString() : null)} /><small>Local time. Independent of status; clear to remove.</small></label>
          {issue && <p className="muted small detail-dates">Created {new Date(issue.createdAt).toLocaleDateString()}<br />Updated {new Date(issue.updatedAt).toLocaleDateString()}</p>}
          <p className="muted small detail-dates">Any status can move to any other status.</p>
        </aside></div>
        <div className="save-bar"><button className="primary" disabled={busy} {...saveShortcut} title={issueKey ? 'Save changes (Ctrl+S / ⌘S)' : 'Create issue (Ctrl+S / ⌘S)'}>{busy ? 'Working…' : issue ? 'Save changes' : 'Create issue'}</button>
          <span className="muted small">Description and Notes support Markdown and pasted images.</span>
        </div>
      </form>
      {issue ? <IssueSubTasks api={api} issue={issue} project={project} projects={projects} />
        : <section className="attachments"><h3>Sub-tasks</h3><p className="muted">Create the issue before adding sub-tasks.</p></section>}
      {issue ? <IssueLinks api={api} issue={issue} onChanged={linkedIssues => setIssue(previous => previous ? { ...previous, linkedIssues } : previous)} />
        : <section className="attachments"><h3>Linked issues</h3><p className="muted">Create the issue before linking other issues.</p></section>}
      {issue ? <IssueComments api={api} issueId={issue.issueId} username={username} onUploaded={addAttachment} />
        : <section className="attachments"><h3>Comments</h3><p className="muted">Create the issue before adding comments.</p></section>}
      <section className="attachments"><div className="field-heading"><h3>Attachments <span className="count">{attachments.length}</span></h3>
        {issue && <label className={'button secondary ' + (busy ? 'disabled' : '')}>Attach files<input className="sr-only" type="file" multiple aria-label="Attach files" disabled={busy} onChange={event => {
          const files = Array.from(event.target.files || []); event.target.value = '';
          void run(async () => {
            for (const file of files) {
              const result = await api.upload(issue.issueId, file, file.name);
              addAttachment(result);
            }
          });
        }} /></label>}
      </div>
      {!issue ? <p className="muted">Create the issue before attaching files.</p> : !attachments.length ? <p className="muted">No files attached. Up to 25 MB per file.</p> : <ul className="attachment-list">
        {attachments.map(file => <li key={file.attachmentId}><div><a href={api.attachmentUrl(file.attachmentId)} download>{file.filename}</a><small>{(file.size / 1024).toFixed(1)} KB</small></div>
          <button className="ghost danger" disabled={busy} aria-label={'Delete attachment ' + file.filename} onClick={() => {
            if (confirm('Permanently delete ' + file.filename + '?')) void run(async () => { await api.deleteAttachment(file.attachmentId); setAttachments(previous => previous.filter(a => a.attachmentId !== file.attachmentId)); });
          }}>Delete</button></li>)}
      </ul>}
      </section>
      <ImageAttachments api={api} attachments={attachments} />
    </>}
    </div>
    {issue && moving && <MoveIssue api={api} issue={issue} projects={destinations} onClose={() => setMoving(false)} onMoved={onMoved} />}
  </section>;
}
