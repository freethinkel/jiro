import { json } from '@sveltejs/kit';
import { drop } from '#lib/server/session.ts';
import type { RequestHandler } from './$types';

/** Signs out of one site: { site }. */
export const POST: RequestHandler = async ({ request, cookies }) => {
	const { site } = (await request.json().catch(() => ({}))) as { site?: string };
	if (site) await drop(cookies, site);
	return json({});
};
