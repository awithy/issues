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
  const charlie = await createProject('Charlie', 'CHARLIE');

  await page.goto(url + '/#/projects/' + charlie.projectId);
  const titles = page.getByRole('navigation', { name: 'Projects' }).locator('.project-link strong')
    .filter({ hasText: /^(Alpha|Bravo|Charlie)$/ });
  await expect(titles).toHaveText(['Charlie', 'Bravo', 'Alpha']);
  await page.getByRole('link', { name: 'Alpha ALPHA', exact: true }).click();
  const status = page.getByRole('combobox', { name: 'Status of ALPHA-1' });
  await expect(status).toBeVisible();
  await expect(titles).toHaveText(['Charlie', 'Bravo', 'Alpha']);

  await status.selectOption({ label: 'backlog' });
  await expect(titles).toHaveText(['Alpha', 'Charlie', 'Bravo']);
  await expect(page.getByRole('heading', { name: 'Alpha', exact: true })).toBeVisible();
  await page.reload();
  await expect(titles).toHaveText(['Alpha', 'Charlie', 'Bravo']);
  for (const project of [alpha, bravo, charlie]) await page.request.delete(endpoint + '/' + project.projectId);
});
