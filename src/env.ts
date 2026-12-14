import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	JIRO_READONLY: {
		description: 'Set (1) to make the Jira proxy refuse every write: for developing against a real Jira',
		schema: (v) => v === '1' || v === 'true'
	},
	JIRO_DEMO: {
		description: 'Set (1) to answer from a made-up Jira (src/lib/server/demo.ts) instead of a real one: any login signs in, nothing leaves the server. For showing Jiro',
		schema: (v) => v === '1' || v === 'true'
	},
	JIRO_HOSTS: {
		description: 'Only these hosts for the proxies, comma-separated, by name or as *.domain. Unset: any host outside the server\'s own network',
		schema: (v) => v || undefined
	},
	JIRO_SECRET: {
		description: 'Seals the cookies that hold the Jira and GitLab tokens (AES-GCM). Unset: kept as they are. Changing it signs everyone out',
		schema: (v) => v || undefined
	}
});
