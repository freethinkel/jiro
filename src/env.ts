import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	JIRO_READONLY: {
		description: 'Set (1) to make the Jira proxy refuse every write: for developing against a real Jira',
		schema: (v) => v === '1' || v === 'true'
	},
	JIRO_HOSTS: {
		description: 'The hosts the proxies may call, comma-separated, by name or as *.domain. Unset: *.atlassian.net,gitlab.com. Add a Server/DC Jira or a GitLab of your own',
		schema: (v) => v || undefined
	},
	JIRO_SECRET: {
		description: 'Seals the cookies that hold the Jira and GitLab tokens (AES-GCM). Unset: kept as they are. Changing it signs everyone out',
		schema: (v) => v || undefined
	}
});
