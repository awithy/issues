import type pg from 'pg';
import type { ArchiveDoneResult, ArchiveWeeks, Attachment, CreateIssueInput, IssueComment, Issue, UpdateIssueInput, Project, StatusInput, IssueFilters, IssuePagination, IssuePage, ProjectView, ViewInput } from '../shared/types.js';
import { DEFAULT_STATUSES } from '../shared/types.js';
import { HttpError, transaction } from './db.js';
type Db = pg.Pool | pg.PoolClient;
const statusJson = "json_build_object('statusId', s.status_id, 'title', s.title, 'isComplete', s.is_complete)";
const viewColumns = 'view_id AS "viewId", project_id AS "projectId", title, filters';
const projectSelect =   "SELECT p.project_id AS \"projectId\", p.title, p.key, " +
  "COALESCE((SELECT json_agg(" + statusJson + " ORDER BY s.position) FROM issue_statuses s WHERE s.project_id=p.project_id), '[]') AS \"issueStatuses\", " +
  "COALESCE((SELECT json_agg(v ORDER BY v.\"viewId\") FROM (SELECT " + viewColumns + " FROM project_views WHERE project_id=p.project_id) v), '[]') AS views FROM projects p";
const attachmentColumns = 'attachment_id AS "attachmentId", filename, content_type AS "contentType", octet_length(data) AS size, created_at AS "createdAt"';
const commentColumns = 'comment_id AS "commentId", issue_id AS "issueId", author, body, created_at AS "createdAt", updated_at AS "updatedAt"';
const issueSelect =   "SELECT i.issue_id AS \"issueId\", i.project_id AS \"projectId\", p.key || '-' || i.issue_number AS \"issueKey\", " +
  "i.issue_type AS \"issueType\", i.parent_issue_id AS \"parentIssueId\", i.title, i.description, i.notes, i.priority, i.blocked, i.labels, i.assignee, i.created_at AS \"createdAt\", i.updated_at AS \"updatedAt\", i.resolution_date AS \"resolutionDate\", " + statusJson + " AS status, " +
  "COALESCE((SELECT json_agg(a ORDER BY a.\"attachmentId\") FROM (SELECT " + attachmentColumns + " FROM attachments WHERE issue_id=i.issue_id) a), '[]') AS attachments, " +
  "COALESCE((SELECT json_agg(json_build_object('issueId', linked.issue_id, 'projectId', linked.project_id, 'issueKey', lp.key || '-' || linked.issue_number, 'title', linked.title) ORDER BY lp.key, linked.issue_number) " +
  "FROM issue_links l JOIN issues linked ON linked.issue_id=CASE WHEN l.issue_id_a=i.issue_id THEN l.issue_id_b ELSE l.issue_id_a END " +
  "JOIN projects lp ON lp.project_id=linked.project_id WHERE l.issue_id_a=i.issue_id OR l.issue_id_b=i.issue_id), '[]') AS \"linkedIssues\" " +
  "FROM issues i JOIN projects p USING (project_id) JOIN issue_statuses s ON s.status_id=i.status_id";
