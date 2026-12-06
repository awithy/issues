#!/usr/bin/env node
import 'dotenv/config';
import { Command } from 'commander';
import { readFile, writeFile, mkdir, chmod, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, basename, resolve } from 'node:path';
import { ApiClient } from '../shared/client.js';
import { ARCHIVE_WEEKS, ISSUE_TYPES } from '../shared/types.js';
import type { ArchiveWeeks, Issue, UpdateIssueInput, Project, StatusInput, ViewInput } from '../shared/types.js';
import { readPassword } from './password.js';
import { createTransport } from './transport.js';

const sessionFile = process.env.ISSUES_CONFIG || resolve(homedir(), '.config/minimal-issues/session.json');
type Session = { apiUrl: string; token: string; username: string };
type ConnectionDefaults = { apiUrl?: string; clientCert?: string; clientKey?: string };
let defaults: ConnectionDefaults = {};
const program = new Command().name('issctl').description('A small issue tracker. All operations use the API.')
  .option('--api <url>', 'API base URL, including /api', process.env.ISSUES_API_URL)
  .option('--client-cert <path>', 'PEM client certificate, including intermediate certificates (ISSUES_CLIENT_CERT)', process.env.ISSUES_CLIENT_CERT)
  .option('--client-key <path>', 'PEM client private key (ISSUES_CLIENT_KEY)', process.env.ISSUES_CLIENT_KEY)
  .option('--json', 'Print machine-readable JSON');
let transport: Awaited<ReturnType<typeof createTransport>> | undefined;
program.hook('preAction', async () => {
  const connectionFile = resolve(dirname(sessionFile), 'connection.json');
  try { defaults = JSON.parse(await readFile(connectionFile, 'utf8')) as ConnectionDefaults; }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const options = program.opts();
  transport = await createTransport(options.clientCert ?? defaults.clientCert, options.clientKey ?? defaults.clientKey);
});
async function session(): Promise<Session | undefined> {
  try { return JSON.parse(await readFile(sessionFile, 'utf8')) as Session; }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
}
async function api() {
  const saved = await session();
  const url = String(program.opts().api || defaults.apiUrl || saved?.apiUrl || 'http://localhost:3031/api').replace(/\/$/, '');
  return new ApiClient(url, saved?.apiUrl === url ? saved.token : undefined, transport?.fetch);
}
function print(value: unknown, rows?: Record<string, unknown>[]) {
  if (program.opts().json || !rows) console.log(JSON.stringify(value, null, 2));
  else console.table(rows);
}
async function project(ref: string): Promise<Project> {
  const client = await api();
  if (/^\d+$/.test(ref)) return client.project(Number(ref));
  const found = (await client.projects()).find(p => p.key === ref.toUpperCase());
  if (!found) throw new Error('Project not found: ' + ref); return found;
}
function statusId(p: Project, ref: string): number {
  const status = p.issueStatuses.find(s => String(s.statusId) === ref || s.title.toLowerCase() === ref.toLowerCase());
  if (!status) throw new Error('Unknown status: ' + ref); return status.statusId;
}
function confirm(options: { yes?: boolean }) {
  if (!options.yes) throw new Error('This permanently deletes data. Pass --yes to confirm.');
}
function issueOptions(command: Command) {
  return command.option('--description <markdown>', 'Description Markdown')
    .option('--description-file <path>', 'Read description Markdown from a file')
    .option('--updated-at <timestamp>', 'Override update timestamp (ISO 8601 with timezone; for imports)')
    .option('--notes <markdown>', 'Notes Markdown')
    .option('--notes-file <path>', 'Read notes Markdown from a file')
    .option('--issue-type <type>', 'Global issue type: ' + ISSUE_TYPES.join(', '))
    .option('--parent <issue-key-or-id>', 'Parent for a Sub-Task; use an empty string to clear when changing type')
    .option('--status <name-or-id>', 'Any project status (quote names containing spaces)')
    .option('--priority <number>', 'Integer priority within a status; lower comes first (default: 0)')
    .option('--labels <comma-separated>', 'Replace labels; use an empty string to clear')
    .option('--assignee <text>', 'Free-text assignee; use an empty string to clear')
    .option('--resolution-date <timestamp>', 'Resolution timestamp (ISO 8601 with timezone); use an empty string to clear');
}
type Options = { issueType?: string; parent?: string; title?: string; description?: string; descriptionFile?: string; notes?: string; notesFile?: string; status?: string; priority?: string; labels?: string; assignee?: string; resolutionDate?: string; updatedAt?: string };
async function input(options: Options, p: Project): Promise<UpdateIssueInput> {
  const data: UpdateIssueInput = {};
  for (const field of ['title', 'description', 'notes', 'assignee', 'updatedAt'] as const) if (options[field] !== undefined) data[field] = options[field];
  if (options.descriptionFile) data.description = await readFile(options.descriptionFile, 'utf8');
  if (options.notesFile) data.notes = await readFile(options.notesFile, 'utf8');
  if (options.status) data.statusId = statusId(p, options.status);
  if (options.priority !== undefined) {
    if (!/^-?\d+$/.test(options.priority)) throw new Error('Priority must be an integer');
    data.priority = Number(options.priority);
  }
  if (options.issueType !== undefined) data.issueType = options.issueType;
  if (options.parent !== undefined) data.parentIssueId = options.parent === '' ? null : (await (await api()).issue(options.parent)).issueId;
  if (options.resolutionDate !== undefined) data.resolutionDate = options.resolutionDate === '' ? null : options.resolutionDate;
  if (options.labels !== undefined) data.labels = options.labels.split(',').map(s => s.trim()).filter(Boolean);
  return data;
}
function showIssue(issue: Issue) {
  if (program.opts().json) { print(issue); return; }
  console.log(issue.issueKey + '  ' + issue.title);
  console.log('Type: ' + issue.issueType + ' | Parent issue ID: ' + (issue.parentIssueId ?? 'None'));
  console.log('Status: ' + issue.status.title + ' | Priority: ' + issue.priority + ' | Assignee: ' + (issue.assignee || 'Unassigned') + ' | Labels: ' + (issue.labels.join(', ') || 'None'));
  console.log('Created: ' + issue.createdAt + ' | Updated: ' + issue.updatedAt + ' | Resolution date: ' + (issue.resolutionDate || 'None'));
  console.log('\nDescription\n' + (issue.description || '—') + '\n\nNotes\n' + (issue.notes || '—'));
  if (issue.linkedIssues.length) { console.log('\nLinked issues'); console.table(issue.linkedIssues.map(i => ({ key: i.issueKey, title: i.title }))); }
  if (issue.attachments.length) console.table(issue.attachments.map(a => ({ id: a.attachmentId, filename: a.filename, bytes: a.size })));
}
program.command('login <username>').description('Log in (password prompt or ISSUES_PASSWORD environment variable)')
  .action(async username => {
    const client = await api();
    const password = process.env.ISSUES_PASSWORD ?? await readPassword();
    const result = await client.login(username, password);
    await mkdir(dirname(sessionFile), { recursive: true });
    await writeFile(sessionFile, JSON.stringify({ apiUrl: client.baseUrl, ...result }) + '\n', { mode: 0o600 });
    await chmod(sessionFile, 0o600);
    console.log('Logged in as ' + result.username);
  });
