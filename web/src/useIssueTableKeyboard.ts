import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Issue } from '../../src/shared/types';
import type { IssueRow } from './issueRows';

export function useIssueTableKeyboard({ tableKey, tableRef, rows, enabled, loading, onCreate, onSwitchProject, onOpen, onChangeStatus, onAddSubTasks, onAdjustPriority }: {
  tableKey: string | undefined;
  tableRef: RefObject<HTMLDivElement | null>;
  rows: IssueRow[];
  enabled: boolean;
  loading: boolean;
  onCreate: () => void;
  onSwitchProject: () => void;
  onOpen: (issue: Issue) => void;
  onChangeStatus: (issue: Issue) => void;
  onAddSubTasks: (issue: Issue) => void;
  onAdjustPriority: (issue: Issue, delta: -1 | 1) => Promise<void>;
}) {
  const adjustingPriority = useRef(false);
  const [selectedId, setSelectedId] = useState<number>();
  useEffect(() => { setSelectedId(undefined); }, [tableKey]);
  useEffect(() => {
    if (enabled && !loading && !rows.some(({ issue }) => issue.issueId === selectedId)) setSelectedId(undefined);
  }, [enabled, loading, rows, selectedId]);

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select'))) return;
      const key = event.key.toLowerCase();
      if ((key === 'n' || key === 'p') && !event.shiftKey) {
        if (event.repeat) return;
        event.preventDefault();
        if (key === 'n') onCreate();
        else onSwitchProject();
        return;
      }
      if (loading) return;
      if (event.shiftKey && (key === 'j' || key === 'k')) {
        const selected = rows.find(({ issue }) => issue.issueId === selectedId);
        if (!selected) return;
        event.preventDefault();
        if (event.repeat || adjustingPriority.current) return;
        adjustingPriority.current = true;
        void onAdjustPriority(selected.issue, key === 'k' ? -1 : 1)
          .finally(() => { adjustingPriority.current = false; });
      } else if (key === 's' || (key === 'n' && event.shiftKey)) {
        const selected = rows.find(({ issue }) => issue.issueId === selectedId);
        if (!selected || event.repeat) return;
        event.preventDefault();
        if (key === 's') onChangeStatus(selected.issue);
        else onAddSubTasks(selected.issue);
      } else if (key === 'enter') {
        // Keep native activation for links and buttons, even when a row is selected.
        if (target instanceof Element && target.closest('a, button, summary, [role="button"]')) return;
        const selected = rows.find(({ issue }) => issue.issueId === selectedId);
        if (!selected || event.repeat) return;
        event.preventDefault();
        onOpen(selected.issue);
      } else if ((key === 'j' || key === 'k') && rows.length) {
        event.preventDefault();
        const index = rows.findIndex(({ issue }) => issue.issueId === selectedId);
        const nextIndex = index < 0 ? (key === 'j' ? 0 : rows.length - 1)
          : Math.max(0, Math.min(rows.length - 1, index + (key === 'j' ? 1 : -1)));
        const issueId = rows[nextIndex].issue.issueId;
        setSelectedId(issueId);
        const row = tableRef.current?.querySelector<HTMLTableRowElement>(`tr[data-issue-id="${issueId}"]`);
        row?.focus({ preventScroll: true });
        row?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, loading, rows, selectedId, tableRef, onCreate, onSwitchProject, onOpen, onChangeStatus, onAddSubTasks, onAdjustPriority]);

  return { selectedIssueId: selectedId, setSelectedIssueId: setSelectedId };
}
