import { useEffect, useId, useRef, useState } from 'react';
import type { Project } from '../../src/shared/types';
import { Modal } from './ui';
import { ignoresShortcut } from './useIssueTableKeyboard';
import './projectPicker.css';

/** P opens the project picker on every page except the issue editor, which keeps P for unsaved edits. */
export function useProjectPickerShortcut(enabled: boolean, onOpen: () => void) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'p' || event.shiftKey || ignoresShortcut(event)) return;
      event.preventDefault();
      if (!event.repeat) onOpen();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, onOpen]);
}

export function ProjectPicker({ projects, onSelect, onClose }: {
  projects: Project[];
  onSelect: (projectId: number) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const [index, setIndex] = useState(0);
  const resultsId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const activeOption = useRef<HTMLLIElement>(null);
  const query = search.trim().toLowerCase();
  const matches = projects.filter(project => project.title.toLowerCase().includes(query) || project.key.toLowerCase().includes(query) || String(project.projectId) === query)
    .sort((a, b) => a.projectId - b.projectId);
  const exactIndex = matches.findIndex(project => project.key.toLowerCase() === query || String(project.projectId) === query);
  if (exactIndex > 0) matches.unshift(matches.splice(exactIndex, 1)[0]);
  const activeIndex = Math.min(index, matches.length - 1);
  const activeProject = matches[activeIndex];
  const optionId = (projectId: number) => `${resultsId}-${projectId}`;
  useEffect(() => { searchRef.current?.focus(); }, []);
  useEffect(() => { activeOption.current?.scrollIntoView({ block: 'nearest' }); }, [activeProject?.projectId, query]);

  return <Modal title="Switch projects" onClose={onClose} dismissOnBackdrop>
    <input ref={searchRef} className="project-picker-search" role="combobox" aria-label="Search projects"
      aria-autocomplete="list" aria-expanded="true" aria-controls={resultsId}
      aria-activedescendant={activeProject ? optionId(activeProject.projectId) : undefined}
      placeholder="Project name, key, or ID" autoComplete="off" value={search}
      onChange={event => { setSearch(event.target.value); setIndex(0); }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          if (matches.length) setIndex(Math.max(0, Math.min(matches.length - 1, activeIndex + (event.key === 'ArrowDown' ? 1 : -1))));
        } else if (event.key === 'Enter') {
          event.preventDefault();
          if (activeProject && !event.repeat) onSelect(activeProject.projectId);
        }
      }} />
    <ul className="project-picker-results" id={resultsId} role="listbox" aria-label="Matching projects">
      {matches.map(project => {
        const selected = project === activeProject;
        return <li key={project.projectId} id={optionId(project.projectId)} ref={selected ? activeOption : undefined}
          role="option" aria-selected={selected} onClick={() => onSelect(project.projectId)}>
          <span>{project.title}</span><small>{project.key}</small>
        </li>;
      })}
    </ul>
    {!matches.length && <p className="muted small" role="status">No matching projects.</p>}
    <p className="project-picker-hint muted small">↑/↓ to choose · Enter to switch · Esc to cancel</p>
  </Modal>;
}
