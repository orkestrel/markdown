import type { MarkdownDocument, MarkdownNode } from '@src/core'
import { isFabricatedNode, isFabricatedTable, narrowFixture } from '../../setup.js'
import {
	MARKDOWN_ATTRIBUTES,
	MARKDOWN_ELEMENTS,
	htmlToMarkdown,
	markdownToHTML,
	parseMarkdown,
	renderMarkdown,
	renderMarkdownHTML,
} from '@src/core'
import {
	HTML,
	MAX_DEPTH,
	SAFE_ATTRIBUTES,
	SAFE_ELEMENTS,
	parseDocument,
	renderHTML as renderHTMLDocument,
} from '@orkestrel/html'
import {
	COST_RATIO_LIMIT,
	PARITY_PAGES,
	PARITY_SOURCES,
	PARITY_TRIGGERS,
	RAW_LOADS,
	RAW_THREATS,
	buildDeepEmphasisInput,
	buildDeepListInput,
	buildListChain,
	buildPagePairs,
	buildQuoteChain,
	buildRawSources,
	buildSourcePairs,
	describeElements,
	describeRawTags,
	firstBlock,
	measureCostRatio,
	projectHTML,
	tripMarkdown,
} from '../../setup'
import { describe, expect, expectTypeOf, it } from 'vitest'

// The class-driving compiler surface: renderMarkdownHTML composes helpers.ts's pure
// markdownToHTML projection with @orkestrel/html's HTML sanitizer and serializer.
// helpers.test.ts covers the pure projection itself; this suite covers the composed
// pipeline - structure, escaping and sanitization, the URL floor, and the depth cap.

describe('renderMarkdownHTML — structure', () => {
	it('renders headings, paragraphs, emphasis, code, and links to HTML', () => {
		const html = renderMarkdownHTML(parseMarkdown('# Hi\n\nA **bold** `x` [link](https://x.dev).'))
		expect(html).toContain('<h1>Hi</h1>')
		expect(html).toContain('<strong>bold</strong>')
		expect(html).toContain('<code>x</code>')
		expect(html).toContain('<a href="https://x.dev">link</a>')
	})

	it('renders a list to <ul>/<ol> with <li> items', () => {
		expect(renderMarkdownHTML(parseMarkdown('- a\n- b'))).toBe('<ul><li>a</li><li>b</li></ul>')
		expect(renderMarkdownHTML(parseMarkdown('2. a\n3. b'))).toBe(
			'<ol start="2"><li>a</li><li>b</li></ol>',
		)
	})

	it('renders a GFM table with thead/tbody and per-column alignment', () => {
		const html = renderMarkdownHTML(parseMarkdown('| a | b |\n| :- | -: |\n| 1 | 2 |'))
		expect(html).toContain('<table>')
		expect(html).toContain('<thead>')
		expect(html).toContain('<tbody>')
		expect(html).toContain('<th align="left">a</th>')
		expect(html).toContain('<td align="right">2</td>')
	})

	it('renders a fenced code block as <pre><code class="language-…">', () => {
		const html = renderMarkdownHTML(parseMarkdown('```ts\nconst x = 1\n```'))
		expect(html).toContain('<pre><code class="language-ts">const x = 1</code></pre>')
	})

	it('renders a thematic break as <hr> and a blockquote as <blockquote>', () => {
		expect(renderMarkdownHTML(parseMarkdown('---'))).toBe('<hr>')
		expect(renderMarkdownHTML(parseMarkdown('> hi'))).toBe('<blockquote><p>hi</p></blockquote>')
	})

	it('renders an inline node tree to an escaped HTML fragment', () => {
		const fragment = parseMarkdown('a **b** `<c>`')
			.children.flatMap((block) => (block.element === 'paragraph' ? block.children : []))
			.map((node) => renderMarkdownHTML(node))
			.join('')
		expect(fragment).toBe('a <strong>b</strong> <code>&lt;c&gt;</code>')
	})

	it('renders a document node in canonical compact form', () => {
		const html = renderMarkdownHTML({
			element: 'document',
			children: [
				{ element: 'rule' },
				{ element: 'paragraph', children: [{ element: 'text', value: 'x' }] },
			],
		})
		expect(html).toBe('<hr><p>x</p>')
	})

	it('renders exact HTML for a small composite inline snapshot', () => {
		expect(renderMarkdownHTML(parseMarkdown('# Hi\n\n_em_ and `code`.'))).toBe(
			'<h1>Hi</h1><p><em>em</em> and <code>code</code>.</p>',
		)
	})
})

