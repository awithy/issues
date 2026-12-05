import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ApiClient } from '../../src/shared/client';
import { ISSUE_TYPES, type Issue, type IssueType } from '../../src/shared/types';
import { ErrorNotice, Modal, message } from './ui';

export type IssueDraft = { title: string; issueType: IssueType; description: string };

export function QuickCreateIssue({ api, projectId, onClose, onCreated, onMoreOptions }: {
  api: ApiClient;
  projectId: number;
  onClose: () => void;
  onCreated: (issue: Issue) => void;
  onMoreOptions: (draft: IssueDraft) => void;
}) {
  const [title, setTitle] = useState('');
  const [issueType, setIssueType] = useState<IssueType>('Issue');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => { titleRef.current?.focus(); }, []);
  const needsParent = issueType === 'Sub-Task';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || needsParent || !title.trim()) return;
    saving.current = true;
    setBusy(true); setError('');
    try { onCreated(await api.createIssue(projectId, { title: title.trim(), issueType, description })); }
    catch (error) { setError(message(error)); }
    finally { saving.current = false; setBusy(false); }
  }

  return <Modal title="Create issue" busy={busy} onClose={onClose}>
    <ErrorNotice error={error} />
    <form onSubmit={submit} onKeyDown={event => {
      if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.nativeEvent.isComposing) return;
      event.preventDefault();
      if (!event.repeat) event.currentTarget.requestSubmit();
    }}>
      <label className="field">Title<input ref={titleRef} required maxLength={300} value={title} onChange={event => setTitle(event.target.value)} disabled={busy} /></label>
      <label className="field">Issue type<select value={issueType} onChange={event => setIssueType(event.target.value as IssueType)} disabled={busy}>
        {ISSUE_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
      </select></label>
      <label className="field">Description (optional)<textarea rows={4} maxLength={500000} value={description} onChange={event => setDescription(event.target.value)} disabled={busy} placeholder="Supports Markdown…" /></label>
      <p className="muted small" aria-live="polite">{needsParent ? 'Use More options to pick a parent for this Sub-Task.' : 'Ctrl+Enter / ⌘+Enter to create · Esc to cancel'}</p>
      <div className="modal-actions">
        <button className="ghost" type="button" disabled={busy} onClick={() => onMoreOptions({ title, issueType, description })}>More options</button>
        <button className="secondary" type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="primary" type="submit" disabled={busy || needsParent || !title.trim()} aria-keyshortcuts="Control+Enter Meta+Enter">{busy ? 'Creating…' : 'Create issue'}</button>
      </div>
    </form>
  </Modal>;
}
