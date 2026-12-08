// The app's main paths in a browser, against the fake Jira of jira.ts: nothing here reaches a real one.
import { expect, test, type Page } from '@playwright/test';
import { fakeJira, signIn } from './jira.ts';

const row = (page: Page, key: string) => page.locator(`main [data-key="${key}"]`);
const picker = (page: Page) => page.locator('[role=dialog]').filter({ has: page.locator('[role=listbox]') });
const detail = (page: Page) => page.locator('aside');

test('sign in, then the list from Jira', async ({ page }) => {
	await fakeJira(page);
	await signIn(page);
	await expect(row(page, 'DEMO-1')).toContainText('Login button does nothing');
	await expect(page.getByRole('button', { name: /To do 2/ })).toBeVisible();
	await expect(page.getByRole('button', { name: /In progress 2/ })).toBeVisible();
	// Done is folded
	await expect(row(page, 'DEMO-5')).toHaveCount(0);
});

test('list and board, Display grouping, Filter', async ({ page }) => {
	await fakeJira(page);
	await signIn(page);
	await row(page, 'DEMO-1').waitFor();

	await page.keyboard.press('g');
	await page.keyboard.press('b');
	await expect(page.locator('section[aria-label="In Development"] [data-key]')).toHaveCount(2);
	await page.keyboard.press('g');
	await page.keyboard.press('l');
	await expect(page.locator('section[aria-label="In Development"]')).toHaveCount(0);

	await page.getByRole('button', { name: 'Display' }).click();
	await page.getByLabel('Grouping').selectOption('assignee');
	await expect(page.getByRole('button', { name: /Egor Tester 3/ })).toBeVisible();
	await page.getByLabel('Grouping').selectOption('cat');
	await page.keyboard.press('Escape');

	await page.getByRole('button', { name: 'Filter' }).click();
	await picker(page).getByRole('option', { name: /In Development/ }).click();
	await expect(page.locator('main [data-key]')).toHaveCount(2);
	await picker(page).getByRole('option', { name: /Everyone, no filter/ }).click();
	await expect(row(page, 'DEMO-1')).toBeVisible();
});

test('an issue in full: text, properties, activity; Esc goes back', async ({ page }) => {
	await fakeJira(page);
	await signIn(page);
	await row(page, 'DEMO-1').click();
	await expect(page).toHaveURL(/\/mine\/DEMO-1$/);
	await expect(detail(page).locator('textarea').first()).toHaveValue('Login button does nothing');
	await expect(detail(page).locator('.tiptap').first()).toContainText('Steps to reproduce');
	// a custom field, shown with no name known to the app
	await expect(detail(page).locator('dl')).toContainText('Team');
	await expect(detail(page).locator('dl')).toContainText('Lyra');
	await expect(detail(page)).toContainText('Looks good to me');
	await expect(detail(page)).toContainText('changed Status Backlog → Open');
	await page.keyboard.press('Escape');
	await expect(page).toHaveURL(/\/mine$/);
});

test('J/K and Enter in the list, J on an issue; Space looks', async ({ page }) => {
	await fakeJira(page);
	await signIn(page);
	await row(page, 'DEMO-1').waitFor();
	await page.keyboard.press('j');
	await page.keyboard.press('j');
	await page.keyboard.press(' ');
	await expect(detail(page)).toContainText('DEMO-2');
	await expect(page).not.toHaveURL(/DEMO/); // a look, not an opening
	await page.keyboard.press(' ');
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/mine\/DEMO-2$/);
	await page.keyboard.press('j');
	await expect(page).toHaveURL(/\/mine\/DEMO-3$/);
	await page.keyboard.press('k');
	await expect(page).toHaveURL(/\/mine\/DEMO-2$/);
});

test('⌘K finds an issue by its text and opens it', async ({ page }) => {
	await fakeJira(page);
	await signIn(page);
	await row(page, 'DEMO-1').waitFor();
	await page.keyboard.press('Control+k');
	await page.getByPlaceholder('Search issues, views, actions…').fill('dark theme');
	await page.getByRole('option', { name: /Dark theme flickers/ }).click();
	await expect(page).toHaveURL(/\/mine\/DEMO-3$/);
});

