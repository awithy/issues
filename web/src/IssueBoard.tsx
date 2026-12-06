import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, closestCorners, pointerWithin, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragOverEvent, type UniqueIdentifier,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Issue, IssueStatus } from '../../src/shared/types';
import { IssueTypeIcon } from './IssueTypeIcon';
import { Avatar, LabelChip, StatusIcon } from './issueVisuals';
import { boardLanes, type BoardLane } from './boardLanes';
import './issueBoard.css';

type Containers = Record<string, number[]>;
const containerId = (lane: string, statusId: number) => lane + '/' + statusId;
const laneOf = (container: string) => container.slice(0, container.lastIndexOf('/'));
const statusOf = (container: string) => Number(container.slice(container.lastIndexOf('/') + 1));
// Prefer what is under the pointer: cells stretch to their lane's tallest column, so corner
// distance alone favours small cards in other columns over a tall, empty cell (ISS-26).
// Keyboard drags have no pointer and fall back to the closest corners.
const collisionDetection: CollisionDetection = args => {
  const hits = pointerWithin(args);
  return hits.length ? hits : closestCorners(args);
};

export function IssueBoard({ issues, loading, columns, statuses, boardRef, changing, selectedIssueId, onSelect, issueHref, onMove, onChangeStatus }: {
  issues: Issue[];
  selectedIssueId: number | undefined;
  onSelect: (issueId: number) => void;
  loading: boolean;
  columns: IssueStatus[];
  statuses: IssueStatus[];
  boardRef: RefObject<HTMLDivElement | null>;
  changing: number | undefined;
  issueHref: (issue: Issue) => string;
  onMove: (issue: Issue, statusId: number, beforeIssueId: number | undefined) => void;
  onChangeStatus: (issue: Issue, statusId: number) => void;
}) {
  const lanes = useMemo(() => boardLanes(issues), [issues]);
  const byId = useMemo(() => new Map(issues.map(issue => [issue.issueId, issue])), [issues]);
  const saved = useMemo(() => {
    const result: Containers = {};
    for (const lane of lanes) for (const status of columns) {
      result[containerId(lane.key, status.statusId)] = lane.issues.filter(i => i.status.statusId === status.statusId).map(i => i.issueId);
    }
    return result;
  }, [lanes, columns]);
  // Local placement while dragging, and until the refreshed issues arrive.
  const [containers, setContainers] = useState(saved);
  useEffect(() => setContainers(saved), [saved]);
  const [activeId, setActiveId] = useState<number>();
  const dragEndedAt = useRef(0);
  const startContainer = useRef<string | undefined>(undefined);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    // Space only: Enter opens the selected card (ISS-29).
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] } }),
  );
  const findContainer = (id: UniqueIdentifier) => typeof id === 'string' && id in containers ? id
    : Object.keys(containers).find(key => containers[key]!.includes(Number(id)));

  function dragOver({ active, over }: DragOverEvent) {
    const from = findContainer(active.id); const to = over && findContainer(over.id);
    // Cards stay in their lane: dragging never changes a parent.
    if (!from || !to || from === to || laneOf(from) !== laneOf(to)) return;
    setContainers(previous => {
      const target = previous[to]!.filter(id => id !== active.id);
      const index = target.indexOf(Number(over!.id));
      const translated = active.rect.current.translated;
      const below = translated && over && translated.top + translated.height / 2 > over.rect.top + over.rect.height / 2;
      target.splice(index < 0 ? target.length : index + (below ? 1 : 0), 0, Number(active.id));
      return { ...previous, [from]: previous[from]!.filter(id => id !== active.id), [to]: target };
    });
  }
  function dragEnd({ active, over }: DragEndEvent) {
    setActiveId(undefined); dragEndedAt.current = Date.now();
    const container = findContainer(active.id); const issue = byId.get(Number(active.id));
    if (!over || !container || !issue) { setContainers(saved); return; }
    let list = containers[container]!;
    const from = list.indexOf(issue.issueId); const to = list.indexOf(Number(over.id));
    // Cross-column placement was already decided while dragging over the column.
    if (container === startContainer.current && findContainer(over.id) === container && to >= 0 && from !== to) list = arrayMove(list, from, to);
    setContainers({ ...containers, [container]: list });
    const statusId = statusOf(container);
    if (statusId === issue.status.statusId && list.join() === saved[container]?.join()) return;
    onMove(issue, statusId, list[list.indexOf(issue.issueId) + 1]);
  }

  const active = activeId === undefined ? undefined : byId.get(activeId);
  return <div className="board-wrap" ref={boardRef} aria-busy={loading} onClickCapture={event => {
    // A drag that ends over a card must not also open it.
    if (Date.now() - dragEndedAt.current < 300) { event.preventDefault(); event.stopPropagation(); }
  }}>
    {!issues.length ? <div className="empty-state"><span className="empty-icon">☷</span><h3>{loading ? 'Loading issues…' : 'No matching issues'}</h3></div> : <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragStart={({ active }) => { setActiveId(Number(active.id)); startContainer.current = findContainer(active.id); }}
      onDragOver={dragOver} onDragEnd={dragEnd} onDragCancel={() => { setActiveId(undefined); setContainers(saved); }}>
      <div className="board" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(200px, 1fr))` }}>
        {columns.map(status => <div key={status.statusId} className="board-column-heading">
          <StatusIcon status={status} statuses={statuses} />{status.title}<span className="board-column-count">{Object.entries(containers).filter(([key]) => statusOf(key) === status.statusId).reduce((sum, [, ids]) => sum + ids.length, 0)}</span>
        </div>)}
        {lanes.map(lane => <Lane key={lane.key} lane={lane} columns={columns} statuses={statuses} containers={containers} byId={byId}
          changing={changing} selectedIssueId={selectedIssueId} onSelect={onSelect} issueHref={issueHref} onChangeStatus={onChangeStatus} />)}
      </div>
      <DragOverlay>{active && <div className="board-card overlay"><CardBody issue={active} href={issueHref(active)} /></div>}</DragOverlay>
    </DndContext>}
  </div>;
}

function Lane({ lane, columns, statuses, containers, byId, changing, selectedIssueId, onSelect, issueHref, onChangeStatus }: {
  lane: BoardLane; columns: IssueStatus[]; statuses: IssueStatus[]; containers: Containers; byId: Map<number, Issue>;
  selectedIssueId: number | undefined; onSelect: (issueId: number) => void;
  changing: number | undefined; issueHref: (issue: Issue) => string; onChangeStatus: (issue: Issue, statusId: number) => void;
}) {
  const { parent } = lane;
  const name = parent ? parent.issueKey : 'Other issues';
  const done = lane.issues.filter(issue => issue.status.isComplete).length;
  return <>
    <div className="board-lane-heading" role="group" aria-label={'Lane ' + name}>
      {parent ? <>
        <IssueTypeIcon type={parent.issueType} />
        <a className="issue-key" href={issueHref(parent)}>{parent.issueKey}</a>
        <a className="issue-title" href={issueHref(parent)}>{parent.title}</a>
        {parent.blocked && <span className="blocked-badge">Blocked</span>}
        <span className="board-lane-progress">{done}/{lane.issues.length} done</span>
        <span className="status-control"><StatusIcon status={parent.status} statuses={statuses} /><select className="status-select"
          aria-label={'Status of ' + parent.issueKey} value={parent.status.statusId} disabled={changing === parent.issueId}
          onChange={event => onChangeStatus(parent, Number(event.target.value))}>
          {statuses.map(s => <option key={s.statusId} value={s.statusId}>{s.title}</option>)}
        </select></span>
      </> : <span className="board-lane-title">Other issues</span>}
    </div>
    {columns.map(status => {
      const id = containerId(lane.key, status.statusId);
      return <Cell key={id} id={id} label={status.title + ' in ' + name} ids={containers[id] ?? []} byId={byId} selectedIssueId={selectedIssueId} onSelect={onSelect} issueHref={issueHref} />;
    })}
  </>;
}

function Cell({ id, label, ids, byId, selectedIssueId, onSelect, issueHref }: {
  id: string; label: string; ids: number[]; byId: Map<number, Issue>;
  selectedIssueId: number | undefined; onSelect: (issueId: number) => void; issueHref: (issue: Issue) => string;
}) {
  const { setNodeRef } = useDroppable({ id });
  return <SortableContext id={id} items={ids} strategy={verticalListSortingStrategy}>
    <ul ref={setNodeRef} className="board-cell" aria-label={label}>
      {ids.map(issueId => <SortableCard key={issueId} issue={byId.get(issueId)!} href={issueHref(byId.get(issueId)!)}
        selected={issueId === selectedIssueId} onSelect={onSelect} />)}
    </ul>
  </SortableContext>;
}

function SortableCard({ issue, href, selected, onSelect }: { issue: Issue; href: string; selected: boolean; onSelect: (issueId: number) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: issue.issueId });
  return <li ref={setNodeRef} className={'board-card' + (isDragging ? ' dragging' : '') + (selected ? ' selected' : '')} data-issue-id={issue.issueId}
    style={{ transform: CSS.Translate.toString(transform), transition }} {...attributes} {...listeners} aria-current={selected ? 'true' : undefined}
    aria-label={issue.issueKey + ' ' + issue.title} onClick={event => {
      // Select first, so returning from details keeps the keyboard position.
      onSelect(issue.issueId);
      if (!(event.target instanceof Element && event.target.closest('a'))) location.hash = href;
    }}>
    <CardBody issue={issue} href={href} />
  </li>;
}

function CardBody({ issue, href }: { issue: Issue; href: string }) {
  return <>
    <div className="board-card-key"><IssueTypeIcon type={issue.issueType} /><a className="issue-key" href={href} draggable={false}>{issue.issueKey}</a>
      {issue.blocked && <span className="blocked-badge">Blocked</span>}</div>
    <a className="issue-title" href={href} draggable={false}>{issue.title}</a>
    {(issue.assignee || issue.labels.length > 0) && <div className="board-card-meta">
      {issue.assignee && <Avatar name={issue.assignee} />}
      {issue.labels.map((label, index) => <LabelChip key={index} label={label} />)}
    </div>}
  </>;
}
