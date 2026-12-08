import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	JIRO_READONLY: {
		description: 'Set (1) to make the Jira proxy refuse every write: for developing against a real Jira',
		schema: (v) => v === '1' || v === 'true'
	}
});
