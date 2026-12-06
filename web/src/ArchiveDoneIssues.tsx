import { useState, type FormEvent } from 'react';
import type { ApiClient } from '../../src/shared/client';
import { ARCHIVE_WEEKS, type ArchiveDoneResult, type ArchiveWeeks, type Project } from '../../src/shared/types';
import { ErrorNotice, Modal, message } from './ui';
export function ArchiveDoneIssues({ api, project, onClose, onArchived }: {
  api: ApiClient; project: Project; onClose: () => void; onArchived: (result: ArchiveDoneResult) => void;
}) {
  const [weeks, setWeeks] = useState<ArchiveWeeks>(2);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function archive(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try { onArchived(await api.archiveDoneIssues(project.projectId, weeks)); onClose(); }
    catch (error) { setError(message(error)); } finally { setBusy(false); }
  }
  return <Modal title="Archive done issues" onClose={onClose} busy={busy}>
    <ErrorNotice error={error} />
    <form onSubmit={archive}>
      <label className="field">Done for more than
        <select autoFocus value={weeks} onChange={event => setWeeks(Number(event.target.value) as ArchiveWeeks)}>
          {ARCHIVE_WEEKS.map(value => <option key={value} value={value}>{value} {value === 1 ? 'week' : 'weeks'}</option>)}
        </select>
      </label>
      <p className="muted small">Moves every issue in {project.key} that has been in <strong>done</strong> that long to <strong>archived</strong>. Issues are not deleted.</p>
      <div className="modal-actions"><button className="secondary" type="button" disabled={busy} onClick={onClose}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Archiving…' : 'Archive issues'}</button></div>
    </form>
  </Modal>;
}