describe('renderMarkdownHTML — escaping & sanitization (no XSS)', () => {
	it('escapes < > & in HTML text while leaving quotes and apostrophes literal', () => {
		expect(renderMarkdownHTML(parseMarkdown(`a <script>alert("x" & 'y')</script> tag`))).toBe(
			`<p>a &lt;script&gt;alert("x" &amp; 'y')&lt;/script&gt; tag</p>`,
		)
	})

	it('escapes HTML inside code blocks and inline code', () => {
		expect(renderMarkdownHTML(parseMarkdown('```\n<b>&</b>\n```'))).toContain(
			'&lt;b&gt;&amp;&lt;/b&gt;',
		)
		expect(renderMarkdownHTML(parseMarkdown('`<i>`'))).toContain('<code>&lt;i&gt;</code>')
	})
})

describe('renderMarkdownHTML — task items', () => {
	it.each([
		['- [ ] a', '<ul><li><input type="checkbox" disabled> a</li></ul>'],
		['1. [X] *a*', '<ol><li><input type="checkbox" checked disabled> <em>a</em></li></ol>'],
		[
			'- [x] a\n\n  b',
			'<ul><li><p><input type="checkbox" checked disabled> a</p><p>b</p></li></ul>',
		],
	])('writes the box of %j', (source, html) => {
		expect(renderMarkdownHTML(parseMarkdown(source))).toBe(html)
	})

	it.each([
		'a <input type="text" autofocus> b',
		'<form action="/a"><input type=checkbox>\n</form>',
	])('keeps the raw HTML of %j as text', (source) => {
		const html = renderMarkdownHTML(parseMarkdown(source))
		expect(html).toContain('&lt;input type=')
		expect(html).not.toMatch(/<(?:input|form)/)
	})

	it('writes a raw checkbox as a real one, disabled', () => {
		expect(renderMarkdownHTML(parseMarkdown('<input type=checkbox onclick=a() checked>'))).toBe(
			'<input type="checkbox" checked disabled>',
		)
	})
})

describe('renderMarkdownHTML — titles and definitions', () => {
	it('writes the title attribute of a link and an image', () => {
		expect(renderMarkdownHTML(parseMarkdown('[a](/b "c \\"d\\"") ![e](/f (g))'))).toBe(
			'<p><a href="/b" title="c &quot;d&quot;">a</a> <img src="/f" alt="e" title="g"></p>',
		)
	})

	it.each([
		['[t](</my file.png>)', '<p><a href="/my%20file.png">t</a></p>'],
		['![t](</my file.png>)', '<p><img src="/my%20file.png" alt="t"></p>'],
	])('keeps the space in the address of %s', (input, html) => {
		expect(renderMarkdownHTML(parseMarkdown(input))).toBe(html)
	})

	it('writes nothing for a definition', () => {
		expect(renderMarkdownHTML(parseMarkdown('[a]: /b "c"'))).toBe('')
		expect(renderMarkdownHTML(parseMarkdown('- [a]: /b\n  x'))).toBe('<ul><li>x</li></ul>')
	})
})

