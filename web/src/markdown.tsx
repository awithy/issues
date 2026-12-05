import { useRef, useState, type ClipboardEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ApiClient } from '../../src/shared/client';
import type { Attachment } from '../../src/shared/types';

// Pasted (and Jira-imported) images reference the download URL; render them through the inline preview.
const attachmentPath = /^\/api\/attachments\/\d+$/;

export function Markdown({ children }: { children: string }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
    img: ({ node: _node, src, ...props }) =>
      <img {...props} src={typeof src === 'string' && attachmentPath.test(src) ? src + '?preview=1' : src} loading="lazy" />,
  }}>{children}</ReactMarkdown>;
}

export interface ImagePasteTarget { api: ApiClient; issueId?: number; onUploaded?: (attachment: Attachment) => void }

let pasteCount = 0;
function pastedName(file: File) {
  const stamp = new Date().toISOString().slice(0, 19).replace('T', '-').replaceAll(':', '');
  const extension = file.type.split('/')[1]?.replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '') || 'png';
  return 'pasted-image-' + stamp + '.' + extension;
}

/** Uploads images pasted into a Markdown textarea as issue attachments and inserts image references. */
export function useImagePaste(target: ImagePasteTarget | undefined, value: string, onChange: (value: string) => void, onError: (error: string) => void) {
  const latest = useRef(value);
  latest.current = value;
  const [uploading, setUploading] = useState(0);
  const update = (next: string) => { latest.current = next; onChange(next); };
  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = Array.from(event.clipboardData.files).filter(file => file.type.startsWith('image/'));
    if (!target || !files.length) return;
    event.preventDefault();
    const { api, issueId, onUploaded } = target;
    if (issueId === undefined) { onError('Create the issue before pasting images.'); return; }
    const pastes = files.map(file => ({ file, name: pastedName(file), placeholder: '![Uploading image ' + ++pasteCount + '…]()' }));
    const { selectionStart, selectionEnd } = event.currentTarget;
    update(latest.current.slice(0, selectionStart) + pastes.map(p => p.placeholder).join('\n') + latest.current.slice(selectionEnd));
    setUploading(count => count + 1);
    void (async () => {
      try {
        for (const { file, name, placeholder } of pastes) {
          try {
            const attachment = await api.upload(issueId, file, name);
            onUploaded?.(attachment);
            update(latest.current.replace(placeholder, '![' + name + '](' + api.attachmentUrl(attachment.attachmentId) + ')'));
          } catch (error) {
            update(latest.current.replace(placeholder, ''));
            onError(error instanceof Error ? error.message : String(error));
          }
        }
      } finally { setUploading(count => count - 1); }
    })();
  }
  return { onPaste, uploading: uploading > 0 };
}
