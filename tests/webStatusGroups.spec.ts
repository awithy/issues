import { test, expect, issueRows } from './webTest.js';
import type { Issue, Project } from '../src/shared/types.js';

let url: string;
test.beforeAll(({ webServer }) => { ({ url } = webServer); });

test('status sections group root issues in workflow order and can be turned off', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Grouped work', key: 'GRP' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  const status = (title: string) => project.issueStatuses.find(s => s.title === title)!.statusId;
  async function create(title: string, statusTitle: string, parent?: Issue) {
    const response = await page.request.post(endpoint, { data: {
      title, statusId: status(statusTitle), issueType: parent ? 'Sub-Task' : 'Task', parentIssueId: parent?.issueId,
    } });
    return await response.json() as Issue;
  }
  const done = await create('Shipped task', 'done');
  const backlog = await create('Queued task', 'backlog');
  const parent = await create('Rough idea', 'idea');
  const child = await create('Finished child', 'done', parent);
  await page.goto(url + '/#/projects/' + project.projectId);

  const headers = page.locator('.issues-table .status-group th');
  await expect(headers).toHaveText([/^idea\s*1$/, /^backlog\s*1$/, /^done\s*1$/]);
  const ideaSection = page.locator('.issues-table tbody').filter({ has: page.locator('.status-group', { hasText: 'idea' }) });
  await expect(ideaSection.locator('.issue-key')).toHaveText([parent.issueKey, child.issueKey]);
  const doneSection = page.locator('.issues-table tbody').filter({ has: page.locator('.status-group', { hasText: 'done' }) });
  await expect(doneSection.locator('.issue-key')).toHaveText([done.issueKey]);
  await expect(issueRows(page).locator('.issue-key')).toHaveText([parent, child, backlog, done].map(issue => issue.issueKey));

  const toggle = page.getByRole('button', { name: 'Group by status', exact: true });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(headers).toHaveCount(0);
  await expect(issueRows(page)).toHaveCount(4);
  await page.reload();
  await expect(issueRows(page)).toHaveCount(4);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(headers).toHaveCount(0);

  // Grouping needs status order; sorting by Key disables the toggle without changing the preference.
  await toggle.click();
  await expect(headers).toHaveCount(3);
  await page.getByRole('button', { name: 'Sort by Key', exact: true }).click();
  await expect(toggle).toBeDisabled();
  await expect(toggle).toHaveAttribute('title', 'Grouping requires sorting by Status');
  await expect(headers).toHaveCount(0);
  await page.getByRole('button', { name: 'Sort by Status', exact: true }).click();
  await expect(toggle).toBeEnabled();
  await expect(headers).toHaveCount(3);
  await page.request.delete(url + '/api/projects/' + project.projectId);
});
