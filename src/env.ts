import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	JIRO_READONLY: {
		description: 'Set (1) to make the Jira proxy refuse every write: for developing against a real Jira',
		schema: (v) => v === '1' || v === 'true'
	},
	JIRO_SECRET: {
		description: 'Seals the cookies that hold the Jira and GitLab tokens (AES-GCM). Unset: kept as they are. Changing it signs everyone out',
		schema: (v) => v || undefined
	}
});
