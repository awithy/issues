import type { IssueStatus } from '../../src/shared/types';
import { stableColor } from './projectIcons';

const incompleteHues = ['var(--muted)', 'var(--violet)', 'var(--blue)', 'var(--amber)'];

/**
 * Statuses are customisable, so the icon comes from workflow position: complete statuses
 * are checks (muted after the first complete one), incomplete ones fill as work advances.
 */
export function statusVisual(status: IssueStatus, statuses: IssueStatus[]) {
  if (status.isComplete) {
    const first = statuses.find(s => s.isComplete);
    return { color: !first || first.statusId === status.statusId ? 'var(--green)' : 'var(--faint)', fill: 1, dashed: false };
  }
  const incomplete = statuses.filter(s => !s.isComplete);
  const index = Math.max(0, incomplete.findIndex(s => s.statusId === status.statusId));
  if (index === 0) return { color: 'var(--faint)', fill: 0, dashed: true };
  const position = index / Math.max(1, incomplete.length - 1);
  return { color: incompleteHues[Math.min(3, Math.ceil(position * 4) - 1)], fill: index / incomplete.length, dashed: false };
}

export function StatusIcon({ status, statuses }: { status: IssueStatus; statuses: IssueStatus[] }) {
  const { color, fill, dashed } = statusVisual(status, statuses);
  const angle = fill * 2 * Math.PI;
  return <svg className="status-icon" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="8" cy="8" r="6" fill={fill === 1 ? color : 'none'} stroke={color} strokeWidth="1.6" strokeDasharray={dashed ? '2 2' : undefined} />
    {fill > 0 && fill < 1 && <path d={`M8 8V4A4 4 0 ${fill > .5 ? 1 : 0} 1 ${8 + 4 * Math.sin(angle)} ${8 - 4 * Math.cos(angle)}Z`} fill={color} />}
    {fill === 1 && <path d="m5.5 8 1.8 1.8L10.8 6.3" stroke="var(--background)" strokeWidth="1.6" fill="none" />}
  </svg>;
}

export function Avatar({ name }: { name: string }) {
  return <span className={'assignee' + (name ? '' : ' unassigned')}>
    {name ? <span className="assignee-avatar" aria-hidden="true" style={{ backgroundColor: stableColor(name) }}>{name.slice(0, 1).toUpperCase()}</span>
      : <span className="assignee-avatar" aria-hidden="true" />}
    {name || 'Unassigned'}
  </span>;
}

export function LabelChip({ label, pressed, onClick }: { label: string; pressed?: boolean; onClick?: () => void }) {
  const content = <><i aria-hidden="true" style={{ backgroundColor: stableColor(label) }} />{label}</>;
  return onClick ? <button type="button" className="label" aria-label={'Filter by label ' + label} aria-pressed={pressed} onClick={onClick}>{content}</button>
    : <span className="label">{content}</span>;
}
