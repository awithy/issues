import type { Pool } from 'pg';
import type { Locator } from '@playwright/test';
import { test, expect } from './webTest.js';
import type { Issue, Project } from '../src/shared/types.js';

let url: string;
let pool: Pool;
test.beforeAll(({ webServer }) => { ({ url, pool } = webServer); });

test('dark theme is used regardless of system color preference', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.goto(url);
    await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(16, 20, 29)');
    await expect(page.locator('.login-card')).toHaveCSS('background-color', 'rgb(23, 28, 39)');
    await expect(page.getByRole('textbox', { name: 'Username', exact: true })).toHaveCSS('background-color', 'rgb(19, 24, 35)');
  }
});

test('web happy path: projects, Markdown fields, issue table, statuses, files, permanent deletes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  await page.goto(url);
  await page.getByRole('textbox', { name: 'Username', exact: true }).fill('alice');
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('alice-password');
  await page.getByRole('button', { name: 'Log in →' }).click();
  await page.getByRole('button', { name: '+ Create project', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCSS('background-color', 'rgb(23, 28, 39)');
  await page.getByRole('textbox', { name: 'Project title', exact: true }).fill('Website');
  await page.getByRole('textbox', { name: 'Project key' }).fill('WEB');
  await page.getByRole('dialog').getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Website', exact: true })).toBeVisible();
  const listUrl = page.url();
  await page.getByRole('button', { name: '+ Create issue' }).click();
  const quick = page.getByRole('dialog', { name: 'Create issue' });
  const description = '# Goal\nA **simple** landing page.';
  await quick.getByRole('textbox', { name: 'Title', exact: true }).fill('Build a landing page');
  await expect(quick.getByLabel('Issue type').locator('option')).toHaveText(['Bug', 'Issue', 'Task', 'Sub-Task', 'Story']);
  await expect(quick.getByLabel('Issue type')).toHaveValue('Issue');
  await quick.getByLabel('Issue type').selectOption('Story');
  await quick.getByLabel('Description (optional)', { exact: true }).fill(description);
  await page.keyboard.press('Tab');
  await expect(quick.getByRole('button', { name: 'More options' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Build a landing page');
  await expect(page.getByLabel('Issue type', { exact: true })).toHaveValue('Story');
  await expect(page.getByRole('combobox', { name: 'Status', exact: true }).locator('option:checked')).toHaveText('idea');
  await expect(page.getByRole('textbox', { name: 'Description', exact: true })).toHaveValue(description);
  await expect(page.getByLabel('Priority', { exact: true })).toHaveValue('0');
  await page.getByLabel('Priority', { exact: true }).fill('7');
  await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('## Design notes\n- Make it accessible');
  await page.getByRole('textbox', { name: 'Assignee', exact: true }).fill('Design team');
  await page.getByRole('combobox', { name: 'Labels', exact: true }).fill('frontend, design');
  await page.getByLabel('Resolution date', { exact: true }).fill('2025-06-01T12:30:45.123');
  await page.keyboard.press('Control+s');
  await expect(page).toHaveURL(listUrl);
  await expect(page.getByRole('status').getByText('Created WEB-1')).toBeVisible();
  await page.getByRole('link', { name: 'WEB-1', exact: true }).click();
  await expect(page.getByLabel('Issue type', { exact: true })).toHaveValue('Story');
  await expect(page.getByRole('combobox', { name: 'Status', exact: true }).locator('option:checked')).toHaveText('idea');
  await page.getByRole('button', { name: 'Preview Description', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Goal', exact: true })).toBeVisible();
  await expect(page.locator('.markdown')).toHaveCSS('background-color', 'rgb(23, 28, 39)');
  await page.getByRole('button', { name: 'Preview Notes', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Design notes', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Write Notes', exact: true }).click();
  await expect(page.getByLabel('Priority', { exact: true })).toHaveValue('7');
  await page.getByLabel('Priority', { exact: true }).fill('-2');
  await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('Updated **notes**');
  await page.locator('.heading-actions').getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page).toHaveURL(listUrl);
  await expect(page.getByRole('status').getByText('Changes saved')).toBeVisible();
  await page.getByRole('link', { name: 'WEB-1', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Notes', exact: true })).toHaveValue('Updated **notes**');
  await expect(page.getByLabel('Priority', { exact: true })).toHaveValue('-2');
  await expect(page.getByLabel('Resolution date', { exact: true })).toHaveValue('2025-06-01T12:30:45.123');
  await page.getByLabel('Resolution date', { exact: true }).fill('');
  await page.locator('.save-bar').getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page).toHaveURL(listUrl);
  await page.getByRole('link', { name: 'WEB-1', exact: true }).click();
  await expect(page.getByLabel('Resolution date', { exact: true })).toHaveValue('');
  const data = Buffer.from('A file attached through the browser.');
  await page.getByLabel('Attach files', { exact: true }).setInputFiles({ name: 'hello.txt', mimeType: 'text/plain', buffer: data });
  await expect(page.getByRole('link', { name: 'hello.txt', exact: true })).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('link', { name: 'hello.txt', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('hello.txt');
  const stream = await download.createReadStream();
  const chunks: Buffer[] = []; for await (const chunk of stream!) chunks.push(chunk);
  expect(Buffer.concat(chunks)).toEqual(data);
  await page.getByRole('button', { name: 'Delete attachment hello.txt' }).click();
  await expect(page.getByRole('link', { name: 'hello.txt', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to issues' }).click();
  await expect(page.getByRole('link', { name: 'Build a landing page', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'WEB-1', exact: true })).toHaveCSS('font-size', '13px');
  await expect(page.locator('.table-wrap')).toHaveCSS('background-color', 'rgb(23, 28, 39)');
  await page.getByLabel('Status of WEB-1').selectOption({ label: 'in progress' });
  await expect(page.getByLabel('Status of WEB-1')).toBeEnabled();
  await expect(page.getByLabel('Status of WEB-1')).toHaveCSS('background-color', 'rgb(145, 184, 155)');
  await expect(page.getByLabel('Status of WEB-1')).toHaveCSS('color', 'rgb(32, 61, 41)');
  await page.getByLabel('Status of WEB-1').selectOption({ label: 'archived' });
  await expect(page.getByLabel('Status of WEB-1')).toBeEnabled();
  await expect(page.getByLabel('Status of WEB-1').locator('option:checked')).toHaveText('archived');
  await page.getByLabel('Status of WEB-1').selectOption({ label: 'in design' });
  await expect(page.getByLabel('Status of WEB-1').locator('option:checked')).toHaveText('in design');
  await expect(page.getByLabel('Status of WEB-1')).toHaveCSS('background-color', 'rgb(36, 50, 82)');
  await page.getByRole('textbox', { name: 'Search issues' }).fill('does not exist');
  await expect(page.getByRole('heading', { name: 'No matching issues' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Search issues' }).fill('');
  await page.getByRole('button', { name: '+ Create issue' }).click();
  await quick.getByRole('textbox', { name: 'Title', exact: true }).fill('Landing page sub-task');
  await quick.getByLabel('Issue type').selectOption('Sub-Task');
  await expect(quick.getByRole('button', { name: 'Create issue', exact: true })).toBeDisabled();
  await quick.getByRole('button', { name: 'More options' }).click();
  await page.getByLabel('Parent issue', { exact: true }).selectOption({ label: 'WEB-1 — Build a landing page' });
  await expect(page.getByLabel('Issue type', { exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Create issue', exact: true }).click();
  await expect(page).toHaveURL(listUrl);
  await page.getByRole('link', { name: 'WEB-2', exact: true }).click();
  await expect(page.getByLabel('Issue type', { exact: true })).toHaveValue('Sub-Task');
  await expect(page.getByRole('link', { name: 'View parent WEB-1' })).toBeVisible();
  await page.getByLabel('Parent issue', { exact: true }).selectOption('');
  await expect(page.getByLabel('Issue type', { exact: true })).toBeEnabled();
  await page.getByLabel('Issue type', { exact: true }).selectOption('Bug');
  await page.locator('.save-bar').getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page).toHaveURL(listUrl);
  await expect(page.getByRole('row').filter({ hasText: 'Landing page sub-task' })).toContainText('Bug');
  await page.getByRole('link', { name: 'Landing page sub-task', exact: true }).click();
  await page.getByRole('button', { name: 'Delete issue', exact: true }).click();
  await page.getByRole('button', { name: 'Project settings', exact: true }).click();
  await page.getByRole('textbox', { name: 'Project title', exact: true }).fill('Web platform');
  await page.getByRole('button', { name: '+ Add status' }).click();
  await page.getByRole('textbox', { name: 'Status 8 name', exact: true }).fill('blocked');
  await page.getByRole('button', { name: 'Save settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Web platform', exact: true })).toBeVisible();
  await expect(page.getByLabel('Filter by status').locator('option')).toContainText(['All statuses', 'idea', 'backlog', 'in design', 'ready', 'in progress', 'done', 'archived', 'blocked']);
  await page.getByRole('link', { name: 'Build a landing page', exact: true }).click();
  await page.getByRole('button', { name: 'Delete issue', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Build a landing page', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Project settings', exact: true }).click();
  await page.getByRole('button', { name: 'Permanently delete project', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Make room for the work.' })).toBeVisible();
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Ctrl+S and Command+S return to the project only after a successful save', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Keyboard save', key: 'SAVE' } })).json() as Project;
  const issue = await (await page.request.post(url + '/api/projects/' + project.projectId + '/issues', { data: { title: 'Edit with shortcuts' } })).json() as Issue;
  const listUrl = url + '/#/projects/' + project.projectId;
  const issueUrl = listUrl + '/issues/' + issue.issueKey;
  await page.clock.install();
  await page.goto(issueUrl);
  const notes = page.getByRole('textbox', { name: 'Notes', exact: true });
  const toast = page.getByRole('status').getByText('Changes saved');
  await page.route('**/api/issues/' + issue.issueId, route => route.fulfill({ status: 500, json: { error: 'Save failed' } }), { times: 1 });
  await notes.fill('Unsaved draft');
  await notes.press('Control+s');
  await expect(page.getByRole('alert')).toHaveText('Save failed');
  await expect(page).toHaveURL(issueUrl);
  await expect(notes).toHaveValue('Unsaved draft');
  await expect(toast).toBeHidden();
  for (const modifier of ['Control', 'Meta']) {
    const content = 'Saved with ' + modifier;
    await notes.fill(content);
    await notes.press(modifier + '+s');
    await expect(toast).toBeVisible();
    await expect(page).toHaveURL(listUrl);
    await page.clock.fastForward(3_100);
    await expect(toast).toBeHidden();
    await page.getByRole('link', { name: issue.issueKey, exact: true }).click();
    await expect(notes).toHaveValue(content);
  }
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('image attachments: scaled previews, full-size dialog, reload, and deletion', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Image previews', key: 'IMG' } })).json() as Project;
  const issue = await (await page.request.post(url + '/api/projects/' + project.projectId + '/issues', { data: { title: 'Screenshots' } })).json() as Issue;
  await page.goto(url + '/#/projects/' + project.projectId + '/issues/' + issue.issueKey);
  await expect(page.getByLabel('Image attachments', { exact: true })).toHaveCount(0);
  const images = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 1800; canvas.height = 900;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#4267dc'; context.fillRect(0, 0, canvas.width, canvas.height);
    return [canvas.toDataURL('image/png'), canvas.toDataURL('image/jpeg')].map(data => data.split(',')[1]!);
  });
  await page.getByLabel('Attach files', { exact: true }).setInputFiles([
    { name: 'screenshot.png', mimeType: 'image/png', buffer: Buffer.from(images[0]!, 'base64') },
    { name: 'photo.JPG', mimeType: 'application/octet-stream', buffer: Buffer.from(images[1]!, 'base64') },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Not an image') },
  ]);
  await expect(page.getByRole('link', { name: 'notes.txt', exact: true })).toBeVisible();
  const gallery = page.getByLabel('Image attachments', { exact: true });
  await expect(gallery.getByRole('img')).toHaveCount(2);
  for (const filename of ['screenshot.png', 'photo.JPG']) {
    const image = gallery.getByRole('img', { name: filename, exact: true });
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBe(1800);
    const dimensions = await image.evaluate(element => ({ width: element.clientWidth, height: element.clientHeight, container: element.parentElement!.clientWidth }));
    expect(dimensions.width).toBeLessThan(1800);
    expect(dimensions.width).toBeLessThanOrEqual(dimensions.container);
    expect(Math.abs(dimensions.height - dimensions.width / 2)).toBeLessThan(1);
    await gallery.getByRole('button', { name: 'Expand ' + filename, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: filename, exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('img')).toHaveCSS('width', '1800px');
    await expect(dialog.getByRole('img')).toHaveCSS('height', '900px');
    expect(await dialog.locator('.full-size-image').evaluate(element => element.scrollWidth > element.clientWidth)).toBeTruthy();
    if (filename === 'screenshot.png') await page.keyboard.press('Escape');
    else await dialog.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('heading', { name: issue.issueKey, level: 1, exact: true })).toBeVisible();
    await expect(gallery.getByRole('button', { name: 'Expand ' + filename, exact: true })).toBeFocused();
  }
  await page.reload();
  await expect(gallery.getByRole('img')).toHaveCount(2);
  page.on('dialog', dialog => dialog.accept());
  for (const filename of ['screenshot.png', 'photo.JPG']) {
    await page.getByRole('button', { name: 'Delete attachment ' + filename, exact: true }).click();
    await expect(gallery.getByRole('img', { name: filename, exact: true })).toHaveCount(0);
  }
  await expect(gallery).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'notes.txt', exact: true })).toBeVisible();
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('issue row bulk-adds sub-tasks with a design status and supports a single nested sub-task', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Bulk sub-tasks', key: 'BULK' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  const parent = await (await page.request.post(endpoint, { data: { title: 'Parent task', issueType: 'Task' } })).json() as Issue;
  await page.goto(url + '/#/projects/' + project.projectId);
  const addButton = page.getByRole('button', { name: 'Add sub-tasks to ' + parent.issueKey, exact: true });
  await expect(page.locator('.issues-table tbody tr').first().locator('td').last().getByRole('button')).toHaveAccessibleName('Add sub-tasks to ' + parent.issueKey);
  await expect(addButton.getByRole('img', { name: 'Sub-Task', exact: true })).toBeVisible();
  const dialog = page.getByRole('dialog');
  await page.keyboard.press('Shift+N');
  await expect(dialog).toBeHidden();
  await addButton.click();
  await expect(dialog).toContainText('Parent task');
  await expect(dialog.getByRole('button', { name: 'Create', exact: false })).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Sub-task titles' }).fill('Canceled task');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await (await page.request.get(endpoint)).json()).toHaveLength(1);

  // Both the stock workflow and older workflows choose the design status.
  for (const statusTitle of ['in design', 'design']) {
    if (statusTitle === 'design') {
      const response = await page.request.patch(url + '/api/projects/' + project.projectId, { data: {
        issueStatuses: project.issueStatuses.map(status => ({ statusId: status.statusId, title: status.title === 'in design' ? statusTitle : status.title, isComplete: status.isComplete })),
      } });
      expect(response.ok()).toBeTruthy();
      await page.reload();
    }
    await page.getByLabel('Filter by status').selectOption({ label: 'idea' });
    await addButton.click();
    await expect(dialog.getByLabel('Sub-task status').locator('option:checked')).toHaveText(statusTitle);
    await dialog.getByRole('textbox', { name: 'Sub-task titles' }).fill(`  ${statusTitle} layout  \n\n  \n${statusTitle} component\n`);
    await dialog.getByRole('button', { name: 'Create 2 sub-tasks', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    for (const title of [statusTitle + ' layout', statusTitle + ' component']) {
      const row = page.locator('.issues-table tbody tr').filter({ has: page.getByRole('link', { name: title, exact: true }) });
      await expect(row).toBeVisible();
      // Newly created design children stay visible under the filtered parent.
      await expect(row.locator('td').nth(0)).toHaveCSS('padding-inline-start', '42px');
      await expect(row.locator('select option:checked')).toHaveText(statusTitle);
    }
  }
  let issues = await (await page.request.get(endpoint)).json() as Issue[];
  expect(issues).toHaveLength(5);
  for (const child of issues.filter(issue => issue.issueId !== parent.issueId)) {
    expect(child.issueType).toBe('Sub-Task');
    expect(child.parentIssueId).toBe(parent.issueId);
    expect(child.status.statusId).toBe(project.issueStatuses.find(s => s.title === 'in design')!.statusId);
  }
  const child = issues.find(issue => issue.title === 'design layout')!;
  const childRow = page.getByRole('row').filter({ has: page.getByRole('link', { name: child.issueKey, exact: true }) });
  await childRow.getByRole('cell', { name: 'Unassigned', exact: true }).click();
  await page.keyboard.press('Shift+N');
  await expect(dialog).toHaveAccessibleName('Add sub-tasks to ' + child.issueKey);
  await expect(dialog.getByRole('textbox', { name: 'Sub-task titles' })).toBeFocused();
  await page.keyboard.type('Nested sub-task');
  await dialog.getByRole('button', { name: 'Create 1 sub-task', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Nested sub-task', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('link', { name: 'Nested sub-task', exact: true })).toBeVisible();
  issues = await (await page.request.get(endpoint)).json() as Issue[];
  expect(issues.find(issue => issue.title === 'Nested sub-task')!.parentIssueId).toBe(child.issueId);
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('parent details show and manage sub-tasks across statuses and projects', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Parent details', key: 'DETAIL' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  const parent = await (await page.request.post(endpoint, { data: { title: 'Parent task', issueType: 'Story' } })).json() as Issue;
  const parentUrl = url + '/#/projects/' + project.projectId + '/issues/' + parent.issueKey;
  await page.goto(parentUrl);
  const section = page.getByRole('region', { name: 'Sub-tasks', exact: false });
  await expect(section).toContainText('No sub-tasks yet.');
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Unsaved parent title');
  const add = section.getByRole('button', { name: 'Add sub-tasks to ' + parent.issueKey });
  await add.click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Sub-task titles' }).fill('Canceled child');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(parentUrl);
  await expect(section).toContainText('No sub-tasks yet.');
  await add.click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Sub-task titles' }).fill('First child\nSecond child');
  await page.getByRole('dialog').getByRole('button', { name: 'Create 2 sub-tasks', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(section.getByRole('row')).toHaveCount(3);
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Unsaved parent title');
  const issues = await (await page.request.get(endpoint)).json() as Issue[];
  const first = issues.find(i => i.title === 'First child')!;
  const second = issues.find(i => i.title === 'Second child')!;
  expect(first.parentIssueId).toBe(parent.issueId);
  const firstStatus = section.getByLabel('Status of ' + first.issueKey);
  await expect(firstStatus.locator('option:checked')).toHaveText('in design');
  await firstStatus.selectOption({ label: 'done' });
  await expect(section.getByLabel('Status of ' + first.issueKey)).toBeEnabled();
  await expect.poll(async () => (await (await page.request.get(url + '/api/issues/' + first.issueId)).json() as Issue).status.title).toBe('done');

  // Saving the child's full edits returns to the project; reopening the parent refreshes its list.
  await section.getByRole('link', { name: 'First child', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('First child');
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Edited child');
  await page.getByLabel('Assignee', { exact: true }).fill('Alice');
  await page.locator('.save-bar').getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page).toHaveURL(url + '/#/projects/' + project.projectId);
  const other = await (await page.request.post(url + '/api/projects', { data: { title: 'Other children', key: 'CROSSCHILD' } })).json() as Project;
  const external = await (await page.request.post(url + '/api/projects/' + other.projectId + '/issues', { data: {
    title: 'Cross-project child', issueType: 'Sub-Task', parentIssueId: parent.issueId, assignee: 'Bob',
  } })).json() as Issue;
  // Reload to pick up the new project's configuration, then return to the parent.
  await page.goto(parentUrl);
  await page.reload();
  await expect(section.getByRole('row')).toHaveCount(4);
  await expect(section.getByRole('row').filter({ hasText: 'Edited child' })).toContainText('Alice');
  await expect(section.getByRole('link', { name: 'Cross-project child', exact: true })).toHaveAttribute('href', '#/projects/' + other.projectId + '/issues/' + external.issueKey);
  await section.getByLabel('Status of ' + external.issueKey).selectOption({ label: 'in progress' });
  await expect(section.getByLabel('Status of ' + external.issueKey)).toBeEnabled();
  await expect.poll(async () => (await (await page.request.get(url + '/api/issues/' + external.issueId)).json() as Issue).status.title).toBe('in progress');

  page.once('dialog', dialog => dialog.dismiss());
  await section.getByRole('button', { name: 'Delete sub-task ' + second.issueKey, exact: true }).click();
  await expect(section.getByRole('link', { name: 'Second child', exact: true })).toBeVisible();
  for (const child of [second, first, external]) {
    page.once('dialog', dialog => dialog.accept());
    await section.getByRole('button', { name: 'Delete sub-task ' + child.issueKey, exact: true }).click();
    await expect(section.getByRole('link', { name: child.issueKey, exact: true })).toHaveCount(0);
  }
  await expect(section).toContainText('No sub-tasks yet.');
  await page.reload();
  await expect(section).toContainText('No sub-tasks yet.');
  await page.request.delete(url + '/api/projects/' + other.projectId);
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('bulk sub-task creation validates titles and retains only unsaved titles after a failure', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Retry sub-tasks', key: 'RETRY' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  const parent = await (await page.request.post(endpoint, { data: { title: 'Parent' } })).json() as Issue;
  await page.goto(url + '/#/projects/' + project.projectId);
  await page.getByRole('button', { name: 'Add sub-tasks to ' + parent.issueKey, exact: true }).click();
  const dialog = page.getByRole('dialog');
  const titles = dialog.getByRole('textbox', { name: 'Sub-task titles' });
  await titles.fill('Valid title\n' + 'x'.repeat(301));
  await dialog.getByRole('button', { name: 'Create 2 sub-tasks', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('300 characters or fewer');
  expect(await (await page.request.get(endpoint)).json()).toHaveLength(1);

  let requests = 0;
  await page.route(endpoint, async route => {
    if (route.request().method() === 'POST' && ++requests === 2) {
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Please retry.' }) });
    } else await route.continue();
  });
  await titles.fill('First child\nSecond child\nThird child');
  await dialog.getByRole('button', { name: 'Create 3 sub-tasks', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('1 sub-task(s) created. Please retry.');
  await expect(titles).toHaveValue('Second child\nThird child');
  await dialog.getByRole('button', { name: 'Create 2 sub-tasks', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.issues-table tbody tr')).toHaveCount(4);
  const issues = await (await page.request.get(endpoint)).json() as Issue[];
  expect(issues.map(issue => issue.title).sort()).toEqual(['Parent', 'First child', 'Second child', 'Third child'].sort());
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('Sub-Tasks are grouped and indented under visible parents across statuses', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Hierarchical work', key: 'TREE' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  async function create(title: string, parent?: Issue, statusId = project.issueStatuses[0]!.statusId) {
    const response = await page.request.post(endpoint, { data: {
      title, statusId, issueType: parent ? 'Sub-Task' : 'Task', parentIssueId: parent?.issueId,
    } });
    expect(response.ok()).toBeTruthy();
    return await response.json() as Issue;
  }
  const parentA = await create('Parent A');
  const childA = await create('Child A', parentA, project.issueStatuses[1]!.statusId);
  const unrelated = await create('Unrelated task');
  const parentB = await create('Parent B');
  const childB = await create('Child B', parentA);
  const childC = await create('Child C', parentB);
  const nested = await create('Nested child', childA, project.issueStatuses.find(s => s.title === 'done')!.statusId);
  await page.goto(url + '/#/projects/' + project.projectId);
  const keys = page.locator('.issues-table tbody .issue-key');
  await expect(keys).toHaveText([parentB, childC, unrelated, parentA, childB, childA, nested].map(issue => issue.issueKey));
  for (const [issue, depth] of [[parentA, 0], [childA, 1], [nested, 2]] as const) {
    const cells = page.locator('.issues-table tbody tr').filter({ has: page.getByRole('link', { name: issue.issueKey, exact: true }) }).locator('td');
    for (const column of [0, 1, 2]) {
      await expect(cells.nth(column)).toHaveCSS('padding-inline-start', `${18 + depth * 24}px`);
    }
  }
  await page.getByRole('button', { name: 'Sort by Key', exact: true }).click();
  await expect(keys).toHaveText([parentA, childA, nested, childB, unrelated, parentB, childC].map(issue => issue.issueKey));

  // Status filtering retains children and grandchildren in other statuses.
  await page.getByLabel('Filter by status').selectOption({ label: 'idea' });
  const ordered = [parentA, childA, nested, childB, unrelated, parentB, childC].map(issue => issue.issueKey);
  await expect(keys).toHaveText(ordered);
  await expect(page.getByRole('navigation', { name: 'Issue pagination' })).toContainText('1–7 of 7 issues');
  await page.getByLabel('Status of ' + childA.issueKey).selectOption({ label: 'done' });
  await expect(page.getByLabel('Status of ' + childA.issueKey)).toBeEnabled();
  await page.reload();
  await page.getByLabel('Filter by status').selectOption({ label: 'idea' });
  await page.getByRole('button', { name: 'Sort by Key', exact: true }).click();
  await expect(keys).toHaveText(ordered);

  const view = await (await page.request.post(url + '/api/projects/' + project.projectId + '/views', {
    data: { title: 'Idea hierarchy', filters: { statusIds: [project.issueStatuses[0]!.statusId] } },
  })).json();
  await page.goto(url + '/#/projects/' + project.projectId + '/views/' + view.viewId);
  await page.reload();
  await page.getByRole('button', { name: 'Sort by Key', exact: true }).click();
  await expect(keys).toHaveText(ordered);
  await expect(keys.nth(2).locator('..')).toHaveCSS('padding-inline-start', '66px');

  // Search still applies: a hidden parent must not hide matching children.
  await page.goto(url + '/#/projects/' + project.projectId);
  await page.reload();
  await page.getByRole('button', { name: 'Sort by Key', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search issues' }).fill('child');
  await expect(keys).toHaveText([childA, nested, childB, childC].map(issue => issue.issueKey));
  await expect(keys.nth(0).locator('..')).toHaveCSS('padding-inline-start', '18px');
  await expect(keys.nth(1).locator('..')).toHaveCSS('padding-inline-start', '42px');
  await expect(page.getByRole('navigation', { name: 'Issue pagination' })).toContainText('1–4 of 4 issues');
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('priority orders roots and siblings within statuses while children stay under their parent', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Prioritized work', key: 'PRIO' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  async function create(title: string, priority: number, parent?: Issue, statusId = project.issueStatuses[0]!.statusId) {
    const response = await page.request.post(endpoint, { data: {
      title, priority, statusId, issueType: parent ? 'Sub-Task' : 'Task', parentIssueId: parent?.issueId,
    } });
    expect(response.ok()).toBeTruthy();
    return await response.json() as Issue;
  }
  const parent = await create('Parent first', 10);
  const first = await create('First child', 1, parent);
  const second = await create('Second child', 5, parent);
  const otherParent = await create('Parent second', 20);
  const later = await create('Child in a later status', -100, parent, project.issueStatuses[1]!.statusId);
  await page.goto(url + '/#/projects/' + project.projectId);
  const keys = page.locator('.issues-table tbody .issue-key');
  await expect(keys).toHaveText([parent, first, second, later, otherParent].map(i => i.issueKey));
  await expect(page.getByRole('columnheader', { name: 'Priority', exact: true })).toBeVisible();
  await expect(page.locator('.issues-table tbody tr td:nth-child(5)')).toHaveText(['10', '1', '5', '-100', '20']);
  await expect(keys.nth(3).locator('..')).toHaveCSS('padding-inline-start', '42px');
  await page.getByRole('button', { name: 'Sort by Status', exact: true }).click();
  await expect(keys).toHaveText([parent, later, first, second, otherParent].map(i => i.issueKey));
  await expect(keys.nth(1).locator('..')).toHaveCSS('padding-inline-start', '42px');
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('board: status columns, sub-task lanes, and dragging cards to change status and priority', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Board work', key: 'BRD' } })).json() as Project;
  const [idea, backlog] = project.issueStatuses;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  async function create(title: string, statusId: number, parent?: Issue) {
    const response = await page.request.post(endpoint, { data: { title, statusId, issueType: parent ? 'Sub-Task' : 'Task', parentIssueId: parent?.issueId } });
    expect(response.ok()).toBeTruthy();
    return await response.json() as Issue;
  }
  const parent = await create('Parent story', idea!.statusId);
  const childA = await create('Child A', idea!.statusId, parent);
  const childB = await create('Child B', backlog!.statusId, parent);
  const first = await create('First loose', idea!.statusId);
  const second = await create('Second loose', idea!.statusId);
  async function drag(card: Locator, target: Locator, edge: 'top' | 'bottom') {
    await card.scrollIntoViewIfNeeded();
    const from = (await card.boundingBox())!;
    await page.mouse.move(from.x + 20, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 30, from.y + from.height / 2, { steps: 5 });
    const to = (await target.boundingBox())!;
    const y = edge === 'top' ? to.y + 5 : to.y + to.height - 5;
    await page.mouse.move(to.x + 30, y, { steps: 15 });
    await page.mouse.move(to.x + 32, y, { steps: 2 });
    await page.mouse.up();
  }
  const cell = (name: string) => page.getByRole('list', { name, exact: true });
  const keys = (name: string) => cell(name).locator('.board-card .issue-key');

  await page.goto(url + '/#/projects/' + project.projectId);
  await page.getByRole('navigation', { name: 'Layout' }).getByRole('link', { name: 'Board' }).click();
  await expect(page).toHaveURL(/\/board$/);
  await expect(page.locator('.board-column-heading')).toHaveText(['idea3', 'backlog1', 'in design0', 'ready0', 'in progress0', 'done0', 'archived0']);
  const lane = page.getByRole('group', { name: 'Lane ' + parent.issueKey });
  await expect(lane).toContainText('Parent story');
  await expect(lane).toContainText('0/2 done');
  await expect(keys('idea in ' + parent.issueKey)).toHaveText([childA.issueKey]);
  await expect(keys('backlog in ' + parent.issueKey)).toHaveText([childB.issueKey]);
  // Equal priorities sort newest first.
  await expect(keys('idea in Other issues')).toHaveText([second.issueKey, first.issueKey]);

  // Reorder within a column, then move to another column within the same lane.
  const loose = cell('idea in Other issues');
  await drag(loose.getByRole('button', { name: first.issueKey + ' First loose' }), loose.locator('.board-card').first(), 'top');
  await expect(keys('idea in Other issues')).toHaveText([first.issueKey, second.issueKey]);
  await drag(cell('idea in ' + parent.issueKey).locator('.board-card').first(), cell('backlog in ' + parent.issueKey), 'bottom');
  await expect(keys('backlog in ' + parent.issueKey)).toHaveText([childB.issueKey, childA.issueKey]);
  await expect(keys('idea in ' + parent.issueKey)).toHaveText([]);

  await page.reload();
  await expect(keys('idea in Other issues')).toHaveText([first.issueKey, second.issueKey]);
  await expect(keys('backlog in ' + parent.issueKey)).toHaveText([childB.issueKey, childA.issueKey]);
  const moved = await (await page.request.get(url + '/api/issues/' + childA.issueKey)).json() as Issue;
  expect(moved.status.title).toBe('backlog');

  // Cards open details, and returning keeps the board.
  await cell('backlog in ' + parent.issueKey).getByRole('link', { name: 'Child A' }).click();
  await expect(page).toHaveURL(new RegExp('/board/issues/' + childA.issueKey + '$'));
  await page.getByRole('button', { name: /Back to issues/ }).click();
  await expect(page).toHaveURL(/\/board$/);
  await expect(lane).toBeVisible();
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('status changes append priority from both the table and the editor', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Status priorities', key: 'STATUSPRIO' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  await page.request.post(endpoint, { data: { title: 'Source maximum', priority: 50 } });
  await page.request.post(endpoint, { data: { title: 'Destination maximum', statusId: project.issueStatuses.find(s => s.title === 'in design')!.statusId, priority: 12 } });
  const moving = await (await page.request.post(endpoint, { data: { title: 'Moving issue', priority: -5 } })).json() as Issue;
  await page.goto(url + '/#/projects/' + project.projectId);
  await page.getByLabel('Status of ' + moving.issueKey).selectOption({ label: 'in design' });
  const row = page.locator(`.issues-table tr[data-issue-id="${moving.issueId}"]`);
  await expect(row.locator('td').nth(4)).toHaveText('13');
  await page.getByRole('link', { name: 'Moving issue', exact: true }).click();
  await expect(page.getByLabel('Priority', { exact: true })).toHaveValue('13');
  await page.getByRole('combobox', { name: /^Status/ }).selectOption({ label: 'idea' });
  await page.locator('.save-bar').getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(row.locator('td').nth(4)).toHaveText('51');
  await page.getByRole('link', { name: 'Moving issue', exact: true }).click();
  await expect(page.getByLabel('Priority', { exact: true })).toHaveValue('51');
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('issue details can set and clear the Blocked badge without changing status or priority', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Blocked work', key: 'BLOCK' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  const status = project.issueStatuses.find(status => status.title === 'in progress')!;
  const issue = await (await page.request.post(endpoint, { data: { title: 'Waiting on a decision', priority: 5, statusId: status.statusId } })).json() as Issue;
  await page.goto(url + '/#/projects/' + project.projectId);
  const issueLink = page.getByRole('link', { name: issue.title, exact: true });
  const row = page.getByRole('row').filter({ has: issueLink });
  const badge = row.getByText('Blocked', { exact: true });
  const blocked = page.getByRole('checkbox', { name: 'Blocked', exact: true });
  const save = page.locator('.save-bar').getByRole('button', { name: 'Save changes', exact: true });

  await expect(row).toBeVisible();
  await expect(badge).toHaveCount(0);
  await issueLink.click();
  await expect(blocked).not.toBeChecked();
  await blocked.check();
  await save.click();
  await expect(badge).toBeVisible();
  await expect(row.getByLabel('Status of ' + issue.issueKey)).toHaveValue(String(status.statusId));
  await expect(row.getByRole('cell', { name: '5', exact: true })).toBeVisible();

  await issueLink.click();
  await expect(blocked).toBeChecked();
  await blocked.uncheck();
  await save.click();
  await expect(row).toBeVisible();
  await expect(badge).toHaveCount(0);
  await issueLink.click();
  await expect(blocked).toBeVisible();
  await expect(blocked).not.toBeChecked();
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('issue pagination: sizes, navigation, filters, and shrinking results', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Paginated work', key: 'PAGE' } })).json() as Project;
  await pool.query(`INSERT INTO issues(project_id,issue_number,title,status_id)
    SELECT $1,n,CASE WHEN n <= 101 THEN 'Needle ' ELSE 'Work ' END || n,
      CASE WHEN n <= 101 THEN $3::int ELSE $2::int END FROM generate_series(1,1001) n`,
  [project.projectId, project.issueStatuses[0]!.statusId, project.issueStatuses.find(s => s.title === 'done')!.statusId]);
  await page.goto(url + '/#/projects/' + project.projectId);
  const rows = page.locator('.issues-table tbody tr');
  const pagination = page.getByRole('navigation', { name: 'Issue pagination' });
  const previous = pagination.getByRole('button', { name: 'Previous', exact: true });
  const next = pagination.getByRole('button', { name: 'Next', exact: true });
  const size = page.getByLabel('Items per page');
  await expect(size.locator('option')).toHaveText(['100', '500', '1000']);
  await expect(size).toHaveValue('100');
  await expect(rows).toHaveCount(100);
  await expect(rows.first()).toContainText('PAGE-1001');
  await expect(pagination).toContainText('1–100 of 1001 issues');
  await expect(page.locator('.toolbar-left')).toContainText('101 complete');
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(rows.first()).toContainText('PAGE-901');
  await expect(pagination).toContainText('101–200 of 1001 issues');
  const keyHeader = page.getByRole('button', { name: 'Sort by Key', exact: true });
  await keyHeader.click();
  await expect(keyHeader.locator('..')).toHaveAttribute('aria-sort', 'ascending');
  await expect(pagination).toContainText('Page 1 of 11');
  await expect(rows.first().locator('.issue-key')).toHaveText('PAGE-1');
  await next.click();
  await expect(rows.first().locator('.issue-key')).toHaveText('PAGE-101');
  await keyHeader.click();
  await expect(keyHeader.locator('..')).toHaveAttribute('aria-sort', 'descending');
  await expect(rows.first()).toContainText('PAGE-1001');
  await size.selectOption('500');
  await expect(rows).toHaveCount(500);
  await expect(pagination).toContainText('Page 1 of 3');
  await size.selectOption('1000');
  await expect(rows).toHaveCount(1000);
  await next.click();
  await expect(rows).toHaveCount(1);
  await expect(next).toBeDisabled();
  await page.getByRole('link', { name: 'Needle 1', exact: true }).click();
  await page.getByRole('button', { name: 'Back to issues' }).click();
  await expect(pagination).toContainText('Page 2 of 2');
  await expect(rows).toHaveCount(1);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('link', { name: 'Needle 1', exact: true }).click();
  await page.getByRole('button', { name: 'Delete issue', exact: true }).click();
  await expect(pagination).toContainText('Page 1 of 1');
  await expect(rows).toHaveCount(1000);
  await size.selectOption('100');
  await expect(rows).toHaveCount(100);
  await next.click();
  await expect(pagination).toContainText('Page 2 of 10');
  await page.getByRole('textbox', { name: 'Search issues' }).fill('Needle');
  await expect(pagination).toContainText('1–100 of 100 issues');
  await expect(pagination).toContainText('Page 1 of 1');
  await page.getByRole('textbox', { name: 'Search issues' }).fill('');
  await expect(pagination).toContainText('Page 1 of 10');
  await next.click();
  await expect(pagination).toContainText('Page 2 of 10');
  await page.getByLabel('Filter by status').selectOption({ label: 'done' });
  await expect(pagination).toContainText('Page 1 of 1');
  await expect(pagination).toContainText('1–100 of 100 issues');
  await page.getByRole('textbox', { name: 'Search issues' }).fill('absent');
  await expect(rows).toHaveCount(0);
  await expect(pagination).toContainText('0 issues');
  await expect(next).toBeDisabled();
  await expect(previous).toBeDisabled();
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('returning from issue details restores the table scroll position', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Scrollable work', key: 'SCROLL' } })).json() as Project;
  await pool.query(`INSERT INTO issues(project_id,issue_number,title,status_id)
    SELECT $1,n,'Scrollable issue ' || n,$2 FROM generate_series(1,160) n`,
  [project.projectId, project.issueStatuses[0]!.statusId]);
  const view = await (await page.request.post(url + '/api/projects/' + project.projectId + '/views', { data: { title: 'Scrollable view' } })).json();
  const projectUrl = url + '/#/projects/' + project.projectId;
  for (const tableUrl of [projectUrl, projectUrl + '/views/' + view.viewId]) {
    await page.goto(tableUrl);
    const table = page.locator('.table-wrap');
    const pagination = page.getByRole('navigation', { name: 'Issue pagination' });
    const search = page.getByRole('textbox', { name: 'Search issues' });
    await search.fill('Scrollable issue');
    await expect(table).toHaveAttribute('aria-busy', 'false');
    await pagination.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(pagination).toContainText('Page 2 of 2');
    await expect(table).toHaveAttribute('aria-busy', 'false');
    const issueLink = page.locator('.issue-title').nth(35);

    for (const back of ['button', 'browser', 'escape', 'save']) {
      await issueLink.evaluate(element => element.scrollIntoView({ block: 'center' }));
      await table.evaluate(element => { element.scrollLeft = 60; });
      const position = await page.evaluate(() => new Promise<{ y: number; left: number }>(resolve => {
        requestAnimationFrame(() => resolve({ y: window.scrollY, left: document.querySelector('.table-wrap')!.scrollLeft }));
      }));
      expect(position.y).toBeGreaterThan(1000);
      await issueLink.click();
      await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toBeVisible();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      // Detail-page scrolling must not overwrite the table's saved position.
      await page.evaluate(() => window.scrollTo(0, 400));
      if (back === 'button') await page.getByRole('button', { name: 'Back to issues' }).click();
      else if (back === 'browser') await page.goBack();
      else if (back === 'escape') {
        await page.getByRole('textbox', { name: 'Notes', exact: true }).focus();
        await page.keyboard.press('Escape');
      } else {
        const title = tableUrl === projectUrl ? 'Scrollable issue 1000' : 'Scrollable issue 2000';
        await page.getByRole('textbox', { name: 'Title', exact: true }).fill(title);
        await page.locator('.save-bar').getByRole('button', { name: 'Save changes', exact: true }).click();
        await expect(issueLink).toHaveText(title);
      }
      await expect(page).toHaveURL(tableUrl);
      await expect(table).toHaveAttribute('aria-busy', 'false');
      await expect(search).toHaveValue('Scrollable issue');
      await expect(issueLink.locator('xpath=ancestor::tr')).toHaveAttribute('aria-current', 'true');
      await expect(pagination).toContainText('Page 2 of 2');
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(position.y);
      await expect.poll(() => table.evaluate(element => element.scrollLeft)).toBe(position.left);
      await expect(issueLink).toBeInViewport();
    }
  }
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('Sparks-style shortcut help works on lists and issue details without interrupting typing', async ({ page }, testInfo) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Shortcut help', key: 'HELP' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId;
  const issue = await (await page.request.post(endpoint + '/issues', { data: { title: 'Learn the shortcuts' } })).json() as Issue;
  const view = await (await page.request.post(endpoint + '/views', { data: { title: 'Keyboard work' } })).json();
  await page.goto(url + '/#/projects/' + project.projectId + '/views/' + view.viewId);
  const trigger = page.getByRole('button', { name: 'Keyboard shortcuts' });
  const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  if (testInfo.project.name === 'desktop') {
    await trigger.click();
    await expect(help.getByText('Select next / previous row')).toBeVisible();
    await page.mouse.click(4, 4);
    await expect(help).toBeHidden();
    await expect(trigger).toBeFocused();
  } else {
    await expect(trigger).toBeHidden();
  }

  const search = page.getByRole('textbox', { name: 'Search issues' });
  await search.press('Shift+Slash');
  await expect(search).toHaveValue('?');
  await expect(help).toBeHidden();
  await search.clear();
  const create = page.getByRole('button', { name: '+ Create issue' });
  await create.focus();
  await page.keyboard.press('Shift+Slash');
  await expect(help.getByText('Open status picker')).toBeVisible();
  await expect(help.getByText('Add sub-tasks', { exact: true })).toBeVisible();
  await expect(help.getByText('Switch projects', { exact: true })).toBeVisible();
  await page.keyboard.press('n');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.keyboard.press('Shift+Slash');
  await expect(help).toBeHidden();
  await expect(create).toBeFocused();

  await create.click();
  const quick = page.getByRole('dialog', { name: 'Create issue' });
  await quick.getByRole('button', { name: 'Cancel' }).focus();
  await page.keyboard.press('Shift+Slash');
  await expect(help).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(quick).toBeHidden();

  await page.getByRole('link', { name: issue.issueKey, exact: true }).click();
  const back = page.getByRole('button', { name: 'Back to issues' });
  await back.focus();
  await page.keyboard.press('Shift+Slash');
  await expect(help.getByText('Save issue', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await expect(back).toBeFocused();
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(issue.title);
  await page.request.delete(endpoint);
});

test('switch projects by sidebar or keyboard and expand only the active project', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const endpoint = url + '/api/projects';
  async function createProject(title: string, key: string) {
    return await (await page.request.post(endpoint, { data: { title, key } })).json() as Project;
  }
  const source = await createProject('Picker source', 'PSRC');
  const docs = await createProject('Release docs', 'RDOC');
  const engineering = await createProject('Release engineering', 'RENG');
  const view = await (await page.request.post(`${endpoint}/${source.projectId}/views`, { data: { title: 'Start here' } })).json();
  const issue = await (await page.request.post(`${endpoint}/${engineering.projectId}/issues`, { data: { title: 'Keep this draft' } })).json() as Issue;
  const viewUrl = `${url}/#/projects/${source.projectId}/views/${view.viewId}`;
  await page.goto(viewUrl);
  const sidebar = page.getByRole('navigation', { name: 'Projects' });
  const sourceView = sidebar.getByRole('link', { name: 'Start here', exact: true });
  const docsLink = sidebar.getByRole('link', { name: 'Release docs RDOC', exact: true });
  const newView = sidebar.getByRole('button', { name: /^Create view under / });
  await expect(sourceView).toBeVisible();
  await expect(newView).toHaveCount(1);
  await expect(docsLink).toHaveAttribute('aria-expanded', 'false');
  await docsLink.click();
  await expect(page).toHaveURL(`${url}/#/projects/${docs.projectId}`);
  await expect(docsLink).toHaveAttribute('aria-expanded', 'true');
  await expect(sourceView).toHaveCount(0);
  await page.goBack();
  await expect(sourceView).toBeVisible();
  const triggerFocus = page.getByRole('button', { name: '+ Create issue' });
  const picker = page.getByRole('dialog', { name: 'Switch projects' });
  const search = picker.getByRole('combobox', { name: 'Search projects' });
  const listSearch = page.getByRole('textbox', { name: 'Search issues' });
  await listSearch.press('p');
  await expect(listSearch).toHaveValue('p');
  await expect(picker).toBeHidden();
  await triggerFocus.focus();
  await page.keyboard.press('p');
  await expect(search).toBeFocused();
  await search.fill('reng');
  await expect(picker.getByRole('option')).toHaveCount(1);
  await expect(picker.getByRole('option', { name: /Release engineering/, selected: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(page).toHaveURL(viewUrl);
  await expect(triggerFocus).toBeFocused();
  await page.keyboard.press('p');
  await search.fill('release');
  await expect(picker.getByRole('option', { name: /Release docs/, selected: true })).toBeVisible();
  await search.press('ArrowDown');
  await expect(picker.getByRole('option', { name: /Release engineering/, selected: true })).toBeVisible();
  await search.press('Enter');
  await expect(page).toHaveURL(`${url}/#/projects/${engineering.projectId}`);
  await expect(picker).toBeHidden();
  await expect(sourceView).toHaveCount(0);
  await expect(newView).toHaveAccessibleName('Create view under Release engineering');

  await page.getByRole('link', { name: issue.issueKey, exact: true }).click();
  await expect(newView).toHaveAccessibleName('Create view under Release engineering');
  const title = page.getByRole('textbox', { name: 'Title', exact: true });
  await title.fill('Unsaved edit');
  await page.getByRole('button', { name: 'Back to issues' }).focus();
  await page.keyboard.press('p');
  await expect(picker).toBeHidden();
  await expect(title).toHaveValue('Unsaved edit');
  await page.keyboard.press('Escape');
  await expect(triggerFocus).toBeVisible();
  await page.keyboard.press('p');
  await search.fill(String(docs.projectId));
  await search.press('Enter');
  await expect(page).toHaveURL(`${url}/#/projects/${docs.projectId}`);
  for (const project of [source, docs, engineering]) await page.request.delete(`${endpoint}/${project.projectId}`);
});

test('quick create supports a keyboard-only workflow and keeps the current list and search', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Quick capture', key: 'QUICK' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId;
  const view = await (await page.request.post(endpoint + '/views', { data: { title: 'Captured work' } })).json();
  const viewUrl = url + '/#/projects/' + project.projectId + '/views/' + view.viewId;
  await page.goto(viewUrl);
  const search = page.getByRole('textbox', { name: 'Search issues' });
  const create = page.getByRole('button', { name: '+ Create issue' });
  const quick = page.getByRole('dialog', { name: 'Create issue' });
  const title = quick.getByRole('textbox', { name: 'Title', exact: true });
  await search.press('n');
  await expect(search).toHaveValue('n');
  await expect(quick).not.toBeVisible();
  await search.fill('Capture');

  await create.focus();
  await page.keyboard.press('n');
  await expect(title).toBeFocused();
  await page.keyboard.type('Capture a task');
  await page.keyboard.press('Tab');
  const type = quick.getByLabel('Issue type');
  await expect(type).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(type).toHaveValue('Task');
  await page.keyboard.press('Tab');
  const description = quick.getByLabel('Description (optional)', { exact: true });
  await expect(description).toBeFocused();
  await page.keyboard.type('A **small** task.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second line.');
  await page.keyboard.press('Control+Enter');
  await expect(quick).not.toBeVisible();
  await expect(create).toBeFocused();
  await expect(page).toHaveURL(viewUrl);
  await expect(search).toHaveValue('Capture');
  await expect(page.getByRole('status').getByText('Created QUICK-1')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Capture a task', exact: true })).toBeVisible();
  const saved = await (await page.request.get(url + '/api/issues/QUICK-1')).json() as Issue;
  expect(saved.issueType).toBe('Task');
  expect(saved.status.statusId).toBe(project.issueStatuses[0]!.statusId);
  expect(saved.description).toBe('A **small** task.\nSecond line.');

  await page.keyboard.press('n');
  await expect(title).toHaveValue('');
  await page.keyboard.type('Discard this draft');
  await page.keyboard.press('Escape');
  await expect(quick).not.toBeVisible();
  await expect(create).toBeFocused();
  await page.keyboard.press('n');
  await expect(title).toHaveValue('');
  await page.keyboard.type('Capture another issue');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Capture another issue', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'QUICK-2', exact: true })).toBeVisible();
  await page.request.delete(endpoint);
});

test('issue types appear as small accessible icons in table cells', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Type icons', key: 'ICON' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  const parent = await (await page.request.post(endpoint, { data: { title: 'Story work', issueType: 'Story' } })).json() as Issue;
  for (const issueType of ['Bug', 'Issue', 'Task', 'Sub-Task']) {
    await page.request.post(endpoint, { data: { title: issueType + ' work', issueType, ...(issueType === 'Sub-Task' ? { parentIssueId: parent.issueId } : {}) } });
  }
  await page.goto(url + '/#/projects/' + project.projectId);
  await expect(page.locator('.issues-table tbody tr')).toHaveCount(5);
  for (const type of ['Bug', 'Issue', 'Task', 'Sub-Task', 'Story']) {
    const cell = page.locator('.issues-table tbody tr').filter({ hasText: type + ' work' }).locator('td').nth(1);
    const icon = cell.getByRole('img', { name: type, exact: true });
    await expect(icon).toBeVisible();
    await expect(icon.locator('title')).toHaveText(type);
    await expect(icon).toHaveCSS('width', '16px');
    await expect(icon).toHaveCSS('height', '16px');
    await expect(cell).toHaveJSProperty('innerText', '');
  }
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('J/K select displayed issue rows and Enter opens details without intercepting controls', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Keyboard work', key: 'KEYS' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  const parent = await (await page.request.post(endpoint, { data: { title: 'Parent task' } })).json() as Issue;
  const child = await (await page.request.post(endpoint, { data: { title: 'Child task', issueType: 'Sub-Task', parentIssueId: parent.issueId } })).json() as Issue;
  const other = await (await page.request.post(endpoint, { data: { title: 'Other task' } })).json() as Issue;
  await page.request.post(url + '/api/projects/' + project.projectId + '/views', { data: { title: 'Keyboard view' } });
  const projectUrl = url + '/#/projects/' + project.projectId;
  await page.goto(projectUrl);
  const table = page.locator('.table-wrap');
  const rows = page.locator('.issues-table tbody tr');
  const selected = page.locator('.issues-table tbody tr[aria-current="true"]');
  await expect(table).toHaveAttribute('aria-busy', 'false');
  await expect(rows.locator('.issue-key')).toHaveText([other.issueKey, parent.issueKey, child.issueKey]);
  await expect(selected).toHaveCount(0);
  await page.keyboard.press('j');
  await expect(selected.locator('.issue-key')).toHaveText(other.issueKey);
  await expect(selected).toHaveClass('selected');
  await expect(selected).toBeFocused();
  await expect(selected).toHaveCSS('background-color', 'rgb(36, 50, 82)');
  await page.keyboard.press('k');
  await expect(selected.locator('.issue-key')).toHaveText(other.issueKey);
  await page.keyboard.press('j');
  await expect(selected.locator('.issue-key')).toHaveText(parent.issueKey);
  await page.keyboard.press('j');
  await expect(selected.locator('.issue-key')).toHaveText(child.issueKey);
  await page.keyboard.press('j');
  await expect(selected.locator('.issue-key')).toHaveText(child.issueKey);
  await page.keyboard.press('k');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(projectUrl + '/issues/' + parent.issueKey);
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Parent task');
  await page.keyboard.press('Escape');
  await expect(table).toHaveAttribute('aria-busy', 'false');
  await expect(selected.locator('.issue-key')).toHaveText(parent.issueKey);

  const search = page.getByRole('textbox', { name: 'Search issues' });
  await search.focus();
  await page.keyboard.type('jk');
  await page.keyboard.press('Enter');
  await expect(search).toHaveValue('jk');
  await expect(page).toHaveURL(projectUrl);
  await expect(rows).toHaveCount(0);
  await search.fill('');
  await expect(rows).toHaveCount(3);
  await expect(table).toHaveAttribute('aria-busy', 'false');
  await expect(selected).toHaveCount(0);

  await page.getByRole('button', { name: 'Project settings', exact: true }).click();
  await page.getByRole('button', { name: 'Close dialog' }).focus();
  await page.keyboard.press('j');
  await page.keyboard.press('k');
  await expect(selected).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByLabel('Status of ' + other.issueKey).focus();
  await page.keyboard.press('j');
  await expect(selected).toHaveCount(0);
  await page.getByRole('heading', { name: 'Issues', exact: false }).click();
  await page.keyboard.press('k');
  await expect(selected.locator('.issue-key')).toHaveText(child.issueKey);

  await page.getByRole('link', { name: 'Keyboard view', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Keyboard view', exact: true })).toBeVisible();
  await expect(table).toHaveAttribute('aria-busy', 'false');
  await expect(selected).toHaveCount(0);
  await page.keyboard.press('j');
  await expect(selected.locator('.issue-key')).toHaveText(other.issueKey);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/views\/\d+\/issues\/KEYS-3$/);
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('S opens a status picker with J/K and arrow navigation, Enter to save, and Escape to cancel', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Keyboard statuses', key: 'SKEY' } })).json() as Project;
  const issue = await (await page.request.post(url + '/api/projects/' + project.projectId + '/issues', { data: { title: 'Change my status' } })).json() as Issue;
  const view = await (await page.request.post(url + '/api/projects/' + project.projectId + '/views', { data: { title: 'Status view' } })).json();
  const projectUrl = url + '/#/projects/' + project.projectId;
  const table = page.locator('.table-wrap');
  const row = page.locator(`.issues-table tr[data-issue-id="${issue.issueId}"]`);
  const status = row.getByLabel('Status of ' + issue.issueKey);
  const dialog = page.getByRole('dialog', { name: 'Change status of ' + issue.issueKey });
  const picker = dialog.getByRole('listbox', { name: 'Choose status' });
  const savedStatus = async () => (await (await page.request.get(url + '/api/issues/' + issue.issueId)).json() as Issue).status.statusId;
  for (const tableUrl of [projectUrl, projectUrl + '/views/' + view.viewId]) {
    await page.goto(tableUrl);
    await expect(row).toBeVisible();
    await expect(table).toHaveAttribute('aria-busy', 'false');
    await page.getByRole('heading', { name: 'Issues', exact: false }).click();
    await page.keyboard.press('s'); // No selection: do nothing.
    await expect(dialog).toHaveCount(0);
    await page.keyboard.press('j');
    await expect(row).toBeFocused();
    await page.keyboard.press('s');
    await expect(picker).toBeFocused();
    await expect(picker).toHaveValue(String(project.issueStatuses[0]!.statusId));
    await expect(picker.locator('option')).toHaveText(project.issueStatuses.map(s => s.title));
    await page.keyboard.press('k');
    await expect(picker).toHaveValue(String(project.issueStatuses[0]!.statusId));
    await page.keyboard.press('j');
    await expect(picker).toHaveValue(String(project.issueStatuses[1]!.statusId));
    await page.keyboard.press('ArrowDown');
    await expect(picker).toHaveValue(String(project.issueStatuses[2]!.statusId));
    await page.keyboard.press('k');
    await expect(picker).toHaveValue(String(project.issueStatuses[1]!.statusId));
    await page.keyboard.press('ArrowUp');
    await expect(picker).toHaveValue(String(project.issueStatuses[0]!.statusId));
    await page.keyboard.press('j');
    expect(await savedStatus()).toBe(project.issueStatuses[0]!.statusId);
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    await expect(status).toHaveValue(String(project.issueStatuses[1]!.statusId));
    await expect(table).toHaveAttribute('aria-busy', 'false');
    await expect(row).toHaveAttribute('aria-current', 'true');
    await expect(row).toBeFocused();
    expect(await savedStatus()).toBe(project.issueStatuses[1]!.statusId);
    await expect(page).toHaveURL(tableUrl); // Enter must not open issue details.

    await page.keyboard.press('s');
    await expect(picker).toHaveValue(String(project.issueStatuses[1]!.statusId));
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(row).toBeFocused();
    expect(await savedStatus()).toBe(project.issueStatuses[1]!.statusId);

    await page.keyboard.press('Control+s');
    await expect(dialog).toHaveCount(0);
    const search = page.getByRole('textbox', { name: 'Search issues' });
    await search.focus();
    await page.keyboard.press('s');
    await expect(search).toHaveValue('s');
    await expect(dialog).toHaveCount(0);
    await search.fill('');
    await expect(table).toHaveAttribute('aria-busy', 'false');
    await status.selectOption(String(project.issueStatuses[0]!.statusId));
    await expect(table).toHaveAttribute('aria-busy', 'false');
  }
  await page.reload();
  await expect(status).toHaveValue(String(project.issueStatuses[0]!.statusId));
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('saving a status with S selects the next displayed issue before reordering or filtering', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Advance selection', key: 'NEXT' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  const first = await (await page.request.post(endpoint, { data: { title: 'First task', issueType: 'Task', priority: 0 } })).json() as Issue;
  const next = await (await page.request.post(endpoint, { data: { title: 'Next task', issueType: 'Task', priority: 1 } })).json() as Issue;
  const backlog = project.issueStatuses.find(s => s.title === 'backlog')!.statusId;
  const design = project.issueStatuses.find(s => s.title === 'in design')!.statusId;
  const view = await (await page.request.post(url + '/api/projects/' + project.projectId + '/views', {
    data: { title: 'Backlog tasks', filters: { statusIds: [backlog] } },
  })).json();
  const projectUrl = url + '/#/projects/' + project.projectId;
  const table = page.locator('.table-wrap');
  const rows = page.locator('.issues-table tbody tr');
  const selected = page.locator('.issues-table tbody tr[aria-current="true"]');
  const dialog = page.getByRole('dialog');
  const picker = dialog.getByRole('listbox', { name: 'Choose status' });
  for (const tableUrl of [projectUrl, projectUrl + '/views/' + view.viewId]) {
    for (const [priority, issue] of [first, next].entries()) {
      await page.request.patch(url + '/api/issues/' + issue.issueId, { data: { statusId: backlog } });
      await page.request.patch(url + '/api/issues/' + issue.issueId, { data: { priority } });
    }
    await page.goto(tableUrl);
    await expect(table).toHaveAttribute('aria-busy', 'false');
    await expect(rows.locator('.issue-key')).toHaveText([first.issueKey, next.issueKey]);
    await rows.first().locator('td').nth(4).click();
    await expect(selected.locator('.issue-key')).toHaveText(first.issueKey);
    await page.keyboard.press('s');
    await picker.selectOption(String(design));
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    await expect(table).toHaveAttribute('aria-busy', 'false');
    await expect(selected.locator('.issue-key')).toHaveText(next.issueKey);
    await expect(selected).toBeFocused();
    await expect(rows.locator('.issue-key')).toHaveText(tableUrl === projectUrl ? [next.issueKey, first.issueKey] : [next.issueKey]);

    // Cancelling and saving the unchanged status must not advance selection.
    await page.keyboard.press('s');
    await picker.selectOption(String(design));
    await page.keyboard.press('Escape');
    await expect(selected.locator('.issue-key')).toHaveText(next.issueKey);
    await page.keyboard.press('s');
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    await expect(selected.locator('.issue-key')).toHaveText(next.issueKey);
    await expect(selected).toBeFocused();

    if (tableUrl === projectUrl) {
      // With no following row, keep the current issue selected after it moves.
      await rows.last().locator('td').nth(4).click();
      await page.keyboard.press('s');
      await picker.selectOption({ label: 'ready' });
      await page.keyboard.press('Enter');
      await expect(table).toHaveAttribute('aria-busy', 'false');
      await expect(selected.locator('.issue-key')).toHaveText(first.issueKey);
      await expect(selected).toBeFocused();
    }
  }
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('clicking issue rows selects them for keyboard navigation and preserves links and controls', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Click selection', key: 'CLICK' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  const issues: Issue[] = [];
  for (const priority of [1, 2, 3]) {
    issues.push(await (await page.request.post(endpoint, { data: { title: 'Click issue ' + priority, priority } })).json() as Issue);
  }
  const [first, middle, last] = issues as [Issue, Issue, Issue];
  const view = await (await page.request.post(url + '/api/projects/' + project.projectId + '/views', { data: { title: 'Click view' } })).json();
  const projectUrl = url + '/#/projects/' + project.projectId;
  for (const tableUrl of [projectUrl, projectUrl + '/views/' + view.viewId]) {
    await page.goto(tableUrl);
    const table = page.locator('.table-wrap');
    const row = (issue: Issue) => page.locator(`.issues-table tr[data-issue-id="${issue.issueId}"]`);
    const selected = page.locator('.issues-table tr[aria-current="true"]');
    await expect(table).toHaveAttribute('aria-busy', 'false');
    // Clicking a plain cell must move focus out of the search field, too.
    await page.getByRole('textbox', { name: 'Search issues' }).focus();
    await row(middle).locator('td').nth(4).click();
    await expect(selected).toHaveAttribute('data-issue-id', String(middle.issueId));
    await expect(selected).toBeFocused();
    await page.keyboard.press('j');
    await expect(selected).toHaveAttribute('data-issue-id', String(last.issueId));
    await page.keyboard.press('k');
    await expect(selected).toHaveAttribute('data-issue-id', String(middle.issueId));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(tableUrl + '/issues/' + middle.issueKey);
    await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(middle.title);
    await page.keyboard.press('Escape');
    await expect(table).toHaveAttribute('aria-busy', 'false');

    await row(first).getByRole('link', { name: first.title, exact: true }).click();
    await expect(page).toHaveURL(tableUrl + '/issues/' + first.issueKey);
    await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(first.title);
    await page.keyboard.press('Escape');
    await expect(table).toHaveAttribute('aria-busy', 'false');
    await expect(selected).toHaveAttribute('data-issue-id', String(first.issueId));

    const status = row(last).getByLabel('Status of ' + last.issueKey);
    await status.click();
    await page.keyboard.press('Escape');
    await expect(selected).toHaveAttribute('data-issue-id', String(last.issueId));
    await expect(status).toBeFocused();
    await status.selectOption({ label: 'in progress' });
    await expect(status.locator('option:checked')).toHaveText('in progress');
    await expect(selected).toHaveAttribute('data-issue-id', String(last.issueId));
    // Reset the status for the next table context.
    await status.selectOption({ label: 'idea' });
    await expect(table).toHaveAttribute('aria-busy', 'false');
  }
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('Shift+K/J adjust the selected priority, retain selection, and include hidden conflicts', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Priority keyboard', key: 'PKEY' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  const issues: Issue[] = [];
  for (const priority of [1, 2, 3]) {
    issues.push(await (await page.request.post(endpoint, { data: { title: 'Priority ' + priority, priority, labels: priority === 2 ? ['selected'] : [] } })).json() as Issue);
  }
  const [first, middle, third] = issues as [Issue, Issue, Issue];
  await page.request.post(url + '/api/projects/' + project.projectId + '/views', { data: { title: 'Selected only', filters: { labels: ['selected'] } } });
  await page.goto(url + '/#/projects/' + project.projectId);
  const table = page.locator('.table-wrap');
  const rows = page.locator('.issues-table tbody tr');
  const selected = rows.filter({ has: page.locator('.issue-key', { hasText: middle.issueKey }) });
  const priorityOf = (issue: Issue) => page.locator(`.issues-table tr[data-issue-id="${issue.issueId}"] td`).nth(4);
  await expect(rows).toHaveCount(3);
  await expect(table).toHaveAttribute('aria-busy', 'false');
  await page.keyboard.press('Shift+K'); // No selection: no implicit selection or mutation.
  await expect(rows.locator('.issue-key')).toHaveText(issues.map(i => i.issueKey));
  await expect(page.locator('.issues-table tr[aria-current="true"]')).toHaveCount(0);
  await selected.locator('td').nth(4).click();
  await expect(selected).toHaveAttribute('aria-current', 'true');

  await page.keyboard.press('Shift+K');
  await expect(rows.locator('.issue-key')).toHaveText([middle.issueKey, first.issueKey, third.issueKey]);
  await expect(priorityOf(middle)).toHaveText('1');
  await expect(priorityOf(first)).toHaveText('2');
  await expect(selected).toHaveAttribute('aria-current', 'true');
  await expect(selected).toBeFocused();
  await expect(table).toHaveAttribute('aria-busy', 'false');
  await page.keyboard.press('Shift+J');
  await expect(rows.locator('.issue-key')).toHaveText(issues.map(i => i.issueKey));
  await expect(priorityOf(middle)).toHaveText('2');
  await expect(priorityOf(first)).toHaveText('1');
  await expect(selected).toHaveAttribute('aria-current', 'true');

  // Typing and open dialogs must not change a selected issue's priority.
  const search = page.getByRole('textbox', { name: 'Search issues' });
  await search.focus();
  await page.keyboard.press('Shift+K');
  await expect(search).toHaveValue('K');
  await search.fill('');
  await page.getByRole('button', { name: 'Project settings', exact: true }).click();
  await page.getByRole('button', { name: 'Close dialog' }).focus();
  await page.keyboard.press('Shift+J');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  expect((await (await page.request.get(url + '/api/issues/' + middle.issueId)).json()).priority).toBe(2);

  await page.getByRole('link', { name: 'Selected only', exact: true }).click();
  await expect(rows).toHaveCount(1);
  await expect(table).toHaveAttribute('aria-busy', 'false');
  await page.keyboard.press('j');
  await page.keyboard.press('Shift+K');
  await expect(priorityOf(middle)).toHaveText('1');
  await expect(selected).toHaveAttribute('aria-current', 'true');
  expect((await (await page.request.get(url + '/api/issues/' + first.issueId)).json()).priority).toBe(2);
  await page.keyboard.press('Shift+K');
  await expect(priorityOf(middle)).toHaveText('0');
  await expect(table).toHaveAttribute('aria-busy', 'false');
  const noChange = page.waitForResponse(response => response.url().endsWith('/issues/' + middle.issueId + '/priority') && response.request().method() === 'POST');
  await page.keyboard.press('Shift+K');
  expect((await (await noChange).json()).priority).toBe(0);
  await expect(priorityOf(middle)).toHaveText('0');
  await expect(selected).toHaveAttribute('aria-current', 'true');
  await expect(table).toHaveAttribute('aria-busy', 'false');
  await page.keyboard.press('Shift+J');
  await expect(priorityOf(middle)).toHaveText('1');
  await page.reload();
  await expect(priorityOf(middle)).toHaveText('1');
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('keyboard selection scrolls the selected issue into view', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Keyboard scrolling', key: 'KSCROLL' } })).json() as Project;
  await pool.query(`INSERT INTO issues(project_id,issue_number,title,status_id)
    SELECT $1,n,'Keyboard issue ' || n,$2 FROM generate_series(1,45) n`,
  [project.projectId, project.issueStatuses[0]!.statusId]);
  await page.goto(url + '/#/projects/' + project.projectId);
  await expect(page.locator('.issues-table tbody tr')).toHaveCount(45);
  await expect(page.locator('.table-wrap')).toHaveAttribute('aria-busy', 'false');
  for (let i = 0; i < 30; i++) await page.keyboard.press('j');
  const selected = page.locator('.issues-table tr.selected');
  await expect(selected.locator('.issue-key')).toHaveText('KSCROLL-16');
  await expect(selected).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('issue sorting: all sortable headers, both directions, and returning from details', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Sortable work', key: 'SORT' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/issues';
  await page.request.post(endpoint, { data: { title: 'Sort A', issueNumber: 2, issueType: 'Bug', assignee: 'Zed', statusId: project.issueStatuses.find(s => s.title === 'done')!.statusId } });
  await page.request.post(endpoint, { data: { title: 'Sort B', issueNumber: 10, issueType: 'Task', assignee: 'alice' } });
  await page.request.post(endpoint, { data: { title: 'Sort C', issueNumber: 11, issueType: 'Bug', assignee: 'ALICE', statusId: project.issueStatuses.find(s => s.title === 'in design')!.statusId } });
  await page.request.post(endpoint, { data: { title: 'Sort D', issueNumber: 20 } });
  await page.goto(url + '/#/projects/' + project.projectId);
  const keys = page.locator('.issues-table tbody .issue-key');
  await expect(page.locator('.issues-table th')).toContainText(['Key', 'Type', 'Title', 'Status', 'Assignee', 'Labels']);
  await expect(page.locator('.issues-table tbody tr').filter({ hasText: 'Sort A' }).locator('td').nth(1).getByRole('img', { name: 'Bug', exact: true })).toBeVisible();
  await expect(page.locator('.issues-table tbody tr').filter({ hasText: 'Sort A' }).locator('td').nth(2)).toHaveText('Sort A');
  await expect(page.getByRole('button', { name: 'Sort by Status', exact: true }).locator('..')).toHaveAttribute('aria-sort', 'ascending');
  await expect(keys).toHaveText(['SORT-20', 'SORT-10', 'SORT-11', 'SORT-2']);
  const orders = [
    { column: 'Key', asc: [2, 10, 11, 20], desc: [20, 11, 10, 2] },
    { column: 'Type', asc: [11, 2, 20, 10], desc: [10, 20, 11, 2] },
    { column: 'Status', asc: [20, 10, 11, 2], desc: [2, 11, 20, 10] },
    { column: 'Assignee', asc: [11, 10, 2, 20], desc: [2, 11, 10, 20] },
  ];
  for (const { column, asc, desc } of orders) {
    const button = page.getByRole('button', { name: 'Sort by ' + column, exact: true });
    await button.click();
    await expect(button.locator('..')).toHaveAttribute('aria-sort', 'ascending');
    await expect(keys).toHaveText(asc.map(n => 'SORT-' + n));
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(button.locator('..')).toHaveAttribute('aria-sort', 'descending');
    await expect(keys).toHaveText(desc.map(n => 'SORT-' + n));
  }
  await page.getByRole('link', { name: 'Sort A', exact: true }).click();
  await page.getByRole('button', { name: 'Back to issues' }).click();
  await expect(page.getByRole('button', { name: 'Sort by Assignee', exact: true }).locator('..')).toHaveAttribute('aria-sort', 'descending');
  await expect(keys).toHaveText(['SORT-2', 'SORT-11', 'SORT-10', 'SORT-20']);
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('clicking table labels adds removable filters across pages and saved views', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Labelled work', key: 'LABEL' } })).json() as Project;
  await pool.query(`INSERT INTO issues(project_id,issue_number,title,status_id,labels)
    SELECT $1,n,'Labelled work ' || n,$2,CASE WHEN n=1 THEN ARRAY['frontend','urgent'] ELSE ARRAY['frontend'] END
    FROM generate_series(1,101) n`, [project.projectId, project.issueStatuses[0]!.statusId]);
  await page.request.post(url + '/api/projects/' + project.projectId + '/issues', { data: { title: 'frontend title only', issueNumber: 102, labels: ['frontend-extra'] } });
  const view = await (await page.request.post(url + '/api/projects/' + project.projectId + '/views', { data: { title: 'Idea view', filters: { statusIds: [project.issueStatuses[0]!.statusId] } } })).json();
  const projectUrl = url + '/#/projects/' + project.projectId;
  await page.goto(projectUrl);
  const rows = page.locator('.issues-table tbody tr');
  const pagination = page.getByRole('navigation', { name: 'Issue pagination' });
  const filters = page.getByRole('group', { name: 'Active label filters' });
  const frontend = () => rows.getByRole('button', { name: 'Filter by label frontend', exact: true }).first();
  const urgent = () => rows.getByRole('button', { name: 'Filter by label urgent', exact: true });
  await expect(pagination).toContainText('1–100 of 102 issues');
  await pagination.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(pagination).toContainText('Page 2 of 2');
  await frontend().click();
  await expect(pagination).toContainText('1–100 of 101 issues');
  await expect(pagination).toContainText('Page 1 of 2');
  await expect(frontend()).toHaveAttribute('aria-pressed', 'true');
  await frontend().click();
  await expect(filters.getByRole('button')).toHaveCount(1);
  await pagination.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(pagination).toContainText('101–101 of 101 issues');
  await urgent().focus();
  await page.keyboard.press('Enter');
  await expect(filters.getByRole('button')).toHaveCount(2);
  await expect(pagination).toContainText('1–1 of 1 issues');
  await expect(rows).toContainText(['Labelled work 1']);
  await page.getByLabel('Filter by status').selectOption({ label: 'done' });
  await expect(page.getByRole('heading', { name: 'No matching issues' })).toBeVisible();
  await page.getByLabel('Filter by status').selectOption('');
  await expect(rows).toHaveCount(1);
  await page.getByRole('textbox', { name: 'Search issues' }).fill('absent');
  await expect(rows).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Search issues' }).fill('');
  await expect(rows).toHaveCount(1);
  await page.getByRole('link', { name: 'Labelled work 1', exact: true }).click();
  await page.getByRole('button', { name: 'Back to issues' }).click();
  await expect(filters.getByRole('button')).toHaveCount(2);
  await expect(rows).toHaveCount(1);
  await filters.getByRole('button', { name: 'Remove label filter urgent', exact: true }).click();
  await expect(pagination).toContainText('1–100 of 101 issues');
  await filters.getByRole('button', { name: 'Remove label filter frontend', exact: true }).click();
  await expect(filters).toHaveCount(0);
  await expect(pagination).toContainText('1–100 of 102 issues');

  await page.getByRole('link', { name: 'Idea view', exact: true }).click();
  await expect(pagination).toContainText('1–100 of 102 issues');
  await frontend().click();
  await expect(pagination).toContainText('1–100 of 101 issues');
  const saved = await (await page.request.get(url + '/api/projects/' + project.projectId + '/views/' + view.viewId)).json();
  expect(saved.filters.labels).toEqual([]);
  await page.getByRole('link', { name: /Labelled work LABEL$/ }).click();
  await expect(filters).toHaveCount(0);
  await expect(pagination).toContainText('1–100 of 102 issues');
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('issue label chips suggest project labels and save edits', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Label editor', key: 'CHIP' } })).json() as Project;
  const other = await (await page.request.post(url + '/api/projects', { data: { title: 'Other labels', key: 'CHIPOTHER' } })).json() as Project;
  const issuesUrl = url + '/api/projects/' + project.projectId + '/issues';
  await page.request.post(url + '/api/projects/' + other.projectId + '/issues', { data: { title: 'Other issue', labels: ['frontend-other'] } });
  await page.request.post(issuesUrl, { data: { title: 'Label source', labels: ['frontend', 'accessibility'], statusId: project.issueStatuses.at(-1)!.statusId } });
  const issue = await (await page.request.post(issuesUrl, { data: { title: 'Edit labels', labels: ['old'] } })).json() as Issue;
  await page.goto(url + '/#/projects/' + project.projectId + '/issues/' + issue.issueKey);
  const input = page.getByRole('combobox', { name: 'Labels', exact: true });
  const options = page.getByRole('listbox', { name: 'Project labels' });
  await input.fill('FRONT');
  await expect(options.getByRole('option')).toHaveText(['frontend']);
  await input.press('Escape');
  await expect(options).toBeHidden();
  await input.press('ArrowDown');
  await input.press('Enter');
  await expect(page.getByRole('button', { name: 'Remove label frontend', exact: true })).toBeVisible();
  await expect(input).toBeFocused();
  await expect(options.getByRole('option')).toHaveText(['accessibility']);
  await options.getByRole('option', { name: 'accessibility', exact: true }).click();
  await expect(input).toBeFocused();
  await page.getByRole('button', { name: 'Remove label old', exact: true }).click();
  await input.fill('new, frontend, new');
  await input.fill('pending');
  await page.locator('.heading-actions').getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('status').getByText('Changes saved')).toBeVisible();
  const saved = await (await page.request.get(url + '/api/issues/' + issue.issueId)).json() as Issue;
  expect(saved.labels).toEqual(['frontend', 'accessibility', 'new', 'pending']);
});

test('saved views: sidebar, persisted filters, shared table and editing/deletion', async ({ page }) => {
  page.on('dialog', dialog => dialog.accept());
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'View project', key: 'VIEW' } })).json() as Project;
  const backlog = project.issueStatuses.find(s => s.title === 'backlog')!.statusId;
  const done = project.issueStatuses.find(s => s.title === 'done')!.statusId;
  const labels = ['frontend', 'urgent'];
  for (const data of [
    { title: 'Matching bug', issueType: 'Bug', labels, statusId: backlog },
    { title: 'Matching task', issueType: 'Task', labels, statusId: done },
    { title: 'Missing label', issueType: 'Bug', labels: ['frontend'] },
    { title: 'Wrong status', issueType: 'Bug', labels },
    { title: 'Wrong type', issueType: 'Story', labels },
  ]) await page.request.post(url + '/api/projects/' + project.projectId + '/issues', { data });
  await page.goto(url + '/#/projects/' + project.projectId);
  const rows = page.locator('.issues-table tbody tr');
  await expect(rows).toHaveCount(5);
  await expect(page.getByText('Everything that needs to happen, in one place.', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Create view under View project', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('View title', { exact: true }).fill('Urgent work');
  await dialog.getByLabel('Labels', { exact: true }).fill('frontend, urgent');
  await dialog.getByRole('checkbox', { name: 'backlog', exact: true }).check();
  await dialog.getByRole('checkbox', { name: 'done', exact: true }).check();
  await dialog.getByRole('checkbox', { name: 'Bug', exact: true }).check();
  await dialog.getByRole('checkbox', { name: 'Task', exact: true }).check();
  await dialog.getByRole('button', { name: 'Create view', exact: true }).click();
  await expect(page).toHaveURL(/\/views\/\d+$/);
  const viewUrl = page.url();
  await expect(page.getByRole('heading', { name: 'Urgent work', exact: true })).toBeVisible();
  await expect(page.getByText('A saved view of View project.', { exact: true })).toBeVisible();
  await expect(page.locator('.project-nav-group').filter({ hasText: 'View project' }).getByRole('link', { name: 'Urgent work', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(rows).toHaveCount(2);
  await expect(rows).toContainText(['Matching bug', 'Matching task']);
  await expect(page.locator('.toolbar-left')).toContainText('1 complete');
  await page.reload();
  await expect(rows).toHaveCount(2);
  await page.getByRole('link', { name: 'Matching bug', exact: true }).click();
  await expect(page).toHaveURL(/\/views\/\d+\/issues\/VIEW-1$/);
  await page.getByRole('button', { name: 'Back to issues' }).click();
  await expect(page).toHaveURL(viewUrl);
  await page.getByRole('textbox', { name: 'Search issues', exact: true }).fill('task');
  await expect(rows).toHaveCount(1);
  await page.getByRole('link', { name: /View project VIEW$/ }).click();
  await expect(rows).toHaveCount(5);
  await expect(page.getByRole('textbox', { name: 'Search issues', exact: true })).toHaveValue('');
  await page.getByRole('link', { name: 'Urgent work', exact: true }).click();
  await expect(rows).toHaveCount(2);
  await page.getByLabel('Status of VIEW-1').selectOption({ label: 'in design' });
  await expect(rows).toHaveCount(1);
  await page.getByRole('button', { name: 'Edit view', exact: true }).click();
  await expect(dialog.getByLabel('Labels', { exact: true })).toHaveValue('frontend, urgent');
  await expect(dialog.getByRole('checkbox', { name: 'backlog', exact: true })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: 'done', exact: true })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: 'Bug', exact: true })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: 'Task', exact: true })).toBeChecked();
  await dialog.getByLabel('View title', { exact: true }).fill('All bugs');
  await dialog.getByLabel('Labels', { exact: true }).fill('');
  await dialog.getByRole('checkbox', { name: 'backlog', exact: true }).uncheck();
  await dialog.getByRole('checkbox', { name: 'done', exact: true }).uncheck();
  await dialog.getByRole('checkbox', { name: 'Task', exact: true }).uncheck();
  await dialog.getByRole('button', { name: 'Save view', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All bugs', exact: true })).toBeVisible();
  await expect(rows).toHaveCount(3);
  await page.reload();
  await expect(rows).toHaveCount(3);
  await page.getByRole('button', { name: 'Edit view', exact: true }).click();
  await dialog.getByRole('button', { name: 'Permanently delete view', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'View project', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'All bugs', exact: true })).toHaveCount(0);
  await expect(rows).toHaveCount(5);
  await page.goto(viewUrl);
  await expect(page.getByRole('heading', { name: 'View not found', exact: true })).toBeVisible();
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('duplicating a view copies saved filters and leaves the original independent', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Duplicate views', key: 'COPY' } })).json() as Project;
  const endpoint = url + '/api/projects/' + project.projectId + '/views';
  const filters = { labels: ['frontend', 'urgent'], statusIds: [project.issueStatuses[0]!.statusId], issueTypes: ['Bug', 'Task'] };
  const source = await (await page.request.post(endpoint, { data: { title: 'Urgent work', filters } })).json();
  await page.request.post(url + '/api/projects/' + project.projectId + '/issues', { data: { title: 'Matching bug', labels: filters.labels, issueType: 'Bug' } });
  await page.goto(url + '/#/projects/' + project.projectId + '/views/' + source.viewId);
  const dialog = page.getByRole('dialog', { name: 'Duplicate view', exact: true });
  await page.getByRole('button', { name: 'Duplicate view', exact: true }).click();
  await expect(dialog.getByLabel('View title', { exact: true })).toHaveValue('Copy of Urgent work');
  await expect(dialog.getByLabel('Labels', { exact: true })).toHaveValue('frontend, urgent');
  await expect(dialog.getByRole('checkbox', { name: 'idea', exact: true })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: 'done', exact: true })).not.toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: 'Bug', exact: true })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: 'Task', exact: true })).toBeChecked();
  await expect(dialog.getByRole('button', { name: 'Permanently delete view', exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await (await page.request.get(endpoint)).json()).toHaveLength(1);
  await page.getByRole('button', { name: 'Duplicate view', exact: true }).click();
  await dialog.getByRole('button', { name: 'Create view', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Copy of Urgent work', exact: true })).toBeVisible();
  const copyUrl = page.url();
  expect(copyUrl).not.toBe(url + '/#/projects/' + project.projectId + '/views/' + source.viewId);
  await expect(page.getByRole('link', { name: 'Copy of Urgent work', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.issues-table tbody tr')).toHaveCount(1);
  await page.reload();
  await page.getByRole('button', { name: 'Edit view', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit view', exact: true });
  await editor.getByLabel('View title', { exact: true }).fill('Independent copy');
  await editor.getByLabel('Labels', { exact: true }).fill('different');
  await editor.getByRole('button', { name: 'Save view', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Independent copy', exact: true })).toBeVisible();
  await expect(page.locator('.issues-table tbody tr')).toHaveCount(0);
  expect(await (await page.request.get(endpoint + '/' + source.viewId)).json()).toEqual(source);
  await page.getByRole('link', { name: 'Urgent work', exact: true }).click();
  await expect(page.locator('.issues-table tbody tr')).toHaveCount(1);
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('issue links: cross-project navigation, symmetric display, and unlinking', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Linked work', key: 'LINK' } })).json() as Project;
  const other = await (await page.request.post(url + '/api/projects', { data: { title: 'Related work', key: 'REL' } })).json() as Project;
  const a = await (await page.request.post(url + '/api/projects/' + project.projectId + '/issues', { data: { title: 'First linked issue' } })).json() as Issue;
  const b = await (await page.request.post(url + '/api/projects/' + other.projectId + '/issues', { data: { title: 'Other project issue' } })).json() as Issue;
  await page.goto(url + '/#/projects/' + project.projectId + '/issues/' + a.issueKey);
  await expect(page.getByText('No linked issues.', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('Unsaved notes');
  await page.getByRole('textbox', { name: 'Issue to link', exact: true }).fill(b.issueKey.toLowerCase());
  await page.getByRole('button', { name: 'Link issue', exact: true }).click();
  await expect(page.getByRole('link', { name: b.issueKey + ' — ' + b.title, exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Notes', exact: true })).toHaveValue('Unsaved notes');
  await page.locator('.save-bar').getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page).toHaveURL(url + '/#/projects/' + project.projectId);
  await page.getByRole('link', { name: a.issueKey, exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Notes', exact: true })).toHaveValue('Unsaved notes');
  await page.getByRole('link', { name: b.issueKey + ' — ' + b.title, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(b.issueKey + '$'));
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(b.title);
  await expect(page.getByRole('link', { name: a.issueKey + ' — ' + a.title, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Unlink ' + a.issueKey, exact: true }).click();
  await expect(page.getByText('No linked issues.', { exact: true })).toBeVisible();
  await page.goto(url + '/#/projects/' + project.projectId + '/issues/' + a.issueKey);
  await expect(page.getByText('No linked issues.', { exact: true })).toBeVisible();
  await page.request.delete(url + '/api/projects/' + other.projectId);
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('issue comments: add, edit own, delete any, and keep unsaved issue edits', async ({ page }) => {
  page.on('dialog', dialog => dialog.accept());
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Commented work', key: 'COM' } })).json() as Project;
  const issue = await (await page.request.post(url + '/api/projects/' + project.projectId + '/issues', { data: { title: 'Discuss me' } })).json() as Issue;
  await pool.query("INSERT INTO issue_comments(issue_id, author, body) VALUES ($1, 'bob', 'Comment from **bob**')", [issue.issueId]);
  await page.goto(url + '/#/projects/' + project.projectId + '/issues/' + issue.issueKey);
  const comments = page.getByRole('region', { name: /Comments/ });
  const bobComment = comments.getByRole('listitem', { name: 'Comment by bob' });
  await expect(bobComment.locator('.markdown')).toHaveText('Comment from bob');
  await expect(bobComment.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('Unsaved notes');
  await comments.getByRole('textbox', { name: 'New comment' }).fill('My *first* comment');
  await page.keyboard.press('Control+Enter');
  const aliceComment = comments.getByRole('listitem', { name: 'Comment by alice' });
  await expect(aliceComment.locator('em', { hasText: 'first' })).toBeVisible();
  await expect(comments.getByRole('textbox', { name: 'New comment' })).toHaveValue('');
  await aliceComment.getByRole('button', { name: 'Edit', exact: true }).click();
  await aliceComment.getByRole('textbox', { name: 'Edit comment' }).press('Escape');
  await expect(aliceComment.getByRole('textbox', { name: 'Edit comment' })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(issue.title);
  await aliceComment.getByRole('button', { name: 'Edit', exact: true }).click();
  await aliceComment.getByRole('textbox', { name: 'Edit comment' }).fill('Edited comment');
  await aliceComment.getByRole('button', { name: 'Save comment', exact: true }).click();
  await expect(aliceComment).toContainText('Edited comment');
  await expect(aliceComment).toContainText('(edited)');
  await bobComment.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(bobComment).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Notes', exact: true })).toHaveValue('Unsaved notes');
  await page.reload();
  await expect(comments.getByRole('listitem')).toHaveCount(1);
  await expect(comments.getByRole('listitem', { name: 'Comment by alice' })).toContainText('Edited comment');
  await page.request.delete(url + '/api/projects/' + project.projectId);
});

test('pasted images upload as attachments and render in Notes and comments', async ({ page }) => {
  await page.request.post(url + '/api/auth/login', { data: { username: 'alice', password: 'alice-password' } });
  const project = await (await page.request.post(url + '/api/projects', { data: { title: 'Pasted images', key: 'PST' } })).json() as Project;
  const issue = await (await page.request.post(url + '/api/projects/' + project.projectId + '/issues', { data: { title: 'Paste here' } })).json() as Issue;
  await page.goto(url + '/#/projects/' + project.projectId + '/issues/' + issue.issueKey);
  const paste = (textbox: ReturnType<typeof page.getByRole>) => textbox.evaluate(async element => {
    const canvas = document.createElement('canvas'); canvas.width = 40; canvas.height = 20;
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png'));
    const data = new DataTransfer(); data.items.add(new File([blob], 'image.png', { type: 'image/png' }));
    (element as HTMLTextAreaElement).focus();
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  const imageMarkdown = /!\[pasted-image-[\d-]+\.png\]\(\/api\/attachments\/\d+\)/;
  const notes = page.getByRole('textbox', { name: 'Notes', exact: true });
  await notes.fill('See: ');
  await paste(notes);
  await expect(notes).toHaveValue(new RegExp('^See: ' + imageMarkdown.source + '$'));
  await expect(page.locator('.attachment-list li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Preview Notes', exact: true }).click();
  const notesImage = page.locator('.markdown-field .markdown img');
  await expect.poll(() => notesImage.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBe(40);

  const comments = page.getByRole('region', { name: /Comments/ });
  const newComment = comments.getByRole('textbox', { name: 'New comment' });
  await paste(newComment);
  await expect(newComment).toHaveValue(new RegExp('^' + imageMarkdown.source + '$'));
  await comments.getByRole('button', { name: 'Add comment', exact: true }).click();
  const commentImage = comments.getByRole('listitem', { name: 'Comment by alice' }).getByRole('img');
  await expect.poll(() => commentImage.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBe(40);
  await expect(page.locator('.attachment-list li')).toHaveCount(2);
  await page.request.delete(url + '/api/projects/' + project.projectId);
});
