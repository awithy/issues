import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Issue } from '../../src/shared/types';

export type SelectionKey = 'h' | 'j' | 'k' | 'l';

/** True when a global shortcut should leave the key alone: typing, modified keys, or an open dialog. */
export function ignoresShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return true;
  const target = event.target;
  return target instanceof HTMLElement && (target.isContentEditable || !!target.closest('input, textarea, select'));
}

// The table moves through rows with J/K only; with no selection, J selects the first row and K the last.
function nextRow(issues: Issue[], selectedId: number | undefined, key: SelectionKey) {
  if (key !== 'j' && key !== 'k') return undefined;
  const index = issues.findIndex(issue => issue.issueId === selectedId);
  const nextIndex = index < 0 ? (key === 'j' ? 0 : issues.length - 1)
    : Math.max(0, Math.min(issues.length - 1, index + (key === 'j' ? 1 : -1)));
  return issues[nextIndex]?.issueId;
}

/** Keyboard shortcuts for issue lists: the table and the board. */
export function useIssueTableKeyboard({ tableKey, tableRef, issues, enabled, loading, moveSelection = nextRow, onCreate, onOpen, onChangeStatus, onAddSubTasks, onAdjustPriority }: {
  tableKey: string | undefined;
  tableRef: RefObject<HTMLDivElement | null>;
  /** Selectable issues, in display order. */
  issues: Issue[];
  enabled: boolean;
  loading: boolean;
  /** The issue to select for H/J/K/L; undefined ignores the key. */
  moveSelection?: (issues: Issue[], selectedId: number | undefined, key: SelectionKey) => number | undefined;
  onCreate: () => void;
  onOpen: (issue: Issue) => void;
  onChangeStatus: (issue: Issue) => void;
  onAddSubTasks: (issue: Issue) => void;
  onAdjustPriority: (issue: Issue, delta: -1 | 1) => Promise<void>;
}) {
  const adjustingPriority = useRef(false);
  const [selectedId, setSelectedId] = useState<number>();
  useEffect(() => { setSelectedId(undefined); }, [tableKey]);
  useEffect(() => {
    if (enabled && !loading && !issues.some(issue => issue.issueId === selectedId)) setSelectedId(undefined);
  }, [enabled, loading, issues, selectedId]);

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (ignoresShortcut(event)) return;
      const target = event.target;
      const key = event.key.toLowerCase();
      if (key === 'n' && !event.shiftKey) {
        if (event.repeat) return;
        event.preventDefault();
        onCreate();
        return;
      }
      if (loading) return;
      const selected = issues.find(issue => issue.issueId === selectedId);
      if (event.shiftKey && (key === 'j' || key === 'k')) {
        if (!selected) return;
        event.preventDefault();
        if (event.repeat || adjustingPriority.current) return;
        adjustingPriority.current = true;
        void onAdjustPriority(selected, key === 'k' ? -1 : 1)
          .finally(() => { adjustingPriority.current = false; });
      } else if (key === 's' || (key === 'n' && event.shiftKey)) {
        if (!selected || event.repeat) return;
        event.preventDefault();
        if (key === 's') onChangeStatus(selected);
        else onAddSubTasks(selected);
      } else if (key === 'enter') {
        // Keep native activation for links and buttons, even when a row is selected. Board cards are
        // sortable role="button" items without a native action, so Enter opens them.
        if (target instanceof Element && target.closest('a, button, summary, [role="button"]:not([data-issue-id])')) return;
        if (!selected || event.repeat) return;
        event.preventDefault();
        onOpen(selected);
      } else if (!event.shiftKey && (key === 'h' || key === 'j' || key === 'k' || key === 'l') && issues.length) {
        const issueId = moveSelection(issues, selectedId, key);
        if (issueId === undefined) return;
        event.preventDefault();
        setSelectedId(issueId);
        const element = tableRef.current?.querySelector<HTMLElement>(`[data-issue-id="${issueId}"]`);
        element?.focus({ preventScroll: true });
        element?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, loading, issues, selectedId, tableRef, moveSelection, onCreate, onOpen, onChangeStatus, onAddSubTasks, onAdjustPriority]);

  return { selectedIssueId: selectedId, setSelectedIssueId: setSelectedId };
}