program.command('logout').action(async () => { await (await api()).logout(); await rm(sessionFile, { force: true }); console.log('Logged out'); });
program.command('whoami').action(async () => print(await (await api()).me()));
const projects = program.command('project').description('Manage projects');
projects.command('list').action(async () => { const list = await (await api()).projects(); print(list, list.map(p => ({ id: p.projectId, key: p.key, title: p.title }))); });
projects.command('create <key> <title>').action(async (key, title) => print(await (await api()).createProject(title, key)));
projects.command('show <project>').action(async ref => print(await project(ref)));
projects.command('update <project>').requiredOption('--title <title>').action(async (ref, options) => print(await (await api()).updateProject((await project(ref)).projectId, { title: options.title })));
projects.command('statuses <project>').description('Show statuses, or replace them with a JSON array (preserve existing statusId values)')
  .option('--file <path>', 'JSON array of {statusId?, title, isComplete}')
  .action(async (ref, options) => {
    const p = await project(ref);
    if (!options.file) { print(p.issueStatuses); return; }
    const statuses = JSON.parse(await readFile(options.file, 'utf8')) as StatusInput[];
    print(await (await api()).updateProject(p.projectId, { issueStatuses: statuses }));
  });
projects.command('delete <project>').option('--yes', 'Confirm permanent project, issue, and attachment deletion').action(async (ref, options) => { confirm(options); await (await api()).deleteProject((await project(ref)).projectId); console.log('Project permanently deleted'); });
const views = program.command('view').description('Manage shared saved project views');
const commaList = (value: string) => value.split(',').map(s => s.trim()).filter(Boolean);
function viewOptions(command: Command) {
  return command.option('--labels <comma-separated>', 'Require all labels; empty string clears')
    .option('--statuses <comma-separated>', 'Match any status name or ID; empty string clears')
    .option('--issue-types <comma-separated>', 'Match any global issue type; empty string clears');
}
views.command('list <project>').action(async ref => print((await project(ref)).views));
views.command('show <project> <view-id>').action(async (ref, id) => print(await (await api()).view((await project(ref)).projectId, Number(id))));
viewOptions(views.command('create <project> <title>')).action(async (ref, title, options) => {
  const p = await project(ref);
  print(await (await api()).createView(p.projectId, { title, filters: {
    labels: commaList(options.labels ?? ''), statusIds: commaList(options.statuses ?? '').map(s => statusId(p, s)), issueTypes: commaList(options.issueTypes ?? ''),
  } }));
});
viewOptions(views.command('update <project> <view-id>').option('--title <title>')).action(async (ref, id, options) => {
  const p = await project(ref); const client = await api();
  const data: Partial<ViewInput> = {};
  if (options.title !== undefined) data.title = options.title;
  if (options.labels !== undefined || options.statuses !== undefined || options.issueTypes !== undefined) {
    const current = await client.view(p.projectId, Number(id));
    data.filters = {
      labels: options.labels === undefined ? current.filters.labels : commaList(options.labels),
      statusIds: options.statuses === undefined ? current.filters.statusIds : commaList(options.statuses).map(s => statusId(p, s)),
      issueTypes: options.issueTypes === undefined ? current.filters.issueTypes : commaList(options.issueTypes),
    };
  }
  print(await client.updateView(p.projectId, Number(id), data));
});
views.command('duplicate <project> <view-id>').description('Copy a saved view within its project')
  .option('--title <title>', 'Title for the copy (defaults to Copy of <original title>)')
  .action(async (ref, id, options) => {
    const p = await project(ref); const client = await api();
    const source = await client.view(p.projectId, Number(id));
    print(await client.createView(p.projectId, { title: options.title ?? ('Copy of ' + source.title).slice(0, 300), filters: source.filters }));
  });
