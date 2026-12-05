import type { Issue } from '../../src/shared/types';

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
