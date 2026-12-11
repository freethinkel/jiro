// ponytail: the two Node modules guard.ts uses, by hand; add @types/node (and "node" to tsconfig's types) and delete
// this when the server needs more of Node
declare module 'node:dns/promises' {
	export function lookup(host: string, options: { all: true }): Promise<Array<{ address: string; family: number }>>;
}
declare module 'node:net' {
	export class BlockList {
		addSubnet(address: string, prefix: number, type?: 'ipv4' | 'ipv6'): void;
		check(address: string, type?: 'ipv4' | 'ipv6'): boolean;
	}
	export function isIP(input: string): number;
}
