import type { Issue, IssueStatus } from '../../src/shared/types';

export interface BoardLane { key: string; parent?: Issue; issues: Issue[] }

// One lane per visible top-level parent, holding all of its visible descendants;
// everything else shares a final lane. Lists keep the API's status/priority order.
export function boardLanes(issues: Issue[]): BoardLane[] {
  const byId = new Map(issues.map(issue => [issue.issueId, issue]));
  const root = (issue: Issue) => {
    let current = issue;
    while (current.parentIssueId !== null && byId.has(current.parentIssueId)) current = byId.get(current.parentIssueId)!;
    return current;
  };
  const children = new Map<number, Issue[]>();
  for (const issue of issues) {
    const top = root(issue);
    if (top === issue) continue;
    children.set(top.issueId, [...children.get(top.issueId) ?? [], issue]);
  }
  const lanes: BoardLane[] = issues.filter(issue => children.has(issue.issueId))
    .map(parent => ({ key: 'lane-' + parent.issueId, parent, issues: children.get(parent.issueId)! }));
  const others = issues.filter(issue => issue.parentIssueId === null || !byId.has(issue.parentIssueId)).filter(issue => !children.has(issue.issueId));
  if (others.length) lanes.push({ key: 'other', issues: others });
  return lanes;
}

/** Card IDs by lane, then column, in display order. */
export type BoardCells = number[][][];

export function boardCells(lanes: BoardLane[], columns: IssueStatus[]): BoardCells {
  return lanes.map(lane => columns.map(status => lane.issues.filter(issue => issue.status.statusId === status.statusId).map(issue => issue.issueId)));
}

function findCard(cells: BoardCells, issueId: number | undefined) {
  for (const [lane, row] of cells.entries()) for (const [column, ids] of row.entries()) {
    const index = issueId === undefined ? -1 : ids.indexOf(issueId);
    if (index >= 0) return { lane, column, index, ids };
  }
  return undefined;
}

/**
 * Vim-style board selection. H/L move to the nearest card in the neighbouring non-empty column of the
 * same lane, keeping the row where possible. J/K move down/up the column and continue into the next
 * lane with cards, preferring the same column, then the nearest. With no selection, any key selects
 * the first card. At an edge the selection stays.
 */
export function moveBoardSelection(cells: BoardCells, selectedId: number | undefined, key: 'h' | 'j' | 'k' | 'l'): number | undefined {
  const card = findCard(cells, selectedId);
  if (!card) return cells.flat(2)[0];
  const { lane, column, index, ids } = card;
  const step = key === 'j' || key === 'l' ? 1 : -1;
  if (key === 'h' || key === 'l') {
    for (let c = column + step; c >= 0 && c < cells[lane].length; c += step) {
      const target = cells[lane][c];
      if (target.length) return target[Math.min(index, target.length - 1)];
    }
    return selectedId;
  }
  if (index + step >= 0 && index + step < ids.length) return ids[index + step];
  for (let l = lane + step; l >= 0 && l < cells.length; l += step) {
    // Stable sort keeps the left column on distance ties.
    const nearest = cells[l].map((target, c) => ({ target, distance: Math.abs(c - column) }))
      .filter(({ target }) => target.length).sort((a, b) => a.distance - b.distance)[0];
    if (nearest) return step > 0 ? nearest.target[0] : nearest.target.at(-1);
  }
  return selectedId;
}

/**
 * Shift+K/J on the board: the move-endpoint position that swaps a card with its neighbour in the
 * same cell (`beforeIssueId` undefined means the end of the status), or undefined at an edge.
 */
export function boardReorderTarget(cells: BoardCells, issueId: number, delta: -1 | 1): { beforeIssueId: number | undefined } | undefined {
  const card = findCard(cells, issueId);
  if (!card) return undefined;
  const { index, ids } = card;
  if (delta < 0) return index > 0 ? { beforeIssueId: ids[index - 1] } : undefined;
  return index < ids.length - 1 ? { beforeIssueId: ids[index + 2] } : undefined;
}