views.command('delete <project> <view-id>').option('--yes', 'Confirm permanent view deletion (issues are unchanged)').action(async (ref, id, options) => {
  confirm(options); await (await api()).deleteView((await project(ref)).projectId, Number(id)); console.log('View permanently deleted');
});
const issues = program.command('issue').description('Manage issues');
issues.command('types').description('List global issue types').action(async () => print(await (await api()).issueTypes()));
issues.command('list <project>').option('--status <name-or-id>').option('--search <text>').option('--view <view-id>', 'Apply a saved project view')
  .action(async (ref, options) => {
    const p = await project(ref);
    const list = await (await api()).issues(p.projectId, { statusId: options.status ? statusId(p, options.status) : undefined, search: options.search, viewId: options.view === undefined ? undefined : Number(options.view) });
    print(list, list.map(i => ({ key: i.issueKey, title: i.title, type: i.issueType, parent: i.parentIssueId, status: i.status.title, priority: i.priority, assignee: i.assignee, labels: i.labels.join(', ') })));
  });
issueOptions(issues.command('create <project> <title>')
  .option('--issue-number <number>', 'Set a per-project issue number on creation (for imports)')
  .option('--created-at <timestamp>', 'Original creation timestamp (ISO 8601 with timezone; create-only)')).action(async (ref, title, options) => {
  const p = await project(ref); const data = await input(options, p);
  showIssue(await (await api()).createIssue(p.projectId, { ...data, title, issueNumber: options.issueNumber === undefined ? undefined : Number(options.issueNumber), createdAt: options.createdAt }));
});
issues.command('show <issue>').action(async ref => showIssue(await (await api()).issue(ref)));
issueOptions(issues.command('update <issue>').option('--title <title>')).action(async (ref, options) => {
  const client = await api(); const current = await client.issue(ref); const p = await client.project(current.projectId);
  showIssue(await client.updateIssue(ref, await input(options, p)));
});
issues.command('move <issue>').description('Move an issue within its project or to another project')
  .option('--project <key-or-id>', 'Move to this project and assign a new issue key')
  .option('--status <name-or-id>', 'Destination status (required with --project; otherwise defaults to the current status)')
  .option('--before <issue-key-or-id>', 'Place before this issue within the same project (default: end of the status)')
  .action(async (ref, options) => {
    const client = await api();
    if (options.project !== undefined) {
      if (!options.status) throw new Error('Provide --status when moving to another project');
      if (options.before !== undefined) throw new Error('--before cannot be used with --project');
      const destination = await project(options.project);
      showIssue(await client.transferIssue(ref, destination.projectId, statusId(destination, options.status)));
      return;
    }
    const current = await client.issue(ref); const p = await client.project(current.projectId);
    const before = options.before === undefined ? undefined : (await client.issue(options.before)).issueId;
    showIssue(await client.moveIssue(current.issueId, options.status ? statusId(p, options.status) : current.status.statusId, before));
  });
