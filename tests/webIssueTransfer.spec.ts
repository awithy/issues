import { test, expect } from './webTest.js';
import type { Project } from '../src/shared/types.js';

test('move an issue to another project from its detail page', async ({ page, webServer }) => {
  const { url } = webServer;
  const projects = url + '/api/projects';
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const source: Project = await (await page.request.post(projects, { data: { title: 'Source project', key: 'ORIGIN' } })).json();
  const destination: Project = await (await page.request.post(projects, { data: { title: 'Destination project', key: 'TARGET' } })).json();
  const sourcePath = '/#/projects/' + source.projectId;
  const destinationPath = '/#/projects/' + destination.projectId;
  const created = await page.request.post(projects + '/' + source.projectId + '/issues', { data: { title: 'Move me' } });
  expect(created.ok()).toBe(true);

  await page.goto(url + sourcePath + '/issues/ORIGIN-1');
  const open = page.getByRole('button', { name: 'Move issue' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Move ORIGIN-1' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'ORIGIN-1' })).toBeVisible();

  await open.click();
  await dialog.getByLabel('Destination project').selectOption({ label: 'Destination project (TARGET)' });
  await dialog.getByLabel('Destination status').selectOption({ label: 'in progress' });
  await dialog.getByRole('button', { name: 'Move issue' }).click();
  await expect(page).toHaveURL(url + destinationPath + '/issues/TARGET-1');
  await expect(page.getByText('Moved ORIGIN-1 to TARGET-1')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Move me');
  await page.getByRole('button', { name: 'Back to issues' }).click();
  await expect(page.getByRole('link', { name: 'TARGET-1', exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Status of TARGET-1' }).locator('option:checked')).toHaveText('in progress');
  await page.getByRole('link', { name: 'Source project ORIGIN', exact: true }).click();
  await expect(page.locator('.breadcrumb').getByRole('link', { name: 'Source project', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'A fresh start' })).toBeVisible();
});
