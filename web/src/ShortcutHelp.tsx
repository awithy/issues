import { useEffect, useState } from 'react';
import { Modal } from './ui';
import './shortcutHelp.css';

const modifier = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
const sections: { title: string; rows: [action: string, keys: string[]][] }[] = [
  { title: 'Issue list', rows: [
    ['Create an issue', ['n']],
    ['Switch projects', ['p']],
    ['Select next / previous row', ['j', '/', 'k']],
  ] },
  { title: 'Board', rows: [
    ['Select card left / below / above / right', ['h', 'j', 'k', 'l']],
    ['Move card up / down', ['Shift', 'k', '/', 'Shift', 'j']],
    ['Drag selected card', ['Space']],
  ] },
  { title: 'Selected issue', rows: [
    ['Open issue', ['Enter']],
    ['Open status picker', ['s']],
    ['Add sub-tasks', ['Shift', 'n']],
    ['Raise priority', ['Shift', 'k']],
    ['Lower priority', ['Shift', 'j']],
  ] },
  { title: 'Status picker', rows: [
    ['Choose status', ['j', '/', 'k', 'or', '↓', '/', '↑']],
    ['Save status', ['Enter']],
    ['Cancel', ['Esc']],
  ] },
  { title: 'Editing', rows: [
    ['Save issue', [modifier, 's']],
    ['Back to issue list', ['Esc']],
    ['Submit quick create', [modifier, 'Enter']],
  ] },
];

export function ShortcutHelp() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '?' || event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select'))) return;
      if (!open && document.querySelector('dialog[open]')) return;
      event.preventDefault();
      setOpen(!open);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return <>
    <button type="button" className="shortcut-help-trigger" aria-label="Keyboard shortcuts" aria-haspopup="dialog" aria-keyshortcuts="?" onClick={() => setOpen(true)}>
      <kbd>?</kbd> Keyboard shortcuts
    </button>
    {open && <Modal title="Keyboard shortcuts" className="shortcut-help" onClose={() => setOpen(false)} dismissOnBackdrop>
      <div className="shortcut-help-sections">
        {sections.map(({ title, rows }) => <section key={title}>
          <h3>{title}</h3>
          <dl>{rows.map(([action, keys]) => <div className="shortcut-help-row" key={action}>
            <dt>{action}</dt>
            <dd>{keys.map((key, i) => key === '/' || key === 'or' ? <span key={i}>/</span> : <kbd key={i}>{key}</kbd>)}</dd>
          </div>)}</dl>
        </section>)}
      </div>
    </Modal>}
  </>;
}
