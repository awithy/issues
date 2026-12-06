import { test, expect } from './webTest.js';
import type { Issue, Project } from '../src/shared/types.js';

let url: string;
test.beforeAll(({ webServer }) => { ({ url } = webServer); });

// ISS-26: cells stretch to the lane's tallest column, which must not divert drops on empty cells.
test('board: cards drop into empty cells forwards and backwards beside a tall column', async ({ page }) => {
  test.skip(test.info().project.name === 'mobile', 'Target columns are scrolled off-screen on mobile.');
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Tall board', key: 'TALL' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  const status = (title: string) => project.issueStatuses.find(s => s.title === title)!.statusId;
  const create = async (title: string, statusTitle: string) =>
    await (await page.request.post(endpoint, { data: { title, statusId: status(statusTitle), issueType: 'Task' } })).json() as Issue;
  const card = await create('Drag me', 'backlog');
  await create('Working', 'in progress');
  for (let i = 0; i < 15; i++) await create('Finished ' + i, 'done');

  const cell = (title: string) => page.getByRole('list', { name: title + ' in Other issues', exact: true });
  const handle = page.getByRole('button', { name: card.issueKey + ' Drag me' });
  async function drag(target: string) {
    const from = (await handle.boundingBox())!;
    const to = (await cell(target).boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2, { steps: 3 });
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 20 });
    await page.mouse.up();
    await expect(cell(target).locator('.board-card .issue-key')).toHaveText([card.issueKey]);
    // Wait for the card to settle into its new cell before the next drag.
    await expect.poll(async () => { const box = await handle.boundingBox(); return !!box && box.x >= to.x && box.x + box.width <= to.x + to.width; }).toBe(true);
    await expect.poll(async () => (await (await page.request.get(url + '/api/issues/' + card.issueKey)).json() as Issue).status.title).toBe(target);
  }

  await page.goto(url + '/#/projects/' + project.projectId + '/board');
  await expect(cell('done').locator('.board-card')).toHaveCount(15);
  await drag('ready');
  await drag('backlog');
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

// ISS-28: navigation without an explicit layout keeps the last-used table or board layout.
test('board: the chosen layout is remembered when navigating between projects and views', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const create = async (title: string, key: string) => await (await page.request.post(url + '/api/projects', { data: { title, key } })).json() as Project;
  const first = await create('Layout first', 'LAY1');
  const second = await create('Layout second', 'LAY2');
  const view = await (await page.request.post(url + '/api/projects/' + second.projectId + '/views', { data: { title: 'Layout view' } })).json();
  const sidebar = page.getByRole('navigation', { name: 'Projects' });
  const layout = page.getByRole('navigation', { name: 'Layout' });

  await page.goto(url + '/#/projects/' + first.projectId);
  await layout.getByRole('link', { name: 'Board' }).click();
  await sidebar.getByRole('link', { name: 'Layout second LAY2', exact: true }).click();
  await expect(page).toHaveURL(url + '/#/projects/' + second.projectId + '/board');
  await sidebar.getByRole('link', { name: 'Layout view', exact: true }).click();
  await expect(page).toHaveURL(url + '/#/projects/' + second.projectId + '/views/' + view.viewId + '/board');
  await page.reload();
  await sidebar.getByRole('link', { name: 'Layout first LAY1', exact: true }).click();
  await expect(page).toHaveURL(url + '/#/projects/' + first.projectId + '/board');

  await layout.getByRole('link', { name: 'Table' }).click();
  await sidebar.getByRole('link', { name: 'Layout second LAY2', exact: true }).click();
  await expect(page).toHaveURL(url + '/#/projects/' + second.projectId);
  for (const project of [first, second]) await page.request.delete(url + '/api/projects/' + project.projectId);
});
