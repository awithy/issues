import { useState, type CSSProperties, type RefObject } from 'react';
import { ISSUE_PAGE_SIZES, type Issue, type IssuePageSize, type IssueSort, type IssueSortColumn, type IssueStatus, type Project } from '../../src/shared/types';
import { IssueTypeIcon } from './IssueTypeIcon';
import { Avatar, LabelChip, StatusIcon } from './issueVisuals';
import type { IssueRow } from './issueRows';
import './issueTable.css';

const GROUP_BY_STATUS_KEY = 'issues.groupByStatus';

/** A per-browser display preference, on by default. */
export function useGroupByStatus() {
  const [groupByStatus, setGroupByStatus] = useState(() => localStorage.getItem(GROUP_BY_STATUS_KEY) !== 'false');
  return [groupByStatus, (value: boolean) => { localStorage.setItem(GROUP_BY_STATUS_KEY, String(value)); setGroupByStatus(value); }] as const;
}

interface StatusGroup { status: IssueStatus; rows: IssueRow[]; roots: number }

// Rows arrive in status order, so each run of root statuses is one group; Sub-Tasks stay with their root.
function statusGroups(rows: IssueRow[]) {
  const groups: StatusGroup[] = [];
  for (const row of rows) {
    const current = groups.at(-1);
    if (row.depth === 0 && current?.status.statusId !== row.issue.status.statusId) groups.push({ status: row.issue.status, rows: [row], roots: 1 });
    else if (current) { current.rows.push(row); if (row.depth === 0) current.roots++; }
    else groups.push({ status: row.issue.status, rows: [row], roots: 1 });
  }
  return groups;
}

export function IssueFilterBar({ project, board, search, onSearch, statusFilter, onStatusFilter, labelFilters, onRemoveLabel, groupByStatus, onGroupByStatus, sort, total, complete }: {
  project: Project; board: boolean;
  search: string; onSearch: (value: string) => void;
  statusFilter: string; onStatusFilter: (value: string) => void;
  labelFilters: string[]; onRemoveLabel: (label: string) => void;
  groupByStatus: boolean; onGroupByStatus: (value: boolean) => void;
  sort: IssueSort; total: number; complete: number;
}) {
  const groupingAvailable = sort.sortBy === 'status';
  return <div className="filter-bar">
    <label className={'chip search-chip' + (search ? ' set' : '')}><span aria-hidden="true">⌕</span>
      <input aria-label="Search issues" placeholder="Search issues…" value={search} onChange={event => onSearch(event.target.value)} />
    </label>
    {!board && <select className={'chip' + (statusFilter ? ' set' : '')} aria-label="Filter by status" value={statusFilter} onChange={event => onStatusFilter(event.target.value)}>
      <option value="">All statuses</option>{project.issueStatuses.map(s => <option key={s.statusId} value={s.statusId}>{s.title}</option>)}
    </select>}
    {labelFilters.length > 0 && <div className="label-filters" role="group" aria-label="Active label filters">
      {labelFilters.map(label => <button className="chip set" key={label} aria-label={'Remove label filter ' + label} onClick={() => onRemoveLabel(label)}>
        <span className="muted">Label:</span>{label}<span className="chip-x" aria-hidden="true">×</span>
      </button>)}
    </div>}
    {!board && <button type="button" className={'chip' + (groupByStatus && groupingAvailable ? ' set' : '')} aria-pressed={groupByStatus} disabled={!groupingAvailable}
      title={groupingAvailable ? undefined : 'Grouping requires sorting by Status'} onClick={() => onGroupByStatus(!groupByStatus)}>Group by status</button>}
    <div className="filter-meta">{total} issues · {complete} complete</div>
  </div>;
}

