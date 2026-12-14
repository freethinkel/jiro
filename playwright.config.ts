import { defineConfig, devices } from '@playwright/test';

// The app in a real browser against a fake Jira (e2e/jira.ts answers /api/login and /api/jira/** in the browser), so a
// run never reaches a real one: the test browser has no session, and the proxy would refuse it anyway.
// A run builds the app and serves the build on its own port: no dev server's lock or hot reloads in its way. To test
// what a dev server already up serves, point the run at it (E2E_PORT=5173 bun run test:e2e)
const port = process.env.E2E_PORT ?? '5198';

export default defineConfig({
	testDir: 'tests/e2e',
	testMatch: /\.e2e\.ts$/,
	fullyParallel: true,
	reporter: 'list',
	use: {
		baseURL: `http://localhost:${port}`,
		// the service worker would answer requests before the fake Jira sees them
		serviceWorkers: 'block',
		trace: 'retain-on-failure'
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
	webServer: { command: `bun run build && bun run preview --port ${port} --strictPort`, url: `http://localhost:${port}/login`, reuseExistingServer: true, timeout: 180_000 }
});