function issueWhere(ref: string | number) {
  return /^\d+$/.test(String(ref)) ? 'i.issue_id=$1' : "p.key || '-' || i.issue_number=$1";
}
export class Repository {
  constructor(public pool: pg.Pool) {}
  async projects(recentFor?: string) {
    if (recentFor === undefined) return (await this.pool.query<Project>(projectSelect + ' ORDER BY p.project_id')).rows;
    return (await this.pool.query<Project>(projectSelect + `
      LEFT JOIN project_activity a ON a.project_id=p.project_id AND a.username=$1
      ORDER BY a.changed_at DESC NULLS LAST, lower(p.title), p.key`, [recentFor])).rows;
  }
  private async recordProjectChange(db: pg.PoolClient, username: string, ...projectIds: number[]) {
    await db.query(`
      INSERT INTO project_activity(project_id,username,changed_at)
      SELECT DISTINCT project_id, $1::text, statement_timestamp() FROM unnest($2::int[]) AS p(project_id) ORDER BY project_id
      ON CONFLICT (project_id,username) DO UPDATE
        SET changed_at=GREATEST(project_activity.changed_at, excluded.changed_at)`, [username, projectIds]);
  }
  async project(id: number, db: Db = this.pool) {
    const row = (await db.query<Project>(projectSelect + ' WHERE p.project_id=$1', [id])).rows[0];
    if (!row) throw new HttpError(404, 'Project not found'); return row;
  }
  async createProject(title: string, key: string, username: string) {
    return transaction(this.pool, async db => {
      const { rows: [row] } = await db.query<{ project_id: number }>('INSERT INTO projects(title, key) VALUES ($1,$2) RETURNING project_id', [title, key]);
      const id = row!.project_id;
      for (const [position, status] of DEFAULT_STATUSES.entries()) await db.query('INSERT INTO issue_statuses(project_id,title,is_complete,position) VALUES ($1,$2,$3,$4)', [id, status.title, status.isComplete, position]);
      await this.recordProjectChange(db, username, id);
      return this.project(id, db);
    });
  }
  async updateProject(id: number, input: { title?: string; issueStatuses?: StatusInput[] }, username: string) {
    return transaction(this.pool, async db => {
      await db.query('SELECT project_id FROM projects WHERE project_id=$1 FOR UPDATE', [id]);
      const project = await this.project(id, db);
      if (input.title !== undefined) await db.query('UPDATE projects SET title=$2 WHERE project_id=$1', [id, input.title]);
      if (input.issueStatuses) {
        const keep = input.issueStatuses.flatMap(s => s.statusId === undefined ? [] : [s.statusId]);
        if (new Set(keep).size !== keep.length || keep.some(id => !project.issueStatuses.some(s => s.statusId === id))) throw new HttpError(400, 'Invalid or repeated status ID');
        const removed = project.issueStatuses.filter(s => !keep.includes(s.statusId)).map(s => s.statusId);
        const used = await db.query('SELECT 1 FROM issues WHERE project_id=$1 AND status_id=ANY($2::int[]) LIMIT 1', [id, removed]);
        if (used.rowCount) throw new HttpError(409, 'Move issues out of a status before deleting it');
        if (project.views.some(v => v.filters.statusIds.some(id => removed.includes(id)))) throw new HttpError(409, 'Remove the status from saved views before deleting it');
        await db.query('DELETE FROM issue_statuses WHERE project_id=$1 AND status_id=ANY($2::int[])', [id, removed]);
        for (const [position, status] of input.issueStatuses.entries()) {
          if (status.statusId !== undefined) await db.query('UPDATE issue_statuses SET title=$2, is_complete=$3, position=$4 WHERE status_id=$1', [status.statusId, status.title, status.isComplete, position]);
          else await db.query('INSERT INTO issue_statuses(project_id,title,is_complete,position) VALUES ($1,$2,$3,$4)', [id, status.title, status.isComplete, position]);
        }
      }
      await this.recordProjectChange(db, username, id);
      return this.project(id, db);
    });
  }
  async deleteProject(id: number) {
    const result = await this.pool.query('DELETE FROM projects WHERE project_id=$1', [id]);
    if (!result.rowCount) throw new HttpError(404, 'Project not found');
  }
  async views(projectId: number) { return (await this.project(projectId)).views; }
  async view(projectId: number, viewId: number, db: Db = this.pool) {
    const row = (await db.query<ProjectView>('SELECT ' + viewColumns + ' FROM project_views WHERE project_id=$1 AND view_id=$2', [projectId, viewId])).rows[0];
    if (!row) throw new HttpError(404, 'View not found'); return row;
  }
  async saveView(projectId: number, input: Partial<ViewInput>, username: string, viewId?: number) {
    return transaction(this.pool, async db => {
      await db.query('SELECT project_id FROM projects WHERE project_id=$1 FOR UPDATE', [projectId]);
      const project = await this.project(projectId, db);
      const current = viewId === undefined ? undefined : await this.view(projectId, viewId, db);
      const title = input.title ?? current!.title;
      const filters = input.filters ?? current!.filters;
      if (filters.statusIds.some(id => !project.issueStatuses.some(s => s.statusId === id))) throw new HttpError(400, 'Status does not belong to this project');
      const values = [projectId, title, JSON.stringify(filters)];
      const { rows: [view] } = viewId === undefined
        ? await db.query<ProjectView>('INSERT INTO project_views(project_id,title,filters) VALUES ($1,$2,$3) RETURNING ' + viewColumns, values)
        : await db.query<ProjectView>('UPDATE project_views SET title=$2,filters=$3 WHERE project_id=$1 AND view_id=$4 RETURNING ' + viewColumns, [...values, viewId]);
      if (!view) throw new HttpError(404, 'View not found');
      await this.recordProjectChange(db, username, projectId);
      return view;
    });
  }
  async deleteView(projectId: number, viewId: number, username: string) {
    await transaction(this.pool, async db => {
      const result = await db.query('DELETE FROM project_views WHERE project_id=$1 AND view_id=$2', [projectId, viewId]);
      if (!result.rowCount) throw new HttpError(404, 'View not found');
      await this.recordProjectChange(db, username, projectId);
    });
  }
  async projectLabels(projectId: number) {
    const { rows: [row] } = await this.pool.query<{ labels: string[] }>(`
      SELECT ARRAY(SELECT DISTINCT label FROM issues i CROSS JOIN LATERAL unnest(i.labels) AS labels(label)
        WHERE i.project_id=p.project_id ORDER BY label) AS labels
      FROM projects p WHERE p.project_id=$1`, [projectId]);
    if (!row) throw new HttpError(404, 'Project not found');
    return row.labels;
  }
  async issues(projectId: number, filters: IssueFilters): Promise<Issue[]>;
  async issues(projectId: number, filters: IssueFilters, pagination: IssuePagination): Promise<IssuePage>;
  async issues(projectId: number, filters: IssueFilters, pagination?: IssuePagination): Promise<Issue[] | IssuePage> {
    await this.project(projectId);
    const values: unknown[] = [projectId];
    let where = ' WHERE i.project_id=$1';
    let statusWhere = '';
    if (filters.viewId) {
      const view = await this.view(projectId, filters.viewId);
      if (view.filters.labels.length) { values.push(view.filters.labels); where += ' AND i.labels @> $' + values.length + '::text[]'; }
      if (view.filters.statusIds.length) { values.push(view.filters.statusIds); statusWhere += ' AND i.status_id=ANY($' + values.length + '::int[])'; }
      if (view.filters.issueTypes.length) { values.push(view.filters.issueTypes); where += ' AND i.issue_type=ANY($' + values.length + '::text[])'; }
    }
    if (filters.labels?.length) { values.push(filters.labels); where += ' AND i.labels @> $' + values.length + '::text[]'; }
    if (filters.statusId) { values.push(filters.statusId); statusWhere += ' AND i.status_id=$' + values.length; }
    if (filters.search) {
      values.push('%' + filters.search + '%'); const param = '$' + values.length;
      where += " AND (i.title ILIKE " + param + " OR p.key || '-' || i.issue_number ILIKE " + param + " OR i.assignee ILIKE " + param + " OR array_to_string(i.labels, ',') ILIKE " + param + ')';
    }
    let matching = '';
    if (filters.includeSubTasks && statusWhere) {
      // Expand matching parents through all descendant statuses. Other filters
      // still apply at each level; UNION deduplicates children already matched.
      const from = ' FROM issues i JOIN projects p USING (project_id)';
      matching = 'WITH RECURSIVE matching_issues AS (SELECT i.issue_id' + from + where + statusWhere +
        ' UNION SELECT i.issue_id' + from +
        ' JOIN matching_issues parent ON i.parent_issue_id=parent.issue_id' + where + ') ';
      where = ' WHERE i.issue_id IN (SELECT issue_id FROM matching_issues)';
    } else {
      where += statusWhere;
    }
    // Only allowlisted expressions and directions are interpolated into SQL.
    const sortColumns = { key: 'i.issue_number', type: 'lower(i.issue_type)', status: 's.position', assignee: "NULLIF(lower(i.assignee), '')" };
    const sortBy = filters.sortBy ?? 'status';
    const direction = (filters.sortDirection ?? 'asc') === 'asc' ? 'ASC' : 'DESC';
    // Priority only orders within a status, even when status order is reversed.
    const orderBy = ' ORDER BY ' + sortColumns[sortBy] + ' ' + direction + ' NULLS LAST' +
      (sortBy === 'status' ? ', i.priority ASC' : '') + (sortBy === 'key' ? '' : ', i.issue_number DESC');
    if (!pagination) return (await this.pool.query<Issue>(matching + issueSelect + where + orderBy, values)).rows;
    const counts = (await this.pool.query<{ total: number; complete: number }>(
      matching + 'SELECT count(*)::int AS total, count(*) FILTER (WHERE s.is_complete)::int AS complete ' +
      'FROM issues i JOIN projects p USING (project_id) JOIN issue_statuses s ON s.status_id=i.status_id' + where, values,
    )).rows[0]!;
    const page = Math.min(pagination.page, Math.max(1, Math.ceil(counts.total / pagination.pageSize)));
    values.push(pagination.pageSize, (page - 1) * pagination.pageSize);
    const items = (await this.pool.query<Issue>(matching + issueSelect + where + orderBy + ' LIMIT $' + (values.length - 1) + ' OFFSET $' + values.length, values)).rows;
    return { items, ...counts, page, pageSize: pagination.pageSize };
  }
  async issue(ref: string | number, db: Db = this.pool) {
    const row = (await db.query<Issue>(issueSelect + ' WHERE ' + issueWhere(ref), [ref])).rows[0];
    if (!row) throw new HttpError(404, 'Issue not found'); return row;
  }
  async subTasks(ref: string | number) {
    const parent = await this.issue(ref);
    return (await this.pool.query<Issue>(issueSelect + ' WHERE i.parent_issue_id=$1 ORDER BY p.key, s.position, i.priority, i.issue_number DESC', [parent.issueId])).rows;
  }
  async validateParent(db: Db, issueType: string, parentIssueId: number | null, issueId?: number) {
    if ((issueType === 'Sub-Task') !== (parentIssueId !== null)) throw new HttpError(400, 'Only Sub-Tasks can have a parent, and Sub-Tasks must have a parent');
    if (parentIssueId === null) return;
    if (!(await db.query('SELECT 1 FROM issues WHERE issue_id=$1', [parentIssueId])).rowCount) throw new HttpError(400, 'Parent issue not found');
    if (issueId !== undefined) {
      const cycle = await db.query(`WITH RECURSIVE ancestors AS (
        SELECT issue_id, parent_issue_id FROM issues WHERE issue_id=$1
        UNION
        SELECT i.issue_id, i.parent_issue_id FROM issues i JOIN ancestors a ON i.issue_id=a.parent_issue_id
      ) SELECT 1 FROM ancestors WHERE issue_id=$2`, [parentIssueId, issueId]);
      if (cycle.rowCount) throw new HttpError(400, 'An issue cannot be its own parent or a descendant of itself');
    }
  }
  async lockParents(db: Db) {
    // Parents can span projects; serialize graph edits so concurrent edits cannot create cycles.
    await db.query("SELECT pg_advisory_xact_lock(hashtext(current_schema() || '.issue_parents'))");
  }
  async createIssue(projectId: number, input: CreateIssueInput, username: string) {
    return transaction(this.pool, async db => {
      if (input.parentIssueId != null) await this.lockParents(db);
      // Both paths lock the project; explicit numbers advance the counter but never lower it.
      const { rows: [counter] } = await db.query<{ issue_number: number }>(
        input.issueNumber === undefined
          ? 'UPDATE projects SET next_issue_number=next_issue_number+1 WHERE project_id=$1 RETURNING next_issue_number-1 AS issue_number'
          : 'UPDATE projects SET next_issue_number=GREATEST(next_issue_number,$2::integer+1) WHERE project_id=$1 RETURNING $2::integer AS issue_number',
        input.issueNumber === undefined ? [projectId] : [projectId, input.issueNumber],
      );
      if (!counter) throw new HttpError(404, 'Project not found');
      const project = await this.project(projectId, db);
      const statusId = input.statusId ?? project.issueStatuses[0]!.statusId;
      if (!project.issueStatuses.some(s => s.statusId === statusId)) throw new HttpError(400, 'Status does not belong to this project');
      const issueType = input.issueType ?? 'Issue';
      const parentIssueId = input.parentIssueId ?? null;
      await this.validateParent(db, issueType, parentIssueId);
      const { rows: [row] } = await db.query<{ issue_id: number }>('INSERT INTO issues(project_id,issue_number,title,description,notes,status_id,labels,assignee,issue_type,parent_issue_id,created_at,updated_at,resolution_date,priority,blocked,status_changed_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11::timestamptz,now()),COALESCE($12::timestamptz,$11::timestamptz,now()),$13,$14,$15,COALESCE($11::timestamptz,now())) RETURNING issue_id', [projectId, counter.issue_number, input.title, input.description ?? '', input.notes ?? '', statusId, input.labels ?? [], input.assignee ?? '', issueType, parentIssueId, input.createdAt ?? null, input.updatedAt ?? null, input.resolutionDate ?? null, input.priority ?? 0, input.blocked ?? false]);
      await this.recordProjectChange(db, username, projectId);
      return this.issue(row!.issue_id, db);
    });
  }
  private async lockIssueProjects(db: pg.PoolClient, ref: string | number, destinationId?: number) {
    const initial = await this.issue(ref, db);
    // One lock order for moves in either direction, shared with issue numbering and status writes.
    await db.query('SELECT project_id FROM projects WHERE project_id=ANY($1::int[]) ORDER BY project_id FOR NO KEY UPDATE',
      [destinationId === undefined ? [initial.projectId] : [initial.projectId, destinationId]]);
    const current = await this.issue(ref, db);
    if (current.issueId !== initial.issueId || current.projectId !== initial.projectId) {
      throw new HttpError(409, 'The issue changed projects. Refresh and try again.');
    }
    return current;
  }
  private async nextStatusPriority(db: pg.PoolClient, projectId: number, statusId: number) {
    const { rows: [row] } = await db.query<{ highest: number | null }>(
      'SELECT max(priority) AS highest FROM issues WHERE project_id=$1 AND status_id=$2', [projectId, statusId]);
    const priority = (row!.highest ?? -1) + 1;
    if (priority > 2147483647) throw new HttpError(409, 'Priority limit reached');
    return priority;
  }
  async updateIssue(ref: string | number, input: UpdateIssueInput, username: string) {
    return transaction(this.pool, async db => {
      if (input.parentIssueId !== undefined) await this.lockParents(db);
      const current = await this.lockIssueProjects(db, ref);
      const project = await this.project(current.projectId, db);
      if (current.parentIssueId !== null && input.issueType !== undefined && input.issueType !== current.issueType && input.parentIssueId !== null) throw new HttpError(400, 'Remove the parent before changing a Sub-Task type (send parentIssueId: null with the new type)');
      await this.validateParent(db, input.issueType ?? current.issueType, input.parentIssueId === undefined ? current.parentIssueId : input.parentIssueId, current.issueId);
      if (input.statusId !== undefined && !project.issueStatuses.some(s => s.statusId === input.statusId)) throw new HttpError(400, 'Status does not belong to this project');
      if (input.statusId !== undefined && input.statusId !== current.status.statusId) {
        input = { ...input, priority: await this.nextStatusPriority(db, current.projectId, input.statusId) };
      }
      const columns: Record<string, string> = { title: 'title', description: 'description', notes: 'notes', statusId: 'status_id', priority: 'priority', blocked: 'blocked', labels: 'labels', assignee: 'assignee', issueType: 'issue_type', parentIssueId: 'parent_issue_id', resolutionDate: 'resolution_date', updatedAt: 'updated_at' };
      const values: unknown[] = [current.issueId];
      const sets = Object.entries(input).map(([key, value]) => { values.push(value); return columns[key] + '=$' + values.length; });
      if (input.updatedAt === undefined) sets.push('updated_at=now()');
      if (input.statusId !== undefined && input.statusId !== current.status.statusId) {
        values.push(input.updatedAt ?? null); sets.push('status_changed_at=COALESCE($' + values.length + '::timestamptz,now())');
      }
      await db.query('UPDATE issues SET ' + sets.join(',') + ' WHERE issue_id=$1', values);
      await this.recordProjectChange(db, username, current.projectId);
      return this.issue(current.issueId, db);
    });
  }
  async adjustIssuePriority(ref: string | number, delta: -1 | 1, username: string) {
    return transaction(this.pool, async db => {
      const current = await this.lockIssueProjects(db, ref);
      const priority = current.priority + delta;
      if (priority < 0) return current;
      const checkRange = (value: number) => {
        if (value < -2147483648 || value > 2147483647) throw new HttpError(409, 'Priority limit reached');
      };
      checkRange(priority);
      // Include hidden/off-page issues, but never shift another project or status.
      const { rows } = await db.query<{ issue_id: number; priority: number }>(
        'SELECT issue_id, priority FROM issues WHERE project_id=$1 AND status_id=$2 AND issue_id<>$3',
        [current.projectId, current.status.statusId, current.issueId],
      );
      const occupied = new Map<number, number[]>();
      for (const row of rows) {
        const ids = occupied.get(row.priority) ?? [];
        ids.push(row.issue_id);
        occupied.set(row.priority, ids);
      }
      const affected = [current.issueId];
      // Displace conflicts opposite to the move, stopping at the first free value.
      for (let cursor = priority; occupied.has(cursor); cursor -= delta) {
        if (cursor - delta < 0) return current;
        checkRange(cursor - delta);
        affected.push(...occupied.get(cursor)!);
      }
      await db.query(
        'UPDATE issues SET priority=CASE WHEN issue_id=$1 THEN $2::integer ELSE priority-$3::integer END, updated_at=now() WHERE issue_id=ANY($4::integer[])',
        [current.issueId, priority, delta, affected],
      );
      await this.recordProjectChange(db, username, current.projectId);
      return this.issue(current.issueId, db);
    });
  }
  async moveIssue(ref: string | number, statusId: number, username: string, beforeIssueId?: number) {
    return transaction(this.pool, async db => {
      const current = await this.lockIssueProjects(db, ref);
      const project = await this.project(current.projectId, db);
      if (!project.issueStatuses.some(s => s.statusId === statusId)) throw new HttpError(400, 'Status does not belong to this project');
      // Canonical status order, including issues hidden by filters or other board lanes.
      const { rows } = await db.query<{ issue_id: number; priority: number }>(
        'SELECT issue_id, priority FROM issues WHERE project_id=$1 AND status_id=$2 ORDER BY priority, issue_number DESC',
        [current.projectId, statusId],
      );
      const others = rows.filter(row => row.issue_id !== current.issueId);
      const index = beforeIssueId === undefined ? others.length : others.findIndex(row => row.issue_id === beforeIssueId);
      if (index < 0 || beforeIssueId === current.issueId) throw new HttpError(409, 'The issue to move before is no longer in that status. Refresh and try again.');
      const order = others.map(row => row.issue_id);
      order.splice(index, 0, current.issueId);
      if (current.status.statusId === statusId && order.every((id, i) => id === rows[i]!.issue_id)) return current;
      // Renumber densely so drops between tied priorities are exact. Only changed rows are written,
      // and only the moved issue's update timestamp advances.
      const changed = others.flatMap(row => {
        const priority = order.indexOf(row.issue_id);
        return priority === row.priority ? [] : [[row.issue_id, priority]];
      });
      if (changed.length) await db.query(
        'UPDATE issues i SET priority=v.priority FROM unnest($1::integer[], $2::integer[]) AS v(issue_id, priority) WHERE i.issue_id=v.issue_id',
        [changed.map(c => c[0]), changed.map(c => c[1])],
      );
      await db.query('UPDATE issues SET status_changed_at=CASE WHEN status_id=$2 THEN status_changed_at ELSE now() END, status_id=$2, priority=$3, updated_at=now() WHERE issue_id=$1', [current.issueId, statusId, index]);
      await this.recordProjectChange(db, username, current.projectId);
      return this.issue(current.issueId, db);
    });
  }
  async transferIssue(ref: string | number, projectId: number, statusId: number, username: string) {
    return transaction(this.pool, async db => {
      const issue = await this.lockIssueProjects(db, ref, projectId);
      if (issue.projectId === projectId) throw new HttpError(400, 'Choose a different destination project');
      const destination = await this.project(projectId, db);
      if (!destination.issueStatuses.some(s => s.statusId === statusId)) throw new HttpError(400, 'Status does not belong to the destination project');
      const priority = await this.nextStatusPriority(db, projectId, statusId);
      const { rows: [counter] } = await db.query<{ issue_number: number }>(
        'UPDATE projects SET next_issue_number=next_issue_number+1 WHERE project_id=$1 AND next_issue_number<2147483647 RETURNING next_issue_number-1 AS issue_number', [projectId]);
      if (!counter) throw new HttpError(409, 'Destination issue number limit reached');
      await db.query('UPDATE issues SET project_id=$2, issue_number=$3, status_id=$4, priority=$5, status_changed_at=now(), updated_at=now() WHERE issue_id=$1',
        [issue.issueId, projectId, counter.issue_number, statusId, priority]);
      await this.recordProjectChange(db, username, issue.projectId, projectId);
      return this.issue(issue.issueId, db);
    });
  }
  /** Moves issues that entered the "done" status more than `weeks` ago to "archived". */
  async archiveDoneIssues(projectId: number, weeks: ArchiveWeeks, username: string): Promise<ArchiveDoneResult> {
    return transaction(this.pool, async db => {
      // Same project lock as status writes, so destination priorities stay unique.
      await db.query('SELECT project_id FROM projects WHERE project_id=$1 FOR NO KEY UPDATE', [projectId]);
      const project = await this.project(projectId, db);
      // Titles vary between projects (e.g. "Done", "Archive"), so match case-insensitively.
      const status = (title: string) => project.issueStatuses.find(s => s.title.toLowerCase() === title);
      const done = status('done'), archived = status('archived') ?? status('archive');
      if (!done || !archived) throw new HttpError(400, 'The project needs "done" and "archived" (or "archive") statuses');
      const priority = await this.nextStatusPriority(db, projectId, archived.statusId);
      // Issues last changed before status changes were tracked fall back to updated_at.
      const { rows } = await db.query<{ issue_number: number }>(`
        WITH old AS (
          SELECT issue_id, row_number() OVER (ORDER BY priority, issue_number DESC) - 1 AS position FROM issues
          WHERE project_id=$1 AND status_id=$2 AND COALESCE(status_changed_at, updated_at) < now() - make_interval(weeks => $3))
        UPDATE issues i SET status_id=$4, priority=$5 + old.position, status_changed_at=now(), updated_at=now()
        FROM old WHERE i.issue_id=old.issue_id RETURNING i.issue_number`,
      [projectId, done.statusId, weeks, archived.statusId, priority]);
      if (rows.length) await this.recordProjectChange(db, username, projectId);
      return { issueKeys: rows.map(r => r.issue_number).sort((a, b) => a - b).map(n => project.key + '-' + n) };
    });
  }
  async deleteIssue(ref: string | number, username: string) {
    await transaction(this.pool, async db => {
      const issue = await this.lockIssueProjects(db, ref);
      const result = await db.query('DELETE FROM issues WHERE issue_id=$1', [issue.issueId]);
      if (result.rowCount) await this.recordProjectChange(db, username, issue.projectId);
    });
  }
  async changeLink(ref: string | number, other: string | number, username: string, link: boolean) {
    await transaction(this.pool, async db => {
      const a = await this.issue(ref, db);
      const b = await this.issue(other, db);
      if (a.issueId === b.issueId) throw new HttpError(400, 'An issue cannot link to itself');
      const result = await db.query(link
        ? 'INSERT INTO issue_links(issue_id_a, issue_id_b) VALUES ($1,$2) ON CONFLICT DO NOTHING'
        : 'DELETE FROM issue_links WHERE issue_id_a=$1 AND issue_id_b=$2',
      [Math.min(a.issueId, b.issueId), Math.max(a.issueId, b.issueId)]);
      if (result.rowCount) await this.recordProjectChange(db, username, a.projectId, b.projectId);
    });
  }
  async upload(ref: string | number, file: { originalname: string; mimetype: string; buffer: Buffer }, username: string, uploadKey?: string) {
    return transaction(this.pool, async db => {
      const issue = await this.issue(ref, db);
      if (uploadKey) {
        await db.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [issue.issueId, uploadKey]);
        const previous = (await db.query<Attachment & { data: Buffer }>('SELECT ' + attachmentColumns + ', data FROM attachments WHERE issue_id=$1 AND upload_key=$2', [issue.issueId, uploadKey])).rows[0];
        if (previous) {
          if (previous.filename !== file.originalname || previous.contentType !== file.mimetype || !previous.data.equals(file.buffer)) throw new HttpError(409, 'Upload key already used for different content');
          const { data: _data, ...attachment } = previous;
          return attachment;
        }
      }
      const result = await db.query<Attachment>('INSERT INTO attachments(issue_id,filename,content_type,data,upload_key) VALUES ($1,$2,$3,$4,$5) RETURNING ' + attachmentColumns, [issue.issueId, file.originalname, file.mimetype, file.buffer, uploadKey ?? null]);
      await this.recordProjectChange(db, username, issue.projectId);
      return result.rows[0]!;
    });
  }
  async attachment(id: number) {
    const row = (await this.pool.query<Attachment & { data: Buffer }>('SELECT ' + attachmentColumns + ', data FROM attachments WHERE attachment_id=$1', [id])).rows[0];
    if (!row) throw new HttpError(404, 'Attachment not found'); return row;
  }
  async comments(ref: string | number) {
    const issue = await this.issue(ref);
    return (await this.pool.query<IssueComment>('SELECT ' + commentColumns + ' FROM issue_comments WHERE issue_id=$1 ORDER BY created_at, comment_id', [issue.issueId])).rows;
  }
  async addComment(ref: string | number, author: string, body: string) {
    return transaction(this.pool, async db => {
      const issue = await this.issue(ref, db);
      const result = await db.query<IssueComment>('INSERT INTO issue_comments(issue_id,author,body) VALUES ($1,$2,$3) RETURNING ' + commentColumns, [issue.issueId, author, body]);
      await this.recordProjectChange(db, author, issue.projectId);
      return result.rows[0]!;
    });
  }
  async updateComment(id: number, author: string, body: string) {
    return transaction(this.pool, async db => {
      // Only the original author may edit; anyone may delete.
      const row = (await db.query<IssueComment>('UPDATE issue_comments SET body=$3, updated_at=now() WHERE comment_id=$1 AND author=$2 RETURNING ' + commentColumns, [id, author, body])).rows[0];
      if (!row) {
        if ((await db.query('SELECT 1 FROM issue_comments WHERE comment_id=$1', [id])).rowCount) throw new HttpError(403, 'Only the comment author can edit this comment');
        throw new HttpError(404, 'Comment not found');
      }
      await this.recordProjectChange(db, author, (await this.issue(row.issueId, db)).projectId);
      return row;
    });
  }
  async deleteComment(id: number, username: string) {
    await transaction(this.pool, async db => {
      const { rows: [row] } = await db.query<{ project_id: number }>('DELETE FROM issue_comments c USING issues i WHERE c.comment_id=$1 AND c.issue_id=i.issue_id RETURNING i.project_id', [id]);
      if (!row) throw new HttpError(404, 'Comment not found');
      await this.recordProjectChange(db, username, row.project_id);
    });
  }
  async deleteAttachment(id: number, username: string) {
    await transaction(this.pool, async db => {
      const { rows: [row] } = await db.query<{ project_id: number }>('DELETE FROM attachments a USING issues i WHERE a.attachment_id=$1 AND a.issue_id=i.issue_id RETURNING i.project_id', [id]);
      if (!row) throw new HttpError(404, 'Attachment not found');
      await this.recordProjectChange(db, username, row.project_id);
    });
  }
}