describe('renderMarkdownHTML — @orkestrel/html URL-floor composition', () => {
	it('refuses a tab-spliced javascript scheme', () => {
		expect(renderMarkdownHTML(parseMarkdown('[x](java&#9;script:alert(1))'))).toBe(
			'<p><a>x</a></p>',
		)
	})

	it('preserves a mixed-case allowed HTTPS scheme', () => {
		expect(renderMarkdownHTML(parseMarkdown('[x](HtTpS://ok.dev)'))).toBe(
			'<p><a href="HtTpS://ok.dev">x</a></p>',
		)
	})

	it('refuses a protocol-relative double slash', () => {
		expect(renderMarkdownHTML(parseMarkdown('[x](//evil.dev)'))).toBe('<p><a>x</a></p>')
	})

	it('retains a single leading backslash', () => {
		expect(renderMarkdownHTML(parseMarkdown('[x](\\evil.dev)'))).toBe(
			'<p><a href="\\evil.dev">x</a></p>',
		)
	})

	it('retains an anchor', () => {
		expect(renderMarkdownHTML(parseMarkdown('[x](#anchor)'))).toBe('<p><a href="#anchor">x</a></p>')
	})

	it('refuses an unlisted scheme through the allowlist composition', () => {
		expect(renderMarkdownHTML(parseMarkdown('[x](ftp://host)'))).toBe('<p><a>x</a></p>')
	})

	it('refuses a decimal-entity-obfuscated javascript scheme after decoding', () => {
		expect(renderMarkdownHTML(parseMarkdown('[x](&#106;avascript:x)'))).toBe('<p><a>x</a></p>')
	})

	it('normalizes an entity-obfuscated allowed scheme', () => {
		expect(renderMarkdownHTML(parseMarkdown('[x](https&colon;&sol;&sol;ok.dev)'))).toBe(
			'<p><a href="https://ok.dev">x</a></p>',
		)
	})

	it('encodes an ampersand in a retained query exactly once', () => {
		expect(renderMarkdownHTML(parseMarkdown('[x](?a=1&b=2)'))).toBe(
			'<p><a href="?a=1&amp;b=2">x</a></p>',
		)
	})

	it('exposes no sanitizer options and hard-refuses hostile link and image schemes', () => {
		expectTypeOf(renderMarkdownHTML).parameters.toEqualTypeOf<[node: MarkdownNode]>()
		expect(renderMarkdownHTML.length).toBe(1)
		expect(renderMarkdownHTML(parseMarkdown('[x](javascript:unit) ![alt](data:unit)'))).toBe(
			'<p><a>x</a> <img alt="alt"></p>',
		)
	})

	it('sanitizes every hostile destination in a hand-built markdown document', () => {
		const hostile: MarkdownDocument = {
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{
							element: 'link',
							href: 'javascript:alert(1)',
							children: [{ element: 'text', value: 'link' }],
						},
						{ element: 'text', value: ' ' },
						{
							element: 'image',
							src: 'da\u0000ta:text/html,alert(1)',
							children: [{ element: 'text', value: 'image' }],
						},
						{ element: 'text', value: ' ' },
						{
							element: 'link',
							href: '&#106;avascript:alert(2)',
							children: [{ element: 'text', value: 'entity' }],
						},
					],
				},
			],
		}

		expect(renderMarkdownHTML(hostile)).toBe('<p><a>link</a> <img alt="image"> <a>entity</a></p>')
	})
})

describe('renderMarkdownHTML — composed elements', () => {
	it('keeps and sanitizes a safe image source', () => {
		expect(renderMarkdownHTML(parseMarkdown('![a **bold**](https://x.dev/a?x=1&y=2)'))).toBe(
			'<p><img src="https://x.dev/a?x=1&amp;y=2" alt="a bold"></p>',
		)
	})

	it('refuses a hostile image source while preserving plain-text alt content', () => {
		expect(renderMarkdownHTML(parseMarkdown('![a **bold**](javascript:alert(1))'))).toBe(
			'<p><img alt="a bold"></p>',
		)
	})

	it('renders a hard break as a void br element', () => {
		expect(renderMarkdownHTML(parseMarkdown('a  \nb'))).toBe('<p>a<br>b</p>')
	})

	it('renders table alignment on header and body cells and omits it for a null column', () => {
		expect(
			renderMarkdownHTML(parseMarkdown('| a | b | c |\n| :--- | ---: | --- |\n| 1 | 2 | 3 |')),
		).toBe(
			'<table><thead><tr><th align="left">a</th><th align="right">b</th><th>c</th></tr></thead><tbody><tr><td align="left">1</td><td align="right">2</td><td>3</td></tr></tbody></table>',
		)
	})
})

