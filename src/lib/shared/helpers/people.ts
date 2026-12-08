import type { Issue, User } from '#lib/shared/jira/api.ts';

/** The id an unassigned issue is filtered by. */
export const UNASSIGNED = '-';

export type Person = { id: string; user: User | null; count: number };

/** The assignees among `issues` with how many each has: me first, then by count, unassigned last. */
export function people(issues: Issue[], meId?: string): Person[] {
	const by = new Map<string, Person>();
	for (const i of issues) {
		const id = i.assignee?.id ?? UNASSIGNED;
		const p = by.get(id) ?? { id, user: i.assignee, count: 0 };
		p.count++;
		by.set(id, p);
	}
	const rank = (p: Person) => (p.id === meId ? -1 : p.id === UNASSIGNED ? 1 : 0);
	return [...by.values()].sort((a, b) => rank(a) - rank(b) || b.count - a.count);
}
