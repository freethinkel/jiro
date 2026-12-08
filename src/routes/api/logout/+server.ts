import { json } from '@sveltejs/kit';
import { drop } from '#lib/server/session.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ cookies }) => {
	drop(cookies);
	return json({});
};
