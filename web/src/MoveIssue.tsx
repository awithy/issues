import { useState, type SubmitEvent } from 'react';
import type { ApiClient } from '../../src/shared/client';
import type { Issue, Project } from '../../src/shared/types';
import { ErrorNotice, Modal, message } from './ui';

export function MoveIssue({ api, issue, projects, onClose, onMoved }: {
  api: ApiClient; issue: Issue; projects: Project[]; onClose: () => void; onMoved: (issue: Issue) => void;
}) {
  const [projectId, setProjectId] = useState<number>();
  const [statusId, setStatusId] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const destination = projects.find(p => p.projectId === projectId);
  const statusSelected = destination?.issueStatuses.some(s => s.statusId === statusId);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !destination || statusId === undefined || !statusSelected) return;
    setBusy(true); setError('');
    try { onMoved(await api.transferIssue(issue.issueKey, destination.projectId, statusId)); }
    catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <Modal title={'Move ' + issue.issueKey} busy={busy} onClose={onClose}>
    <ErrorNotice error={error} />
    <form onSubmit={submit}>
      <label className="field">Destination project<select required disabled={busy} value={projectId ?? ''} onChange={event => {
        const target = projects.find(p => p.projectId === Number(event.target.value));
        setProjectId(target?.projectId);
        setStatusId(target?.issueStatuses.find(s => s.title.toLowerCase() === issue.status.title.toLowerCase())?.statusId);
      }}>
        <option value="">Choose a project</option>
        {projects.map(p => <option key={p.projectId} value={p.projectId}>{p.title} ({p.key})</option>)}
      </select></label>
      <label className="field">Destination status<select required disabled={busy || !destination} value={statusSelected ? statusId : ''} onChange={event => setStatusId(Number(event.target.value) || undefined)}>
        <option value="">Choose a status</option>
        {destination?.issueStatuses.map(s => <option key={s.statusId} value={s.statusId}>{s.title}</option>)}
      </select></label>
      <p className="muted small">The issue gets a new key. Sub-tasks stay in their current projects. Unsaved edits on this page will be discarded.</p>
      <div className="modal-actions">
        <button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="primary" disabled={busy || !statusSelected}>{busy ? 'Moving…' : 'Move issue'}</button>
      </div>
    </form>
  </Modal>;
}
