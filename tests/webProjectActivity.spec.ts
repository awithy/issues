import { test, expect } from './webTest.js';
import type { Project } from '../src/shared/types.js';

test('the full sidebar reorders after a change, not after navigation', async ({ page, webServer }) => {
  const { url } = webServer;
  const endpoint = url + '/api/projects';
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  async function createProject(title: string, key: string) {
    const response = await page.request.post(endpoint, { data: { title, key } });
    expect(response.ok()).toBe(true);
    return await response.json() as Project;
  }
  const alpha = await createProject('Alpha', 'ALPHA');
  const issue = await page.request.post(endpoint + '/' + alpha.projectId + '/issues', { data: { title: 'Move to backlog' } });
  expect(issue.ok()).toBe(true);
  const bravo = await createProject('Bravo', 'BRAVO');
  const alpine = await createProject('Alpine', 'ALPINE');

  await page.goto(url + '/#/projects/' + alpine.projectId);
  const sidebar = page.getByRole('navigation', { name: 'Projects' });
  const titles = sidebar.locator('.project-link strong').filter({ hasText: /^(Alpha|Bravo|Alpine)$/ });
  await expect(titles).toHaveText(['Alpine', 'Bravo', 'Alpha']);
  const alphaLink = sidebar.getByRole('link', { name: 'Alpha ALPHA', exact: true });
  const alphaIcon = alphaLink.locator('.project-icon');
  const alpineIcon = sidebar.getByRole('link', { name: 'Alpine ALPINE', exact: true }).locator('.project-icon');
  await expect(alphaIcon).toHaveText('AL');
  await expect(alpineIcon).toHaveText('AL');
  await expect(sidebar.getByRole('link', { name: 'Bravo BRAVO', exact: true }).locator('.project-icon')).toHaveText('B');
  const alphaColor = await alphaIcon.evaluate(icon => getComputedStyle(icon).backgroundColor);
  await expect(alpineIcon).not.toHaveCSS('background-color', alphaColor);
  await alphaLink.click();
  const status = page.getByRole('combobox', { name: 'Status of ALPHA-1' });
  await expect(status).toBeVisible();
  await expect(titles).toHaveText(['Alpine', 'Bravo', 'Alpha']);

  await status.selectOption({ label: 'backlog' });
  await expect(titles).toHaveText(['Alpha', 'Alpine', 'Bravo']);
  await expect(page.locator('.breadcrumb').getByRole('link', { name: 'Alpha', exact: true })).toBeVisible();
  await page.reload();
  await expect(titles).toHaveText(['Alpha', 'Alpine', 'Bravo']);
  await expect(alphaIcon).toHaveCSS('background-color', alphaColor);
  for (const project of [alpha, bravo, alpine]) await page.request.delete(endpoint + '/' + project.projectId);
});