issues.command('archive-done <project>').description('Move issues that have been in "done" longer than --weeks to "archived"')
  .option('--weeks <weeks>', 'Minimum weeks in done: ' + ARCHIVE_WEEKS.join(', '), '2')
  .action(async (ref, options) => {
    const weeks = Number(options.weeks) as ArchiveWeeks;
    if (!ARCHIVE_WEEKS.includes(weeks)) throw new Error('--weeks must be one of ' + ARCHIVE_WEEKS.join(', '));
    const result = await (await api()).archiveDoneIssues((await project(ref)).projectId, weeks);
    if (program.opts().json) print(result);
    else console.log('Archived ' + result.issueKeys.length + ' issue(s)' + (result.issueKeys.length ? ': ' + result.issueKeys.join(', ') : ''));
  });
issues.command('links <issue>').description('List undirected links to other issues').action(async ref => print((await (await api()).issue(ref)).linkedIssues));
issues.command('link <issue> <other-issue>').description('Link two issues (visible from either issue)').action(async (ref, other) => {
  const client = await api(); await client.linkIssue(ref, other); showIssue(await client.issue(ref));
});
issues.command('unlink <issue> <other-issue>').description('Remove a link without deleting either issue').action(async (ref, other) => {
  const client = await api(); await client.unlinkIssue(ref, other); showIssue(await client.issue(ref));
});
issues.command('delete <issue>').option('--yes', 'Confirm permanent issue and attachment deletion').action(async (ref, options) => { confirm(options); await (await api()).deleteIssue(ref); console.log('Issue permanently deleted'); });
const comments = program.command('comment').description('Manage issue comments (only the author can edit; anyone can delete)');
async function commentBody(body: string | undefined, options: { file?: string }) {
  if (options.file) return readFile(options.file, 'utf8');
  if (body === undefined) throw new Error('Provide comment Markdown or --file <path>');
  return body;
}
comments.command('list <issue>').action(async ref => {
  const list = await (await api()).comments(ref);
  print(list, list.map(c => ({ id: c.commentId, author: c.author, created: c.createdAt, edited: c.updatedAt === c.createdAt ? '' : c.updatedAt, body: c.body })));
});
comments.command('add <issue> [markdown]').option('--file <path>', 'Read comment Markdown from a file')
  .action(async (ref, body, options) => print(await (await api()).addComment(ref, await commentBody(body, options))));
comments.command('update <comment-id> [markdown]').option('--file <path>', 'Read comment Markdown from a file')
  .action(async (id, body, options) => print(await (await api()).updateComment(Number(id), await commentBody(body, options))));
comments.command('delete <comment-id>').option('--yes', 'Confirm permanent comment deletion').action(async (id, options) => { confirm(options); await (await api()).deleteComment(Number(id)); console.log('Comment permanently deleted'); });
const attachments = program.command('attachment').description('Manage DB-stored files');
attachments.command('list <issue>').action(async ref => print((await (await api()).issue(ref)).attachments));
attachments.command('upload <issue> <file>').action(async (ref, path) => {
  const data = await readFile(path); print(await (await api()).upload(ref, new Blob([new Uint8Array(data)]), basename(path)));
});
attachments.command('download <attachment-id> <output>').action(async (id, path) => {
  const blob = await (await api()).download(Number(id)); await writeFile(path, Buffer.from(await blob.arrayBuffer())); console.log('Saved ' + path);
});
attachments.command('delete <attachment-id>').option('--yes', 'Confirm permanent attachment deletion').action(async (id, options) => { confirm(options); await (await api()).deleteAttachment(Number(id)); console.log('Attachment permanently deleted'); });
try { await program.parseAsync(); }
catch (error) { console.error('Error: ' + (error instanceof Error ? error.message : String(error))); process.exitCode = 1; }
finally { await transport?.close(); }