export function IssueTable({ project, rows, loading, grouped, sort, onSort, selectedIssueId, onSelect, changing, onChangeStatus, labelFilters, onAddLabelFilter, onAddSubTasks, issueHref, tableRef, filtered, onCreate, pagination }: {
  project: Project; rows: IssueRow[]; loading: boolean; grouped: boolean;
  sort: IssueSort; onSort: (column: IssueSortColumn) => void;
  selectedIssueId: number | undefined; onSelect: (issueId: number) => void;
  changing: number | undefined; onChangeStatus: (issue: Issue, statusId: number) => void;
  labelFilters: string[]; onAddLabelFilter: (label: string) => void;
  onAddSubTasks: (issue: Issue) => void;
  issueHref: (issue: Issue) => string;
  tableRef: RefObject<HTMLDivElement | null>;
  /** Whether a view, search, or filter narrows the list, for the empty state. */
  filtered: boolean; onCreate: () => void;
  pagination: { page: number; pageSize: IssuePageSize; total: number; pageCount: number; onPage: (page: number) => void; onPageSize: (size: IssuePageSize) => void };
}) {
  const statuses = project.issueStatuses;
  const renderRow = ({ issue, depth }: IssueRow) => {
    const selected = selectedIssueId === issue.issueId;
    return <tr key={issue.issueId} data-issue-id={issue.issueId} tabIndex={-1} className={selected ? 'selected' : undefined} aria-current={selected ? 'true' : undefined} onClick={event => {
      onSelect(issue.issueId);
      if (!(event.target instanceof Element && event.target.closest('a, button, input, textarea, select, [contenteditable], [role="button"]'))) event.currentTarget.focus({ preventScroll: true });
    }}>
      <td className="priority-cell" title="Priority">{issue.priority}</td>
      <td className="key-cell"><a className="issue-key" href={issueHref(issue)}>{issue.issueKey}</a></td>
      <td className="type-cell"><IssueTypeIcon type={issue.issueType} /></td>
      <td className={'title-cell' + (depth ? ' sub-task' : '')} style={{ '--indent': 12 + depth * 24 + 'px', paddingInlineStart: 12 + depth * 24 } as CSSProperties}>
        <div className="title-cell-content">
          <a className="issue-title" href={issueHref(issue)}>{issue.title}</a>
          {(issue.blocked || issue.attachments.length > 0 || issue.labels.length > 0) && <span className="title-tags">
            {issue.blocked && <span className="blocked-badge">Blocked</span>}
            {issue.attachments.length > 0 && <span className="file-count" title="Attachments">↗ {issue.attachments.length}</span>}
            {issue.labels.map((label, index) => <LabelChip key={index} label={label} pressed={labelFilters.includes(label)} onClick={() => onAddLabelFilter(label)} />)}
          </span>}
        </div>
      </td>
      <td className="assignee-cell"><Avatar name={issue.assignee} /></td>
      <td className="status-cell"><div className="status-control"><StatusIcon status={issue.status} statuses={statuses} />
        <select className="status-select" aria-label={'Status of ' + issue.issueKey} value={issue.status.statusId} disabled={changing === issue.issueId}
          onChange={event => onChangeStatus(issue, Number(event.target.value))}>{statuses.map(s => <option key={s.statusId} value={s.statusId}>{s.title}</option>)}</select>
      </div></td>
      <td className="issue-actions"><button className="ghost" aria-label={'Add sub-tasks to ' + issue.issueKey} aria-keyshortcuts={selected ? 'Shift+N' : undefined} title="Add sub-tasks" onClick={() => onAddSubTasks(issue)}><IssueTypeIcon type="Sub-Task" /></button></td>
    </tr>;
  };
  const { page, pageSize, total, pageCount } = pagination;
  return <>
    <div className="table-wrap" ref={tableRef} aria-busy={loading}>
      <table className="issues-table">
        <thead><tr>
          <th scope="col" className="priority-cell" title="Lower numbers come first within each status">Priority</th>
          <SortHeader column="key" title="Key" sort={sort} onSort={onSort} />
          <SortHeader column="type" title="Type" sort={sort} onSort={onSort} />
          <th scope="col">Title</th>
          <SortHeader column="assignee" title="Assignee" sort={sort} onSort={onSort} />
          <SortHeader column="status" title="Status" sort={sort} onSort={onSort} />
          <th scope="col" aria-label="Actions" />
        </tr></thead>
        {grouped ? statusGroups(rows).map((group, index) => <tbody key={index}>
          <tr className="status-group"><th scope="rowgroup" colSpan={7}>
            <span className="status-group-heading"><StatusIcon status={group.status} statuses={statuses} />{group.status.title}<span className="status-group-count">{group.roots}</span></span>
          </th></tr>
          {group.rows.map(renderRow)}
        </tbody>) : <tbody>{rows.map(renderRow)}</tbody>}
      </table>
      {!rows.length && <div className="empty-state"><span className="empty-icon">☷</span><h3>{loading ? 'Loading issues…' : filtered ? 'No matching issues' : 'A fresh start'}</h3>
        {!loading && <><p>{filtered ? 'Try different search, status, or label filters, or edit the view filters.' : 'Create your first issue and give the work a place to live.'}</p>{!filtered && <button className="secondary" onClick={onCreate}>Create first issue</button>}</>}
      </div>}
    </div>
    <nav className="pagination" aria-label="Issue pagination">
      <span aria-live="polite">{loading ? 'Loading issues…' : total ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total} issues` : '0 issues'}</span>
      <label className="page-size">Rows <select aria-label="Items per page" value={pageSize} onChange={event => pagination.onPageSize(Number(event.target.value) as IssuePageSize)}>
        {ISSUE_PAGE_SIZES.map(size => <option key={size} value={size}>{size}</option>)}
      </select></label>
      <div className="pagination-actions">
        <button className="secondary" aria-label="Previous" title="Previous page" disabled={loading || page <= 1} onClick={() => pagination.onPage(page - 1)}>‹</button>
        <span>{page} / {pageCount}</span>
        <button className="secondary" aria-label="Next" title="Next page" disabled={loading || page >= pageCount} onClick={() => pagination.onPage(page + 1)}>›</button>
      </div>
    </nav>
  </>;
}

function SortHeader({ column, title, sort, onSort }: { column: IssueSortColumn; title: string; sort: IssueSort; onSort: (column: IssueSortColumn) => void }) {
  const active = sort.sortBy === column;
  return <th scope="col" className={column + '-header'} aria-sort={active ? sort.sortDirection === 'asc' ? 'ascending' : 'descending' : 'none'}>
    <button className="sort-header" onClick={() => onSort(column)} aria-label={'Sort by ' + title} title={'Sort by ' + title + (active && sort.sortDirection === 'asc' ? ' descending' : ' ascending')}>
      {title}<span className="sort-arrow" aria-hidden="true">{active ? sort.sortDirection === 'asc' ? '↑' : '↓' : '↕'}</span>
    </button>
  </th>;
}
