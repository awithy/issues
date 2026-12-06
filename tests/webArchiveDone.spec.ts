import { test, expect } from './webTest.js';
import type pg from 'pg';
import type { Issue, Project } from '../src/shared/types.js';

let url: string;
let pool: pg.Pool;
test.beforeAll(({ webServer }) => { ({ url, pool } = webServer); });

test('archive done issues older than the chosen number of weeks from the project list', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Archiving', key: 'ARC' } })).json() as Project;
  const done = project.issueStatuses.find(s => s.title === 'done')!.statusId;
  const create = async (title: string) => await (await page.request.post(url + '/api/projects/' + project.projectId + '/issues', { data: { title, statusId: done } })).json() as Issue;
  const old = await create('Finished long ago');
  const recent = await create('Finished recently');
  await pool.query("UPDATE issues SET status_changed_at=now() - interval '3 weeks' WHERE issue_id=$1", [old.issueId]);
  await page.goto(url + '/#/projects/' + project.projectId);

  await page.getByRole('button', { name: 'Archive done', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Archive done issues' });
  await expect(dialog.getByLabel('Done for more than')).toHaveValue('2');
  await dialog.getByRole('button', { name: 'Archive issues' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Archived 1 issue')).toBeVisible();
  const archived = project.issueStatuses.find(s => s.title === 'archived')!.statusId;
  await expect(page.getByLabel('Status of ' + old.issueKey)).toHaveValue(String(archived));
  await expect(page.getByLabel('Status of ' + recent.issueKey)).toHaveValue(String(done));
  await page.request.delete(url + '/api/projects/' + project.projectId);
});
