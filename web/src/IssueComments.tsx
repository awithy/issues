import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { ApiClient } from '../../src/shared/client';
import type { Attachment, IssueComment } from '../../src/shared/types';
import { ErrorNotice, message } from './ui';
import { Markdown, useImagePaste } from './markdown';
import './issueComments.css';

/** Comments persist immediately, independently of unsaved issue edits. */
export function IssueComments({ api, issueId, username, onUploaded }: { api: ApiClient; issueId: number; username: string; onUploaded?: (attachment: Attachment) => void }) {
  const [comments, setComments] = useState<IssueComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{ commentId: number; body: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const paste = { api, issueId, onUploaded };
  const draftImages = useImagePaste(paste, draft, setDraft, setError);
  const editImages = useImagePaste(paste, editing?.body ?? '', body => setEditing(previous => previous && { ...previous, body }), setError);
  useEffect(() => {
    let active = true;
    api.comments(issueId).then(list => { if (active) setComments(list); })
      .catch(error => { if (active) setError(message(error)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, issueId]);
  async function run(work: () => Promise<void>) {
    setBusy(true); setError('');
    try { await work(); } catch (error) { setError(message(error)); } finally { setBusy(false); }
  }
  function add(event?: FormEvent) {
    event?.preventDefault();
    if (busy || draftImages.uploading || !draft.trim()) return;
    void run(async () => { const comment = await api.addComment(issueId, draft); setComments(previous => [...previous, comment]); setDraft(''); });
  }
  function saveEdit(event?: FormEvent) {
    event?.preventDefault();
    if (busy || editImages.uploading || !editing?.body.trim()) return;
    void run(async () => {
      const updated = await api.updateComment(editing.commentId, editing.body);
      setComments(previous => previous.map(c => c.commentId === updated.commentId ? updated : c)); setEditing(undefined);
    });
  }
  const submitOnCtrlEnter = (submit: () => void) => (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); submit(); }
  };
  return <section className="attachments card issue-comments" aria-labelledby="issue-comments-heading">
    <h3 id="issue-comments-heading">Comments <span className="count">{comments.length}</span></h3>
    <p className="muted small">Comments support Markdown and pasted images, and are saved immediately. Only the author can edit a comment; anyone can delete it.</p>
    <ErrorNotice error={error} />
    {loading ? <p className="muted">Loading comments…</p> : !comments.length ? <p className="muted">No comments yet.</p> : <ol className="comment-list">
      {comments.map(comment => <li key={comment.commentId} className="comment" aria-label={'Comment by ' + comment.author}>
        <div className="comment-heading">
          <span><strong>{comment.author}</strong> <span className="muted small">{new Date(comment.createdAt).toLocaleString()}{comment.updatedAt !== comment.createdAt && ' (edited)'}</span></span>
          {editing?.commentId !== comment.commentId && <span className="comment-actions">
            {comment.author === username && <button type="button" className="ghost" disabled={busy} onClick={() => setEditing({ commentId: comment.commentId, body: comment.body })}>Edit</button>}
            <button type="button" className="ghost danger" disabled={busy} onClick={() => {
              if (confirm('Permanently delete this comment by ' + comment.author + '?')) void run(async () => {
                await api.deleteComment(comment.commentId);
                setComments(previous => previous.filter(c => c.commentId !== comment.commentId));
              });
            }}>Delete</button>
          </span>}
        </div>
        {editing?.commentId === comment.commentId ? <form onSubmit={saveEdit}>
          <textarea autoFocus aria-label="Edit comment" rows={4} maxLength={100000} value={editing.body}
            onChange={event => setEditing({ ...editing, body: event.target.value })} onPaste={editImages.onPaste}
            onKeyDown={event => {
              // Esc cancels this edit rather than leaving the issue.
              if (event.key === 'Escape') { event.preventDefault(); setEditing(undefined); }
              else submitOnCtrlEnter(saveEdit)(event);
            }} />
          <div className="comment-actions">
            <button className="primary" disabled={busy || editImages.uploading || !editing.body.trim()}>Save comment</button>
            <button type="button" className="ghost" disabled={busy} onClick={() => setEditing(undefined)}>Cancel</button>
          </div>
        </form> : <div className="markdown"><Markdown>{comment.body}</Markdown></div>}
      </li>)}
    </ol>}
    <form onSubmit={add} className="comment-form">
      <textarea aria-label="New comment" rows={4} maxLength={100000} placeholder="Add a comment… (Ctrl+Enter to post)" value={draft}
        onChange={event => setDraft(event.target.value)} onPaste={draftImages.onPaste} onKeyDown={submitOnCtrlEnter(add)} />
      <button className="secondary" disabled={busy || draftImages.uploading || !draft.trim()}>{draftImages.uploading ? 'Uploading image…' : 'Add comment'}</button>
    </form>
  </section>;
}
