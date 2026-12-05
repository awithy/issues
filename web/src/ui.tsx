import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Markdown, useImagePaste, type ImagePasteTarget } from './markdown';
export const message = (error: unknown) => error instanceof Error ? error.message : String(error);
export function ErrorNotice({ error }: { error: string }) { return error ? <div className="error" role="alert">{error}</div> : null; }
export function Modal({ title, children, onClose, className, busy = false, dismissOnBackdrop = false }: { title: string; children: ReactNode; onClose: () => void; className?: string; busy?: boolean; dismissOnBackdrop?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!; dialog.showModal();
    return () => dialog.close();
  }, []);
  function close() { if (busy) return; ref.current?.close(); onClose(); }
  return <dialog ref={ref} className={className} aria-label={title} onCancel={event => { event.preventDefault(); close(); }}
    onClick={dismissOnBackdrop ? event => {
      if (event.target !== event.currentTarget) return;
      const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
    } : undefined}>
    <div className="modal-heading"><h2>{title}</h2><button type="button" className="ghost" aria-label="Close dialog" disabled={busy} onClick={close}>✕</button></div>
    {children}
  </dialog>;
}
export function MarkdownField({ label, value, onChange, paste }: { label: string; value: string; onChange: (value: string) => void; paste?: ImagePasteTarget }) {
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState('');
  const images = useImagePaste(paste, value, onChange, setError);
  return <div className="markdown-field">
    <div className="field-heading"><label htmlFor={label}>{label}</label><div className="tabs">
      <button type="button" className={!preview ? 'active' : ''} onClick={() => setPreview(false)}>Write<span className="sr-only"> {label}</span></button>
      <button type="button" className={preview ? 'active' : ''} onClick={() => setPreview(true)}>Preview<span className="sr-only"> {label}</span></button>
    </div></div>
    <ErrorNotice error={error} />
    {preview ? <div className="markdown"><Markdown>{value || '*Nothing here yet.*'}</Markdown></div>
      : <textarea id={label} value={value} onChange={event => onChange(event.target.value)} onPaste={event => { setError(''); images.onPaste(event); }} rows={8} placeholder={label + ' supports Markdown…'} />}
    {images.uploading && <p className="muted small">Uploading image…</p>}
  </div>;
}
