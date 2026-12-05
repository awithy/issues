import { useEffect, useId, useRef, useState } from 'react';
import type { ApiClient } from '../../src/shared/client';
import './issueLabelField.css';

export function mergeLabels(labels: string[], draft: string) {
  return [...new Set([...labels, ...draft.split(',').map(label => label.trim()).filter(Boolean)])];
}

export function IssueLabelField({ api, projectId, labels, onLabelsChange, draft, onDraftChange }: {
  api: ApiClient; projectId: number; labels: string[]; onLabelsChange: (labels: string[]) => void;
  draft: string; onDraftChange: (draft: string) => void;
}) {
  const [projectLabels, setProjectLabels] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const listId = `${inputId}-suggestions`;
  const hintId = `${inputId}-hint`;
  const query = draft.trim().toLowerCase();
  const matches = projectLabels.filter(label => !labels.includes(label) && label.toLowerCase().includes(query)).slice(0, 6);
  const expanded = open && matches.length > 0;
  const active = expanded ? matches[index] : undefined;
  const optionId = (option: number) => `${listId}-${option}`;

  useEffect(() => {
    let active = true;
    // Suggestions are optional; users can still enter labels if the request fails.
    api.projectLabels(projectId).then(data => { if (active) setProjectLabels(data); }).catch(() => {});
    return () => { active = false; };
  }, [api, projectId]);

  function close() {
    setOpen(false);
    setIndex(-1);
  }

  function add(next: string[]) {
    onLabelsChange(next);
    onDraftChange('');
    setOpen(true);
    setIndex(-1);
  }

  return <div className="field">
    <label htmlFor={inputId}>Labels</label>
    {!!labels.length && <div className="labels">
      {labels.map(label => <button key={label} type="button" className="label issue-label-chip" aria-label={`Remove label ${label}`} onClick={() => {
        onLabelsChange(labels.filter(item => item !== label));
        inputRef.current?.focus();
        close();
      }}><span>{label}</span><span aria-hidden="true">×</span></button>)}
    </div>}
    <div className="issue-label-picker">
      <input id={inputId} ref={inputRef} role="combobox" autoComplete="off" aria-autocomplete="list"
        aria-describedby={hintId} aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
        aria-activedescendant={active === undefined ? undefined : optionId(index)} placeholder="Add a label" value={draft}
        onFocus={() => setOpen(true)} onBlur={close}
        onChange={event => {
          const value = event.target.value;
          if (value.includes(',')) add(mergeLabels(labels, value));
          else { onDraftChange(value); setOpen(true); setIndex(-1); }
        }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
          if (event.key === 'Escape' && expanded) {
            event.preventDefault();
            close();
          } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && matches.length) {
            event.preventDefault();
            setOpen(true);
            setIndex(event.key === 'ArrowDown' ? Math.min(index + 1, matches.length - 1) : index < 0 ? matches.length - 1 : Math.max(index - 1, 0));
          } else if (event.key === 'Enter') {
            event.preventDefault();
            if (active !== undefined) add([...labels, active]);
            else if (draft.trim()) add(mergeLabels(labels, draft));
          }
        }} />
      {expanded && <ul className="issue-label-suggestions" id={listId} role="listbox" aria-label="Project labels">
        {matches.map((label, option) => <li id={optionId(option)} key={label} role="option" aria-selected={option === index}
          title={label} onMouseDown={event => event.preventDefault()} onClick={() => add([...labels, label])}>{label}</li>)}
      </ul>}
    </div>
    <small id={hintId}>Press Enter or use commas to add labels.</small>
  </div>;
}