test('status: S moves the issue; Jira’s refusal puts it back and says why', async ({ page }) => {
	const jira = await fakeJira(page);
	await signIn(page);
	await row(page, 'DEMO-1').click();
	const status = detail(page).locator('[data-status-button]');
	await expect(status).toContainText('Open');

	await page.keyboard.press('s');
	await picker(page).getByRole('option', { name: /In Development/ }).click();
	await expect(status).toContainText('In Development');
	await expect.poll(() => jira.writes.map((w) => `${w.method} ${w.path}`)).toEqual(['POST api/2/issue/DEMO-1/transitions']);

	jira.refuse = { status: 400, body: { errorMessages: ['Needs a resolution'] } };
	await status.click();
	await picker(page).getByRole('option', { name: /Done/ }).click();
	await expect(page.getByRole('alert')).toContainText('Needs a resolution');
	await expect(status).toContainText('In Development');
});

test('properties: A assigns; the read-only proxy’s 403 puts the value back with its message', async ({ page }) => {
	const jira = await fakeJira(page);
	await signIn(page);
	await row(page, 'DEMO-1').click();
	const assignee = detail(page).locator('[data-edit="assignee"]');
	await expect(assignee).toContainText('Egor Tester');

	await page.keyboard.press('a');
	await picker(page).getByRole('option', { name: /Ann Lee/ }).click();
	await expect(assignee).toContainText('Ann Lee');
	await expect.poll(() => jira.writes.at(-1)?.body).toEqual({ fields: { assignee: { accountId: 'ann' } } });

	// a field the app knows only by its schema
	await detail(page).locator('[data-edit="customfield_1"]').click();
	await picker(page).getByRole('option', { name: /Orion/ }).click();
	await expect(detail(page).locator('[data-edit="customfield_1"]')).toHaveText('Orion');
	await expect.poll(() => jira.writes.at(-1)?.body).toEqual({ fields: { customfield_1: { id: '11' } } });

	jira.refuse = { status: 403, body: { error: 'Read-only (JIRO_READONLY): nothing was sent to Jira' } };
	await page.keyboard.press('p');
	await picker(page).getByRole('option', { name: /High/ }).click();
	await expect(page.getByRole('alert')).toContainText('Read-only (JIRO_READONLY)');
	await expect(detail(page).locator('[data-edit="priority"]')).toHaveText('Normal');
});

test('a comment shows at once and reaches Jira as ADF', async ({ page }) => {
	const jira = await fakeJira(page);
	await signIn(page);
	await row(page, 'DEMO-2').click();
	const composer = detail(page).locator('form .tiptap');
	await composer.click();
	await page.keyboard.type('Fixed in the next build');
	await detail(page).getByRole('button', { name: 'Comment' }).click();
	await expect(detail(page).locator('article')).toContainText('Fixed in the next build');
	await expect.poll(() => jira.writes.at(-1)).toMatchObject({
		path: 'api/3/issue/DEMO-2/comment',
		body: { body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Fixed in the next build' }] }] } }
	});
});

test('C creates an issue and opens it', async ({ page }) => {
	const jira = await fakeJira(page);
	await signIn(page);
	await row(page, 'DEMO-1').waitFor();
	await page.keyboard.press('c');
	const form = page.getByRole('dialog', { name: 'New issue' });
	await expect(form.getByLabel('Type')).toHaveValue('100');
	await form.getByLabel('Title').fill('Typo on the pricing page');
	await form.locator('.tiptap').click();
	await page.keyboard.type('The word is “recieve”');
	await form.getByRole('button', { name: 'Create issue' }).click();
	await expect(page).toHaveURL(/\/mine\/DEMO-6$/);
	await expect(detail(page).locator('textarea').first()).toHaveValue('Typo on the pricing page');
	expect(jira.writes.at(-1)).toMatchObject({ method: 'POST', path: 'api/3/issue', body: { fields: { project: { key: 'DEMO' }, issuetype: { id: '100' }, summary: 'Typo on the pricing page' } } });
});

test('offline: a change waits, shown as unsent, and goes when Jira is back', async ({ page }) => {
	const jira = await fakeJira(page);
	await signIn(page);
	await row(page, 'DEMO-1').click();
	// editable once Jira's edit screen is known
	await detail(page).locator('[data-edit="priority"]').waitFor();
	jira.offline = true;
	await page.keyboard.press('p');
	await picker(page).getByRole('option', { name: /High/ }).click();
	await expect(detail(page).locator('[data-edit="priority"]')).toHaveText('High');
	await page.keyboard.press('Escape');
	const unsent = page.getByRole('button', { name: '1 unsent' });
	await expect(unsent).toBeVisible();
	expect(jira.writes).toEqual([]);

	jira.offline = false;
	await unsent.click();
	await expect(unsent).toHaveCount(0);
	expect(jira.writes.at(-1)?.body).toEqual({ fields: { priority: { id: '1' } } });
	await page.reload();
	await expect(row(page, 'DEMO-1')).toBeVisible();
});
