// What goes with a bug report: nothing of Jira's data, only what tells one failure from another.
import { version } from '$app/env';
import { error, me, offline } from '#lib/modules/session/model/session.model.ts';
import { queue } from '#lib/modules/issue/model/queue.model.ts';

/** Where problems are reported. */
export const ISSUES = 'https://github.com/freethinkel/jiro/issues';

// the last errors nothing caught, newest last
const uncaught: string[] = [];
function keep(e: unknown) {
	uncaught.push(String((e as Error)?.stack ?? e).slice(0, 400));
	uncaught.splice(0, uncaught.length - 5);
}
if (typeof window !== 'undefined') {
	addEventListener('error', (e) => keep(e.error ?? e.message));
	addEventListener('unhandledrejection', (e) => keep(e.reason));
}

/** The build, the kind of Jira, what last went wrong and the browser, as text for a bug report. */
export const diagnostics = () =>
	[
		// the build's time is its version: a deploy is a commit of about then
		`Jiro built ${isNaN(Number(version)) ? version : new Date(Number(version)).toISOString()}`,
		`Jira: ${me.get()?.kind ?? 'signed out'}${offline.get() ? ', not answering' : ''}`,
		`Unsent changes: ${queue.get().length}`,
		`Last sync error: ${error.get() || 'none'}`,
		`Uncaught errors: ${uncaught.length ? `\n${uncaught.join('\n')}` : 'none'}`,
		navigator.userAgent
	].join('\n');