describe('renderMarkdownHTML — MAX_DEPTH recursion cap + degrade arms', () => {
	// The sanitizer empties an element at level MAX_DEPTH, so 63 levels can hold words.
	it('degrades one time, one level before the sanitizer empties an element', () => {
		const node = buildQuoteChain(firstBlock('leaf'), 70)
		const depth = MAX_DEPTH - 1
		const html = renderMarkdownHTML(node)
		expect(html).toBe(`${'<blockquote>'.repeat(depth)}leaf${'</blockquote>'.repeat(depth)}`)
		const sanitized = new HTML(markdownToHTML(node)).sanitize({
			attributes: [...SAFE_ATTRIBUTES, 'src'],
		})
		expect(sanitized.sanitize({ attributes: [...SAFE_ATTRIBUTES, 'src'] }).document).toEqual(
			sanitized.document,
		)
		expect(renderHTMLDocument(sanitized.document)).toBe(html)
	})

	// `bound` is the largest number of levels whose leaf still projects as its own elements.
	it.each([
		{
			name: 'a quote chain',
			build: buildQuoteChain,
			block: 'Harbor & lights',
			bound: 62,
			tag: '<p>',
			text: 'Harbor &amp; lights',
		},
		{
			name: 'a quote chain that ends in inline code',
			build: buildQuoteChain,
			block: '`Harbor`',
			bound: 61,
			tag: '<code>',
			text: 'Harbor',
		},
		{
			name: 'a quote chain that ends in a code block',
			build: buildQuoteChain,
			block: '```ts\na < b\n```',
			bound: 61,
			tag: '<pre>',
			text: 'a &lt; b',
		},
		{
			name: 'a quote chain that ends in a table',
			build: buildQuoteChain,
			block: '| a | b |\n| - | - |\n| 1 | 2 |',
			bound: 59,
			tag: '<table>',
			text: 'ab12',
		},
		{
			name: 'a list chain',
			build: buildListChain,
			block: 'Harbor *lights*',
			bound: 31,
			tag: '<em>',
			text: 'Harbor lights',
		},
		{
			name: 'a list chain that ends in a table',
			build: buildListChain,
			block: '| a | b |\n| - | - |\n| 1 | 2 |',
			bound: 29,
			tag: '<table>',
			text: 'ab12',
		},
	])('keeps every word of $name at every depth', ({ build, block, bound, tag, text }) => {
		for (const levels of [bound - 1, bound, bound + 1, bound + 2, 63, 64, 65, 10_000]) {
			const html = renderMarkdownHTML(build(firstBlock(block), levels))
			expect([levels, html.replace(/<[^>]*>/g, '')]).toEqual([levels, text])
			expect([levels, html.includes(tag)]).toEqual([levels, levels <= bound])
		}
	})

	it('keeps an image and its alternative text at the deepest level', () => {
		const image = firstBlock('![Harbor](/x.png)')
		expect(renderMarkdownHTML(buildQuoteChain(image, 62))).toContain(
			'<p><img src="/x.png" alt="Harbor"></p>',
		)
		expect(renderMarkdownHTML(buildQuoteChain(image, 63))).toContain('<blockquote>Harbor<')
	})

	it('keeps a hard break and a rule at the deepest level', () => {
		expect(renderMarkdownHTML(buildQuoteChain(firstBlock('a  \nb'), 62))).toContain('<p>a<br>b</p>')
		expect(renderMarkdownHTML(buildQuoteChain(firstBlock('---'), 63))).toContain('<hr>')
	})

	it('keeps the words of parsed lists that nest past the bound', () => {
		const html = renderMarkdownHTML(parseMarkdown(buildDeepListInput(60, 'leaf')))
		expect(html.replace(/<[^>]*>/g, '')).toBe('leaf')
	})

	it('renders a fabricated node with an unknown element as an empty string (total default arm)', () => {
		// A minimal, deliberately-loose type predicate (no `as`) that lets a
		// structurally-invalid node reach `renderMarkdownHTML` directly, bypassing the strict
		// `isMarkdownNode` guard — exercising the switch's default arm. Narrowing happens
		// through the helper's return type (never a conditional `expect`).
		const fabricated = narrowFixture({ element: 'bogus' }, isFabricatedNode)
		expect(renderMarkdownHTML(fabricated)).toBe('')
	})

	it('renders a fabricated TableNode with an out-of-set align without injecting a style attribute', () => {
		const fabricated = narrowFixture(
			{
				element: 'table',
				header: [[{ element: 'text', value: 'a' }]],
				rows: [],
				align: ['"onmouseover=alert(1) style="text-align:center'],
			},
			isFabricatedTable,
		)
		const html = renderMarkdownHTML(fabricated)
		expect(html).not.toContain('style=')
		expect(html).not.toContain('onmouseover')
	})

	it('renders a deeply nested parsed emphasis and link chain without throwing', () => {
		expect(() => renderMarkdownHTML(firstBlock(buildDeepEmphasisInput(10_000)))).not.toThrow()
	})
})

