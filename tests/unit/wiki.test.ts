// bun test: Server/DC's wiki markup read as HTML, escaped
import { expect, test } from 'bun:test';
import { wiki } from '#lib/shared/jira/wiki.ts';

test('wiki: blocks, nested lists, inline marks, links, escaping', () => {
	expect(wiki('h1. Where?\nCustomer *Admin* UI → _Billing_\n\nnext')).toBe('<h1>Where?</h1><p>Customer <strong>Admin</strong> UI → <em>Billing</em></p><p>next</p>');
	expect(wiki('* a\n** b\n* c\n# d')).toBe('<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul><ol><li>d</li></ol>');
	expect(wiki('{code:js}\nif (a < b) *x*\n{code}')).toBe('<pre><code>if (a &lt; b) *x*</code></pre>');
	expect(wiki('see [docs|https://x.io/a?b=1&c] and {{f()}}')).toBe('<p>see <a href="https://x.io/a?b=1&amp;c" target="_blank" rel="noreferrer">docs</a> and <code>f()</code></p>');
	expect(wiki('[x|javascript:alert(1)] <img src=x>')).toBe('<p>[x|javascript:alert(1)] &lt;img src=x&gt;</p>');
	expect(wiki('||A||B||\n|1|2|')).toBe('<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>');
	expect(wiki('a-b-c and 2*3*4')).toBe('<p>a-b-c and 2*3*4</p>'); // marks need a space or the edge around them
	expect(wiki('----')).toBe('<hr>');
});