describe('renderMarkdownHTML — raw HTML', () => {
	it.each([
		['a <kbd>b</kbd> c', '<p>a <kbd>b</kbd> c</p>'],
		['a <kbd>*b* `c`</kbd>', '<p>a <kbd><em>b</em> <code>c</code></kbd></p>'],
		['*a <u>b</u>*', '<p><em>a <u>b</u></em></p>'],
		['a <!-- b --> c', '<p>a  c</p>'],
		['a <kbd><!--0-->b</kbd>', '<p>a <kbd>b</kbd></p>'],
		['<!DOCTYPE html>', ''],
		['<div>\n\n**a**\n\n</div>', '<div><p><strong>a</strong></p></div>'],
		[
			'<details>\n\n- [x] a\n\n</details>',
			'<details><ul><li><input type="checkbox" checked disabled> a</li></ul></details>',
		],
		['<ul><li>a<li>b</ul>', '<ul><li>a</li><li>b</li></ul>'],
		['<table><tr><td>\n\na\n\n</td></tr></table>', '<table><tr><td><p>a</p></td></tr></table>'],
		['| a <kbd>b</kbd> |\n| - |', '<table><thead><tr><th>a <kbd>b</kbd></th></tr></thead></table>'],
	])('writes %j as elements', (source, html) => {
		expect(renderMarkdownHTML(parseMarkdown(source))).toBe(html)
	})

	it.each([
		['<b>*a</b>*', '<p>&lt;b&gt;<em>a&lt;/b&gt;</em></p>'],
		['<p>\n\na\n\n</p>', '<p>&lt;p&gt;</p><p>a</p><p>&lt;/p&gt;</p>'],
		['<table>\n\na\n\n</table>', '<p>&lt;table&gt;</p><p>a</p><p>&lt;/table&gt;</p>'],
		['a <div>b</div>', '<p>a &lt;div&gt;b&lt;/div&gt;</p>'],
		['<a href="/a">[b](/c)</a>', '<p>&lt;a href="/a"&gt;<a href="/c">b</a>&lt;/a&gt;</p>'],
		[
			'<div><a href="/a"><a href="/b">c</a></a></div>',
			'<p>&lt;div&gt;&lt;a href="/a"&gt;&lt;a href="/b"&gt;c&lt;/a&gt;&lt;/a&gt;&lt;/div&gt;</p>',
		],
		[
			'<a href="/a">\n\n- <div><a href="/b">c</a></div>\n\n</a>',
			'<p>&lt;a href="/a"&gt;</p><ul><li><div><a href="/b">c</a></div></li></ul><p>&lt;/a&gt;</p>',
		],
		['<p>\n\n<div title="a\n\n</p>', '<p>&lt;p&gt;</p><p>&lt;div title="a</p><p>&lt;/p&gt;</p>'],
		[
			'<table>\n\n</div>\n\n</table>',
			'<p>&lt;table&gt;</p><p>&lt;/div&gt;</p><p>&lt;/table&gt;</p>',
		],
		['<table>c</table>', '<p>&lt;table&gt;c&lt;/table&gt;</p>'],
		['<h1><h2>c</h2></h1>', '<p>&lt;h1&gt;&lt;h2&gt;c&lt;/h2&gt;&lt;/h1&gt;</p>'],
		['<ruby>\n\n<rt></rt>\n\n</ruby>', '<p>&lt;ruby&gt;</p><p><rt></rt></p><p>&lt;/ruby&gt;</p>'],
		['<dt>\n\n<ul>\n\n<dd></dt>', '<p>&lt;dt&gt;</p><p>&lt;ul&gt;</p><p>&lt;dd&gt;&lt;/dt&gt;</p>'],
		['[a <a href="/b">c</a>](/d)', '<p><a href="/d">a &lt;a href="/b"&gt;c&lt;/a&gt;</a></p>'],
	])('shows %j as text where it would move an element that Markdown built', (source, html) => {
		expect(renderMarkdownHTML(parseMarkdown(source))).toBe(html)
	})

	it.each(RAW_THREATS)('keeps %j from its neighbors, and unsafe HTML off the page', (raw) => {
		const page = renderMarkdownHTML(
			parseMarkdown(`- a\n\n  > b ${raw}\n\n  ${raw}\n\n  c ${raw} d\n- e\n\nf`),
		)
		const tags = (page.match(/<[^>]*>/g) ?? []).join('')
		expect(tags).not.toMatch(
			/<\/?(?:script|style|iframe|svg|object|base|form|button|textarea|title)\b/,
		)
		expect(tags).not.toMatch(/ (?:on[a-z]+|style)=|javascript:|data:/)
		const [list, last, ...others] = parseDocument(page).children
		const items = list?.category === 'element' ? list.children : []
		expect([list, last].map((node) => (node?.category === 'element' ? node.name : ''))).toEqual([
			'ul',
			'p',
		])
		expect([items.length, others.length]).toEqual([2, 0])
		const blocks = items[0]?.category === 'element' ? items[0].children : []
		const names = blocks.map((node) => (node.category === 'element' ? node.name : ''))
		expect(names.slice(0, 2)).toEqual(['p', 'blockquote'])
		expect(names.at(-1)).toBe('p')
		expect(renderHTMLDocument(parseDocument(page))).toBe(page)
	})

	it('builds each element from a tag of one raw node, whatever the blocks beside it leave open', () => {
		for (const source of buildRawSources()) {
			const document = parseMarkdown(source)
			const tree = markdownToHTML(document)
			const elements = describeElements(tree)
			const stated = describeRawTags(document)
			expect([source, elements.filter((element) => !stated.has(element))]).toEqual([source, []])
			expect([source, describeElements(parseDocument(renderHTMLDocument(tree)))]).toEqual([
				source,
				elements,
			])
		}
	})

	it.each(RAW_LOADS)('renders $name at a cost that grows with its length', ({ build }) => {
		expect(
			measureCostRatio((length) => parseMarkdown(build(length)), renderMarkdownHTML),
		).toBeLessThan(COST_RATIO_LIMIT)
	})

	it('widens the floor of the sanitizer by its two lists alone', () => {
		expect(MARKDOWN_ELEMENTS).toEqual([...SAFE_ELEMENTS, 'input'])
		expect(MARKDOWN_ATTRIBUTES.filter((name) => !SAFE_ATTRIBUTES.includes(name))).toEqual([
			'src',
			'open',
			'reversed',
			'type',
			'value',
			'data-meta',
		])
	})
})

describe('the law of the two directions', () => {
	it.each(PARITY_PAGES)('returns the tree of the page %j', (page) => {
		const document = projectHTML(page)
		expect(tripMarkdown(document)).toEqual(document)
		expect(parseMarkdown(renderMarkdown(document))).toEqual(document)
	})

	it.each(PARITY_SOURCES)('returns the tree of the Markdown %j', (source) => {
		const document = parseMarkdown(source)
		expect(tripMarkdown(document)).toEqual(document)
		expect(parseMarkdown(renderMarkdown(document))).toEqual(document)
	})

	it.each(PARITY_TRIGGERS)('settles the Markdown %j in one trip', (source) => {
		const document = tripMarkdown(parseMarkdown(source))
		expect(document).not.toEqual(parseMarkdown(source))
		expect(tripMarkdown(document)).toEqual(document)
	})

	it('returns a page of raw HTML and Markdown state byte for byte', () => {
		const page =
			'<details open><summary>a<kbd>b</kbd></summary><ul><li><input type="checkbox" checked disabled> c</li></ul></details><ol reversed><li value="7">d</li></ol>'
		expect(renderMarkdownHTML(htmlToMarkdown(parseDocument(page)))).toBe(page)
	})

	it.each([
		'<ul><li>a</li><li><dl><dt>b</dt><dd>c</dd></dl></li></ul>',
		'<ul><li>a<details><summary>b</summary><p>c</p><ul><li>d</li></ul></details>e</li></ul>',
		'<details title="</details>"><summary>a</summary><p>b</p></details>',
		'<pre><code data-meta="a">b\n\n&lt;/pre&gt; c\n</code></pre>',
		'<ul><li>a</li><li><pre><code data-meta="b">c\n\nd</code></pre></li></ul>',
		'<p><img src="/a" width="3">\nb</p>',
		'<p><kbd>\na</kbd></p>',
		'<h1><kbd>\na</kbd></h1>',
	])('returns the page %j byte for byte', (page) => {
		expect(renderMarkdownHTML(projectHTML(page))).toBe(page)
	})

	it.each(PARITY_PAGES)('holds for %j beside and around every other page', (first) => {
		for (const [index, second] of PARITY_PAGES.entries()) {
			const [beside = '', ...around] = buildPagePairs(first, second)
			for (const page of [beside, around[index % around.length] ?? '']) {
				const document = projectHTML(page)
				expect([page, tripMarkdown(document)]).toEqual([page, document])
				expect([page, parseMarkdown(renderMarkdown(document))]).toEqual([page, document])
			}
		}
	})

	it.each([...PARITY_SOURCES, ...PARITY_TRIGGERS])(
		'settles %j beside and around every other source',
		(first) => {
			for (const second of [...PARITY_SOURCES, ...PARITY_TRIGGERS])
				for (const source of buildSourcePairs(first, second)) {
					const parsed = parseMarkdown(source)
					expect([source, parseMarkdown(renderMarkdown(parsed))]).toEqual([source, parsed])
					const document = tripMarkdown(parsed)
					expect([source, tripMarkdown(document)]).toEqual([source, document])
				}
		},
	)
})
