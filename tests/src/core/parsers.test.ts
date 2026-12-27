import type { BlockNode } from '@src/core'
import { blockCases, cases as malformedCases, verifyLayoutSpans } from '../../setup.js'
import { describe, expect, it } from 'vitest'
import {
	HEADING_LEVELS,
	countQuoteDepth,
	readQuoteLeaf,
	readListChain,
	assertBlockquoteNode,
	assertCodeBlockNode,
	assertCodeSpanNode,
	assertEmphasisNode,
	assertHeadingNode,
	assertLinkNode,
	assertListNode,
	assertParagraphNode,
	assertStrikeNode,
	assertTableNode,
	buildDeepEmphasisInput,
	buildDeepListInput,
	buildDeepQuoteInput,
	buildItemList,
	buildListChain,
	buildParagraph,
	buildShortRows,
	firstBlock,
	inlineText,
	listUnmappedElements,
	ADDRESS_CASES,
	BLOCK_LOADS,
	COST_RATIO_LIMIT,
	INLINE_LOADS,
	LINK_CASES,
	measureCost,
	measureCostRatio,
	PLAIN_CASES,
	TAB_BLOCKS,
	countHandlers,
} from '../../setup.js'
import {
	flattenLayoutText,
	flattenText,
	foldMarkdownTree,
	isLinkNode,
	parseBlocks,
	parseCSVLayout,
	parseFence,
	parseLayout,
	parseLayoutProvenance,
	parseMarkdown,
	parseInline,
	parseMarkdownProvenance,
	renderMarkdown,
	renderMarkdownHTML,
	rewriteMarkdownDocument,
	splitLines,
	walkMarkdownNodes,
} from '@src/core'
import * as core from '@src/core'
import { MAX_DEPTH } from '@orkestrel/html'

// The markdown parser's parse-behavior surface — parseMarkdown (the block phase
// entry point), parseInline (the inline phase entry point), and the block-phase
// recursion parseBlocks. The construct scanners those compose (collectTable /
// collectList) are helpers.ts leaves, covered in helpers.test.ts. The AST is the
// contract: each construct (heading / paragraph / list / GFM table / fenced + inline
// code / link / emphasis / blockquote / thematic break) parses to the right
// discriminated node. Pure + total: malformed markdown degrades to text, never throws,
// and a MAX_DEPTH recursion cap degrades pathologically deep input to a single literal
// node rather than exhausting the call stack. Render/HTML behavior lives in
// compilers.test.ts (renderMarkdownHTML). The AST narrowers and deep-input builders are
// centralized in tests/setup.ts.

describe('parseMarkdown — headings', () => {
	it('parses each ATX level (# … ######) to the right heading level', () => {
		for (const level of HEADING_LEVELS) {
			const heading = assertHeadingNode(firstBlock(`${'#'.repeat(level)} Title ${level}`))
			expect(heading.level).toBe(level)
			expect(inlineText(heading.children)).toBe(`Title ${level}`)
		}
	})

	it('degrades seven #s to a paragraph instead of a heading', () => {
		expect(firstBlock('####### too deep').element).toBe('paragraph')
	})

	it('requires a space after the #s (a bare #tag is a paragraph)', () => {
		expect(firstBlock('#notaheading').element).toBe('paragraph')
	})

	it('strips an optional closing ### run', () => {
		expect(inlineText(assertHeadingNode(firstBlock('## Title ##')).children)).toBe('Title')
	})

	it('parses inline content inside a heading', () => {
		const heading = assertHeadingNode(firstBlock('## A **bold** word'))
		expect(heading.children.some((node) => node.element === 'emphasis')).toBe(true)
	})
})

describe('parseMarkdown — paragraphs', () => {
	it('wraps a run of plain lines into one paragraph', () => {
		const block = firstBlock('line one\nline two')
		expect(block.element).toBe('paragraph')
		expect(inlineText(block.element === 'paragraph' ? block.children : [])).toBe(
			'line one\nline two',
		)
	})

	it('separates two paragraphs on a blank line', () => {
		const blocks = parseMarkdown('first\n\nsecond').children
		expect(blocks.map((block) => block.element)).toEqual(['paragraph', 'paragraph'])
	})

	it('starts a heading directly under a paragraph (no blank line required)', () => {
		const blocks = parseMarkdown('a paragraph\n## a heading').children
		expect(blocks.map((block) => block.element)).toEqual(['paragraph', 'heading'])
	})

	it('stops the paragraph at each block-starting construct without a blank line', () => {
		const cases = blockCases
		for (const { markdown, kinds } of cases) {
			const blocks = parseMarkdown(markdown).children
			expect(blocks.map((block) => block.element)).toEqual(kinds)
		}
	})
})

describe('parseInline — emphasis', () => {
	it('parses *italic* / _italic_ to a non-strong emphasis node', () => {
		for (const marker of ['*', '_']) {
			expect(assertEmphasisNode(parseInline(`an ${marker}italic${marker} word`)[1]).strong).toBe(
				false,
			)
		}
	})

	it('parses **bold** / __bold__ to a strong emphasis node', () => {
		for (const marker of ['**', '__']) {
			expect(assertEmphasisNode(parseInline(`a ${marker}bold${marker} word`)[1]).strong).toBe(true)
		}
	})

	it.each([
		['\u{1f600}_b_', ['text', 'emphasis']],
		['_b_\u{1f600}', ['emphasis', 'text']],
		['\u{1d400}_b_', ['text']],
		['_b_\u{1d400}', ['text']],
	])('reads the whole character beside a marker in %j', (input, elements) => {
		expect(parseInline(input).map((node) => node.element)).toEqual(elements)
	})

	it('nests emphasis (a strong wrapping an em)', () => {
		const strong = assertEmphasisNode(parseInline('**bold _and italic_ together**')[0])
		expect(strong.strong).toBe(true)
		expect(strong.children.some((child) => child.element === 'emphasis')).toBe(true)
		expect(inlineText(strong.children)).toBe('bold and italic together')
	})

	it('leaves an unterminated marker as literal text (degrades, never throws)', () => {
		const nodes = parseInline('a *dangling star')
		expect(nodes.every((node) => node.element === 'text')).toBe(true)
		expect(inlineText(nodes)).toBe('a *dangling star')
	})

	it('refuses emphasis on a marker followed by whitespace (* x *)', () => {
		expect(inlineText(parseInline('a * b * c'))).toBe('a * b * c')
		expect(parseInline('a * b * c').every((node) => node.element === 'text')).toBe(true)
	})
})

describe('parseInline — strike', () => {
	it.each([
		['~late~', '<del>late</del>'],
		['~~late~~', '<del>late</del>'],
		['a~~late~~b', 'a<del>late</del>b'],
		['No ~mismatch~~', 'No ~mismatch~~'],
		['No ~~mismatch~', 'No ~~mismatch~'],
		['~~~late~~~ x', '~~~late~~~ x'],
		['~is ~ legit~', '<del>is ~ legit</del>'],
		['~~due ~soon~ again~~', '<del>due <del>soon</del> again</del>'],
		['**bold ~~late~~**', '<strong>bold <del>late</del></strong>'],
		['~~late **load~~ due**', '<del>late **load</del> due**'],
		['**late ~~load** due~~', '<strong>late ~~load</strong> due~~'],
		['~~`~~`~~', '<del><code>~~</code></del>'],
		['~~a [b~~](/c)', '~~a <a href="/c">b~~</a>'],
		['[a ~~b~~](/c)', '<a href="/c">a <del>b</del></a>'],
		['\\~~late~~', '~~late~~'],
		['~~late', '~~late'],
	])('reads %j', (source, html) => {
		expect(renderMarkdownHTML(parseMarkdown(`x ${source}`))).toBe(`<p>x ${html}</p>`)
	})

	it('ends struck text at the end of its paragraph', () => {
		expect(renderMarkdownHTML(parseMarkdown('This ~~has a\n\nnew paragraph~~.'))).toBe(
			'<p>This ~~has a</p><p>new paragraph~~.</p>',
		)
	})

	it('records a span over the markers and the struck words', () => {
		const [document, spans] = parseMarkdownProvenance('due ~~late *load*~~ B')
		const paragraph = assertParagraphNode(document.children[0])
		const strike = assertStrikeNode(paragraph.children[1])
		expect(spans.get(strike)).toEqual({ start: 4, end: 19 })
		expect(spans.get(assertEmphasisNode(strike.children[1]))).toEqual({ start: 11, end: 17 })
	})
})

describe('parseMarkdown — task items', () => {
	it.each([
		['- [ ] a', false, 'a', '- [ ] a'],
		['* [\t] a', false, 'a', '- [ ] a'],
		['2) [x]\t a', true, 'a', '2. [x] a'],
		['- [X]\n  a', true, 'a', '- [x] a'],
		['- [x] | a\n  | - |', true, '| a\n| - |', '- [x] | a\n  \\| - |'],
		['- [x] [x]\n\n[x]: /b', true, 'x', '- [x] [x](/b)\n\n[x]: /b'],
		['- [ ] [x] a', false, '[x] a', '- [ ] \\[x\\] a'],
		['- [ ] <b> a', false, '<b> a', '- [ ] <b> a'],
	])('reads the marker of %j', (source, checked, words, written) => {
		const document = parseMarkdown(source)
		const item = assertListNode(document.children[0]).items[0]
		expect(item?.checked).toBe(checked)
		expect(item === undefined ? '' : flattenText(item)).toBe(words)
		expect(renderMarkdown(document)).toBe(written)
		expect(parseMarkdown(written)).toEqual(document)
	})

	it.each([
		'- [ ]',
		'- [x] ',
		'- [x]a',
		'- [y] a',
		'- [  ] a',
		'- [] a',
		'- \\[x] a',
		'- [x](/b) a',
		'- # [x] a',
		'- [x] a\n  ===',
		'- [x]: /b\n  [x] a',
		'[x] a',
		'> [x] a',
	])('reads no marker in %j', (source) => {
		const document = parseMarkdown(source)
		for (const node of walkMarkdownNodes(document)) expect(node).not.toHaveProperty('checked')
		expect(parseMarkdown(renderMarkdown(document))).toEqual(document)
	})

	it('covers the marker with the span of the item and not with the span of the paragraph', () => {
		const [document, spans] = parseMarkdownProvenance('- [x] a *b*\n\n  c')
		const item = assertListNode(document.children[0]).items[0]
		const paragraph = assertParagraphNode(item?.children[0])
		expect(item === undefined ? undefined : spans.get(item)).toEqual({ start: 0, end: 16 })
		expect(spans.get(paragraph)).toEqual({ start: 6, end: 11 })
		expect(spans.get(assertEmphasisNode(paragraph.children[1]))).toEqual({ start: 8, end: 11 })
	})
})

describe('parseInline — inline code', () => {
	it('parses `code` to a codeSpan with no inner markdown', () => {
		expect(assertCodeSpanNode(parseInline('use `const x = *1*` here')[1]).value).toBe(
			'const x = *1*',
		)
	})

	it('lets a double-backtick span contain a single backtick', () => {
		expect(assertCodeSpanNode(parseInline('`` a`b ``')[0]).value).toBe('a`b')
	})

	it('lets a triple-backtick span contain a double-backtick run', () => {
		expect(assertCodeSpanNode(parseInline('``` a``b ```')[0]).value).toBe('a``b')
	})

	it('strips exactly one leading + trailing space when the span is space-padded', () => {
		expect(assertCodeSpanNode(parseInline('` a `')[0]).value).toBe('a')
	})

	it('preserves padding inside an all-whitespace span', () => {
		expect(assertCodeSpanNode(parseInline('`  `')[0]).value).toBe('  ')
	})

	it('leaves an unterminated backtick as literal text', () => {
		expect(inlineText(parseInline('a `dangling'))).toBe('a `dangling')
	})
})

describe('parseInline — links', () => {
	it('parses [text](href) to a link node with inline children', () => {
		const link = assertLinkNode(parseInline('see [the **docs**](https://x.dev/a)')[1])
		expect(link.href).toBe('https://x.dev/a')
		expect(inlineText(link.children)).toBe('the docs')
		expect(link.children.some((child) => child.element === 'emphasis')).toBe(true)
	})

	it('keeps a relative / anchor href', () => {
		expect(assertLinkNode(parseInline('[a](./guide.md)')[0]).href).toBe('./guide.md')
	})

	it('parses nested brackets in the link text as a balanced unit', () => {
		const link = assertLinkNode(parseInline('[a [b] c](url)')[0])
		expect(inlineText(link.children)).toBe('a [b] c')
		expect(link.href).toBe('url')
	})

	it('unescapes backslash-escaped characters in the href', () => {
		expect(assertLinkNode(parseInline('[a](url\\)with\\)parens)')[0]).href).toBe('url)with)parens')
	})

	it('allows an empty link text and an empty href', () => {
		const link = assertLinkNode(parseInline('[]()')[0])
		expect(link.children).toEqual([])
		expect(link.href).toBe('')
	})

	it('leaves a bare [text] with no destination as literal text', () => {
		expect(inlineText(parseInline('a [bracketed] word'))).toBe('a [bracketed] word')
	})

	it('leaves an unterminated [text]( as literal text', () => {
		expect(inlineText(parseInline('a [text](unterminated'))).toBe('a [text](unterminated')
	})
})

describe('parseMarkdown — links as CommonMark reads them', () => {
	it.each(LINK_CASES)('reads the address and the title of $input', ({ input, href, title }) => {
		const [document, spans] = parseMarkdownProvenance(input)
		const links = [...walkMarkdownNodes(document)].filter(isLinkNode)
		expect(links.map((link) => [link.href, link.title])).toEqual([[href, title]])
		const span = links[0] === undefined ? undefined : spans.get(links[0])
		expect(span === undefined ? '' : input.slice(span.start, span.end)).toMatch(
			/^(?:\[[\s\S]*[)\]]|<[^<>]*>)$/,
		)
	})

	it.each(PLAIN_CASES)('leaves $input as text', ({ input, text }) => {
		const document = parseMarkdown(input)
		expect([...walkMarkdownNodes(document)].filter(isLinkNode)).toEqual([])
		expect(flattenText(document)).toBe(text)
	})

	it.each(ADDRESS_CASES)('reads the bare addresses of $input', ({ input, links }) => {
		const [document, spans] = parseMarkdownProvenance(input)
		const found = [...walkMarkdownNodes(document)].filter(isLinkNode)
		expect(found.map((link) => [link.href, flattenText(link)])).toEqual(links)
		expect(parseMarkdown(renderMarkdown(document))).toEqual(document)
		for (const link of found.filter(({ href }) => !href.startsWith('/'))) {
			const span = spans.get(link)
			expect(span).toEqual(spans.get(link.children[0] ?? link))
			expect(input.slice(span?.start, span?.end)).toBe(flattenText(link))
		}
	})

	it('keeps the text around an inner link and the image inside a link', () => {
		expect(parseInline('[a [b](/x) c](/c)')).toEqual([
			{ element: 'text', value: '[a ' },
			{ element: 'link', href: '/x', children: [{ element: 'text', value: 'b' }] },
			{ element: 'text', value: ' c](/c)' },
		])
		expect(parseInline('[![alt](/i "x](/d")](/u)')).toEqual([
			{
				element: 'link',
				href: '/u',
				children: [
					{
						element: 'image',
						src: '/i',
						title: 'x](/d',
						children: [{ element: 'text', value: 'alt' }],
					},
				],
			},
		])
	})

	it('keeps the hard break of a lazy list continuation line', () => {
		expect(parseMarkdown('- a\nb  \nc').children).toEqual(parseMarkdown('- a\n  b  \n  c').children)
	})

	it('reads the brackets around an autolink as text', () => {
		const url = 'https://a.example/b'
		for (const [input, before, after] of [
			[`[m](<${url}\\>)`, '[m](', ')'],
			[`[m](<${url}\\> "T")`, '[m](', ' "T")'],
			[`[a <${url}\\> c](/c)`, '[a ', ' c](/c)'],
		] as const)
			expect(parseInline(input)).toEqual([
				{ element: 'text', value: before },
				{
					element: 'link',
					href: `${url}\\`,
					children: [{ element: 'text', value: `${url}\\` }],
				},
				{ element: 'text', value: after },
			])
	})

	it('keeps the whole construct in the span of a link and an image', () => {
		const input = 'a [b](/c "d)") ![e](/f "g") h'
		const [document, spans] = parseMarkdownProvenance(input)
		const nodes = [...walkMarkdownNodes(document)].filter(
			(node) => node.element === 'link' || node.element === 'image',
		)
		expect(
			nodes.map((node) => input.slice(spans.get(node)?.start ?? 0, spans.get(node)?.end ?? 0)),
		).toEqual(['[b](/c "d)")', '![e](/f "g")'])
	})

	it('reads an image title and the escapes and character references in its address', () => {
		expect(parseInline('![a](/b&amp;c\\&amp; "d &quot;e&quot;")')).toEqual([
			{
				element: 'image',
				src: '/b&c&amp;',
				title: 'd "e"',
				children: [{ element: 'text', value: 'a' }],
			},
		])
	})

	it('reads no delimiter from a character reference', () => {
		expect(parseInline('[a](url &quot;tit&quot;)')).toEqual([
			{ element: 'text', value: '[a](url "tit")' },
		])
	})

	it('reads a backtick run with no closer of its length as text', () => {
		expect(parseInline('```foo``')).toEqual([{ element: 'text', value: '```foo``' }])
	})
})

describe('parseMarkdown — link reference definitions', () => {
	it('emits one node per definition with its label as written and its own span', () => {
		const input = '[ A  b ]: <c d> "T"\n[x]:\n/y\n[x]: /z\ntext [x] [a B]'
		const [document, spans] = parseMarkdownProvenance(input)
		expect(document.children).toEqual([
			{ element: 'definition', label: ' A  b ', href: 'c d', title: 'T' },
			{ element: 'definition', label: 'x', href: '/y' },
			{ element: 'definition', label: 'x', href: '/z' },
			{
				element: 'paragraph',
				children: [
					{ element: 'text', value: 'text ' },
					{ element: 'link', href: '/y', children: [{ element: 'text', value: 'x' }] },
					{ element: 'text', value: ' ' },
					{
						element: 'link',
						href: 'c d',
						title: 'T',
						children: [{ element: 'text', value: 'a B' }],
					},
				],
			},
		])
		expect(
			document.children.map((node) =>
				input.slice(spans.get(node)?.start ?? 0, spans.get(node)?.end ?? 0),
			),
		).toEqual(['[ A  b ]: <c d> "T"', '[x]:\n/y', '[x]: /z', 'text [x] [a B]'])
	})

	it('uses the first definition of a label in the document', () => {
		const document = parseMarkdown('> [x]: /one\n\n[x]\n\n[x]: /two')
		expect([...walkMarkdownNodes(document)].filter(isLinkNode).map((link) => link.href)).toEqual([
			'/one',
		])
	})

	it('resolves a label that a quote defines later', () => {
		expect(parseMarkdown('# [x]\n\n> [x]: /b').children[0]).toEqual({
			element: 'heading',
			level: 1,
			children: [{ element: 'link', href: '/b', children: [{ element: 'text', value: 'x' }] }],
		})
	})

	it('reads a line of equals signs after a definition as text', () => {
		expect(parseMarkdown('[x]: /b\n===\n[x]').children.map((node) => node.element)).toEqual([
			'definition',
			'paragraph',
		])
		expect(flattenText(parseMarkdown('[x]: /b\n===\n[x]'))).toBe('===\nx')
	})

	it('ends a heading after a definition at its underline', () => {
		expect(parseMarkdown('[x]: /b\nTitle\n===').children.map((node) => node.element)).toEqual([
			'definition',
			'heading',
		])
	})

	it('reads the text that follows a definition title as a paragraph', () => {
		const document = parseMarkdown('[x]: /b\n"T" ok')
		expect(document.children[0]).toEqual({ element: 'definition', label: 'x', href: '/b' })
		expect(flattenText(document)).toBe('"T" ok')
	})

	it('reads no definition from a line indented by four columns or a tab', () => {
		for (const indent of ['    ', '\t', '  \t'])
			expect(parseMarkdown(`${indent}[x]: /b`).children.map((node) => node.element)).toEqual([
				'paragraph',
			])
	})

	it('reads a definition in a list item and in a nested quote', () => {
		expect(parseMarkdown('- [x]: /b').children[0]).toEqual({
			element: 'list',
			ordered: false,
			start: 1,
			items: [{ element: 'entry', children: [{ element: 'definition', label: 'x', href: '/b' }] }],
		})
	})

	it('spans a definition that ends a document with a final line ending', () => {
		const input = 'a\n\n[x]: /b\n'
		const [document, spans] = parseMarkdownProvenance(input)
		const node = document.children[1]
		expect(node?.element).toBe('definition')
		expect(node === undefined ? undefined : spans.get(node)).toEqual({ start: 3, end: 10 })
		expect(listUnmappedElements(document, spans)).toEqual([])
	})
})

describe('parseMarkdown — raw HTML blocks', () => {
	it.each([
		['literal', '  <pre a="b">\n*c*\n\n&amp; </script> d', '\n'],
		['comment', '<!-- *a*\n\nb --> *c*', '\n'],
		['comment', '<!-->', '\n'],
		['instruction', '<?a\n\n*b* ?>', '\n'],
		['declaration', '<!DOCTYPE\n\nhtml>', '\n'],
		['cdata', '<![CDATA[\n\n*a* ]]>', '\n'],
		['block', '   </div\n  *a*\n\u00a0', '\n \t\n'],
		['complete', '<b c="d">\n*e*\n\t</b>', '\n\n'],
	])('keeps a %s block %j verbatim', (_condition, value, gap) => {
		for (const eol of ['\n', '\r\n']) {
			const source = value.replaceAll('\n', eol)
			const markdown = `x\n\n${source}${gap}*y*`
			const [document, spans] = parseMarkdownProvenance(markdown)
			expect(document.children).toEqual([
				{ element: 'paragraph', children: [{ element: 'text', value: 'x' }] },
				{ element: 'html', value },
				{
					element: 'paragraph',
					children: [
						{ element: 'emphasis', strong: false, children: [{ element: 'text', value: 'y' }] },
					],
				},
			])
			const block = document.children[1]
			const span = block === undefined ? undefined : spans.get(block)
			expect(span).toEqual({ start: 3, end: 3 + source.length })
			expect(listUnmappedElements(document, spans)).toEqual([])
		}
	})

	it.each(['<pre>', '<!-- ', '<?', '<!a', '<![CDATA['])(
		'runs %j without its end to the end of the container',
		(opener) => {
			const value = `${opener}\n\n*a*\n# b`
			expect(parseMarkdown(`${value}\n\n \n`).children).toEqual([{ element: 'html', value }])
			const quoted = value.replaceAll('\n', '\n> ')
			expect(parseMarkdown(`> ${quoted}\n\nc`).children).toEqual([
				{ element: 'blockquote', children: [{ element: 'html', value }] },
				{ element: 'paragraph', children: [{ element: 'text', value: 'c' }] },
			])
			const listed = value.replaceAll('\n', '\n  ')
			expect(parseMarkdown(`- ${listed}\n- c`).children).toEqual([
				{
					element: 'list',
					ordered: false,
					start: 1,
					items: [
						{ element: 'entry', children: [{ element: 'html', value }] },
						{
							element: 'entry',
							children: [{ element: 'paragraph', children: [{ element: 'text', value: 'c' }] }],
						},
					],
				},
			])
		},
	)

	it.each(['<pre>', '<!-- b', '<?b', '<!b', '<![CDATA[', '</div>'])(
		'lets %j interrupt a paragraph and a table',
		(line) => {
			expect(parseMarkdown(`a\n${line}`).children).toEqual([
				{ element: 'paragraph', children: [{ element: 'text', value: 'a' }] },
				{ element: 'html', value: line },
			])
			const table = parseMarkdown(`| a |\n| - |\n| b |\n${line} |\n| c |`)
			expect(table.children.map((block) => block.element)).toEqual(['table', 'html'])
		},
	)

	it('leaves a complete tag inside a paragraph', () => {
		const document = parseMarkdown('a\n<b>\n# h\n[x]: /u\n\n[x]')
		expect(document.children.map((block) => block.element)).toEqual([
			'paragraph',
			'heading',
			'definition',
			'paragraph',
		])
		expect(assertParagraphNode(document.children[0]).children).toEqual([
			{ element: 'text', value: 'a\n' },
			{ element: 'tag', value: '<b>' },
		])
	})

	it('reads a complete tag before a delimiter line as a header only under a paragraph', () => {
		const header = '<i d="|">\n-|-'
		const elements = [`a\n${header}`, `a\n\n${header}`].map((input) =>
			parseMarkdown(input).children.map((block) => block.element),
		)
		expect(elements).toEqual([
			['paragraph', 'table'],
			['paragraph', 'html'],
		])
	})

	it('reads no definition inside an HTML block', () => {
		expect(parseMarkdown('<div>\n[x]: /u\n\n[x]').children).toEqual([
			{ element: 'html', value: '<div>\n[x]: /u' },
			{ element: 'paragraph', children: [{ element: 'text', value: '[x]' }] },
		])
	})

	it.each([
		['- <div>\n**a**', ['list', 'paragraph']],
		['- - <div>\n**a**', ['list', 'paragraph']],
		['1. > <!-- b\n   > c\n**a**', ['list', 'paragraph']],
		['- <!-- b\na', ['list', 'paragraph']],
		['- b\n\n  <i>\na', ['list', 'paragraph']],
		['- # b\n  <i>\na', ['list', 'paragraph']],
		['- | b |\n  | - |\n  | c |\n  <i>\na', ['list', 'paragraph']],
		['- | b |\n  | - |\n  <i d="|">\na', ['list', 'paragraph']],
		['- <!-- b -->\na', ['list', 'paragraph']],
		['- <pre>\n  </pre>\na', ['list', 'paragraph']],
		['- - ```\na', ['list', 'paragraph']],
		['- - ```\n  b\na', ['list']],
		['- - # b\n  <i>\na', ['list', 'paragraph']],
		['- - # b\n  <i>\n  c\na', ['list', 'paragraph']],
		['- <!-- b -->\n  c\na', ['list']],
		['- b\nc\n  <i>\na', ['list']],
		['- > <div>\n  b\na', ['list']],
		['- - <div>\n  b\na', ['list']],
		['- ```\n  <div>\n  ```\n  b\na', ['list']],
		['- 1. b\n     <div>\n\n  c\na', ['list']],
	])(
		'continues an item of %j lazily only without an open HTML block or fence',
		(input, elements) => {
			expect(parseMarkdown(input).children.map((block) => block.element)).toEqual(elements)
		},
	)

	const heading: BlockNode = {
		element: 'heading',
		level: 1,
		children: [{ element: 'text', value: 'h' }],
	}
	const strong: BlockNode = {
		element: 'paragraph',
		children: [{ element: 'emphasis', strong: true, children: [{ element: 'text', value: 'a' }] }],
	}
	const table: BlockNode = {
		element: 'table',
		header: [[{ element: 'text', value: 'a' }]],
		align: [null],
		rows: [],
	}
	const bar: BlockNode = {
		element: 'table',
		header: [[{ element: 'text', value: '<i d="' }], [{ element: 'text', value: '">' }]],
		align: [null, null],
		rows: [],
	}
	const lazy: BlockNode = {
		element: 'paragraph',
		children: [
			{ element: 'text', value: 'b\n' },
			{ element: 'tag', value: '<i>' },
			{ element: 'text', value: '\na' },
		],
	}
	const ordered: BlockNode = {
		element: 'list',
		ordered: true,
		start: 1,
		items: [{ element: 'entry', children: [buildParagraph('b')] }],
	}
	const inner: BlockNode = {
		element: 'paragraph',
		children: [
			{ element: 'text', value: 'c\n' },
			{ element: 'tag', value: '<div>' },
			{ element: 'text', value: '\na' },
		],
	}
	const definition: BlockNode = { element: 'definition', label: 'x', href: '/b' }

	it.each<readonly [string, readonly BlockNode[]]>([
		...['===', '--'].map((line): readonly [string, readonly BlockNode[]] => [
			`- [x]: /b\n  ${line}\n<b>\nc`,
			[
				buildItemList(definition, {
					element: 'paragraph',
					children: [
						{ element: 'text', value: `${line}\n` },
						{ element: 'tag', value: '<b>' },
						{ element: 'text', value: '\nc' },
					],
				}),
			],
		]),
		[
			'- | a |\n  | - |\n      - b | c\n<b>\n*a*',
			[
				buildItemList({ ...table, rows: [[[{ element: 'text', value: '- b' }]]] }),
				{ element: 'html', value: '<b>\n*a*' },
			],
		],
		['- <div>\n  \u00a0', [buildItemList({ element: 'html', value: '<div>\n\u00a0' })]],
		['- <div>\n \u00a0', [buildItemList({ element: 'html', value: '<div>' })]],
		['- ```\n  a\n     ', [buildItemList({ element: 'fence', code: 'a' })]],
		[
			'- <div>\n  \u00a0\na',
			[buildItemList({ element: 'html', value: '<div>\n\u00a0' }), buildParagraph('a')],
		],
		['- <div>\n  \u00a0\n  *a*', [buildItemList({ element: 'html', value: '<div>\n\u00a0\n*a*' })]],
		[
			'- <pre>\n      \n  a\n  </pre>',
			[buildItemList({ element: 'html', value: '<pre>\n    \na\n</pre>' })],
		],
		['[a]: /b\n<i d="|">\n-|-', [{ element: 'definition', label: 'a', href: '/b' }, bar]],
		['# h\n<i d="|">\n-|-', [heading, { element: 'html', value: '<i d="|">\n-|-' }]],
		['| a |\n| - |\n<i d="|">\nb', [table, { element: 'html', value: '<i d="|">\nb' }]],
		['| a |\n| - |\n<i d="|">', [table, { element: 'html', value: '<i d="|">' }]],
		['- # h\n<b>\n*a*', [buildItemList(heading), { element: 'html', value: '<b>\n*a*' }]],
		['-\n<b>\n*a*', [buildItemList(), { element: 'html', value: '<b>\n*a*' }]],
		['- ```\nb', [buildItemList({ element: 'fence', code: '' }), buildParagraph('b')]],
		['- <div>\n**a**', [buildItemList({ element: 'html', value: '<div>' }), strong]],
		['- - <div>\n**a**', [buildListChain({ element: 'html', value: '<div>' }, 2), strong]],
		['- b\n  <i>\na', [buildItemList(lazy)]],
		[
			'- b\n  ===\n  <i>\na',
			[
				buildItemList(
					{ element: 'heading', level: 1, children: [{ element: 'text', value: 'b' }] },
					{ element: 'html', value: '<i>' },
				),
				buildParagraph('a'),
			],
		],
		[`${'- '.repeat(MAX_DEPTH)}<div>\na`, [buildListChain(buildParagraph('<div>\na'), MAX_DEPTH)]],
		['- 1. b\n\n  c\n        <div>\na', [{ ...buildItemList(ordered, inner), loose: true }]],
	])('reads every block of %j', (input, children) => {
		expect(parseMarkdown(input).children).toEqual(children)
	})
})

describe('parseInline — raw HTML tags', () => {
	it.each([
		'<a b=\'`\' c="[x](y)">',
		'</b >',
		'<!-- *a* `b -->',
		'<!-->',
		'<!--->',
		'<?a *b* ?>',
		'<!A &amp; \\*b*>',
		'<![CDATA[*a* > ]]>',
		'<a  \nb="c">',
		'<!-- a  \nb -->',
		'<a \nb="c">',
		'<a\t\nb="c">',
		'<a    \nb="c">',
		'<!-- a \nb -->',
		'<!-- a\t\nb -->',
		'<!-- a    \nb -->',
	])('reads %j as one tag', (value) => {
		const [document, spans] = parseMarkdownProvenance(`x ${value} *y*`)
		const children = assertParagraphNode(document.children[0]).children
		expect(children).toEqual([
			{ element: 'text', value: 'x ' },
			{ element: 'tag', value },
			{ element: 'text', value: ' ' },
			{ element: 'emphasis', strong: false, children: [{ element: 'text', value: 'y' }] },
		])
		const tag = children[1]
		expect(tag === undefined ? undefined : spans.get(tag)).toEqual({
			start: 2,
			end: 2 + value.length,
		})
	})

	it.each(['a < b >', '<1>', '<b', '<a b="c"d>', '</a b>', '<!-- a', '<?a>', '\\<b>', '<\u00e9>'])(
		'leaves %j as text',
		(value) => {
			expect(parseInline(value)).toEqual([
				{ element: 'text', value: value.startsWith('\\') ? value.slice(1) : value },
			])
		},
	)

	it('reads a tag inside emphasis, a link, an image, a heading, and a cell', () => {
		const tag = { element: 'tag', value: '<b>' }
		const [emphasis, link, image] = parseInline('*<b>*[<b>](/c)![<b>](/d)')
		expect(emphasis).toEqual({ element: 'emphasis', strong: false, children: [tag] })
		expect(link).toEqual({ element: 'link', href: '/c', children: [tag] })
		expect(image).toEqual({ element: 'image', src: '/d', children: [tag] })
		expect(firstBlock('# <b>')).toEqual({ element: 'heading', level: 1, children: [tag] })
		expect(assertTableNode(firstBlock('| <b> |\n| - |')).header).toEqual([[tag]])
	})
})

describe('raw HTML — projections', () => {
	const source = '<div>\n*a* &amp;\n</div>\n\nb <i c="&amp;"> d'

	it.each([
		'<a  \nb="c">',
		'x <a  \nb="c"> y',
		'x <!-- a  \nb -->',
		source,
		'<!-- a\n\n  b\n\n-->\nc',
		'<pre>\n\n*a*',
		'> <pre>\n>\n>  *a*\n\nb',
		'- <pre>\n\n    a\n- b',
		'-  <pre>\n   \ta\n   </pre>\n   b',
		'- a\n\n   <pre>\n  b',
		'-\n   <div>\n   a',
		'- -\n      <div>\n     a',
		'    <div>',
		'    <b>\n    </b>',
		'a\n    <div>',
		'a\n    <div> *b*',
		'-     <div>',
		'10.      <!-- a\n          # b -->',
		'> a *<!-- b\n>     - c -->*',
		'x <!--\n    a|b\n    -|-\n-->',
		'    <!--\na|b\n    -|-\n-->',
		'x <a\n    >',
		'x <!--\n    ===\n-->',
		'-    a\n\n    <div>',
		'-    a\n***\n    <div>',
		'-    a\n\n   <pre>b</pre>',
		'- a\n* b\n***\n    <div>',
		'-    a\n+    b\n\n    <div>',
		'> -    a\n>\n>     <!-- b\n> c -->',
		'- -    a\n\n      <div> b',
		'-    | a |\n     | - |\n\n    <div>',
		' -\n  <pre>x</pre>',
		'   -\n      <pre>x</pre>\n   <pre>y</pre>',
		'   -     <div>\n   <pre>y</pre>',
		'-    a\n\n    <!-- b\nc -->\n===',
		'1.   a\n\n    <div>',
		'-    a\n\n    <b>\nx\n===',
		'-    a\n+    b\n-    c\n\n    <div>',
		'- -    a\n\n       <div>\n\n  b',
		'- a |\n\n-\n   <pre>x</pre>',
		'- - *\n       <pre>x</pre>',
		'- |\n\n-',
		'- - *',
		'1. - - *',
		'# a&#10;',
		'## a&#10;',
		'### a&#10;b',
		'# &#10;a',
		'## a&#10;&#10;b',
		'a  \n&#10;b\n===',
		'a&#10;  \nb\n===',
		'| a&#10;b |\n| - |\n| &#10;c |',
		'a\nb &#124;\n---',
		'x\n<b c="`"> | ``\n---',
		'x\n<b>|-\n-',
		'[a\n    <div>]: /u',
		'[a\n    # b]: /u',
		'- ***',
		'1. ***\n   a',
		'`  a  `',
		'*a \\<*.b@c.dev>',
		'999999999. a\n999999999. b',
		'- a\n\n<b> c',
		'x <a\nb="c">\n===',
		'x <!-- a\n    # b -->\n---',
		'<b>\n\n<i> a',
		'| a |\n| - |\n| <b c="d\\|e"> `f` |',
		'| a | b |\n| - | - |\n| <b c="`"> | ``d`` |',
		'| a | b |\n| - | - |\n| <b c="`"> | `` |',
		'| a | b |\n| - | - |\n| [m](/n "`") <b c="`"> | <i d="`"> |',
		'| a | b |\n| - | - |\n| <b c="`"> | `d` |',
		'*<b>*[<b>](/c)![<b>](/d)',
		'\\<<b>',
		'<b>\\-|-',
		'| a | b |\n| - | - |\n| [m](/n "\\<!--") `-->` | `c` |',
		'| a | b |\n| - | - |\n| [m](/n\\<!--) `-->` | `c` |',
		'| a |\n| - |\n| b&#10;\\|- |',
		'| a&#10;\\|- |\n| - |',
		'-\n  <div>|\n  -',
		'-\n  ```|\n  -\n  ```',
		'-\n  |x <!--\n  -|-\n  -->',
		'&#32;&#32;- b',
		'a&#10;&#10;b',
		'x *&#32;a* y',
		'x *a&#32;* y',
		'*&#32;a*',
		'&nbsp;',
		'| a |\n| - |\n| &nbsp; |',
		'a&#13;b',
		'# a&#13;b',
		'a&#32;  \n&#9;b',
		'a&#32;\nb',
		'`a`&#10;&#10;`b`',
		'[ a ](b)',
		'| a |\n| - |\n| &#10;\\|- |',
		'| a |\n| - |\n| b&#10;&#10;\\|- |',
		'| &#10;\\|- |\n| - |',
		'*a _b\u00a0\n*(c)* d_ e*',
		'*a _b&#32;\n*(c)* d_ e*',
		'x*\ufeffa*',
		'x*a\u2028*y',
		'a\n&nbsp;',
		'&nbsp;\nb',
		'# &nbsp;',
		'&#12;> a',
		'a\n&#11;> b\n===',
		'||\n&#xfeff;-',
		'a <b c="\n    \v>">',
		'a < b\n&#11;> c',
		'a|\n&nbsp;|-\n&nbsp;-|-',
		'a|\n&#xfeff;|-\n&#xfeff;-|-',
		'*&nbsp;a*',
		'a\n&#32;b',
		'&#12;> a < b',
		'**a \u{1f600}*b* c**',
	])('reads %j back to the same tree', (input) => {
		const document = parseMarkdown(input)
		const rendered = renderMarkdown(document)
		expect(parseMarkdown(rendered)).toEqual(document)
		expect(renderMarkdown(parseMarkdown(rendered))).toBe(rendered)
	})

	it.each(['\u3000\u3000a', 'a\u00a0\nb', '[ a ](b) ![ c ](d)'])(
		'writes %j back unchanged',
		(input) => {
			expect(renderMarkdown(parseMarkdown(input))).toBe(input)
		},
	)

	it.each([
		['caf&#233;*(b)*', 'caf&#233;*(b)*'],
		['&shy;*(b)*', '&#173;*(b)*'],
		['*a*_b_', '*a*_b_'],
		['*a **b**c*', '*a __b__&#99;*'],
		['***a***b', '*__a__*&#98;'],
	])('writes %j as Markdown that reads back to the same tree', (input, rendered) => {
		const document = parseMarkdown(input)
		expect(renderMarkdown(document)).toBe(rendered)
		expect(parseMarkdown(rendered)).toEqual(document)
	})

	it.each([
		['&#xfeff;*(b)*', '\ufeff*(b)*'],
		['*a *b._.c_ d* e*', '*a _b.*.c* d_ e*'],
		['*a *b\u{1f600}_\u{1f600}c_ d* e*', '*a _b\u{1f600}*\u{1f600}c* d_ e*'],
		['x\n`a|b`|-\n---', 'x\n`a|b`&#124;-\n---'],
		['x\n<b c="\\|">|-\n---', 'x\n<b c="\\|">&#124;-\n---'],
	])('writes %j as a known limit of the round trip', (input, rendered) => {
		const document = parseMarkdown(input)
		expect(renderMarkdown(document)).toBe(rendered)
		expect(parseMarkdown(rendered)).not.toEqual(document)
	})

	it('writes the value of a block and of a tag verbatim', () => {
		expect(renderMarkdown(parseMarkdown(source))).toBe(source)
	})

	it('counts raw HTML as text and shows the tag with no partner as text', () => {
		const document = parseMarkdown(source)
		expect(flattenText(document)).toBe('<div>\n*a* &amp;\n</div>b <i c="&amp;"> d')
		expect(renderMarkdownHTML(document)).toBe(
			'<div>\n*a* &amp;\n</div><p>b &lt;i c="&amp;amp;"&gt; d</p>',
		)
	})

	it('folds and rewrites both nodes', () => {
		const document = parseMarkdown('<div>\n\na <i>')
		expect(foldMarkdownTree(document, countHandlers)).toBe(5)
		const [rewritten] = rewriteMarkdownDocument(document, (node) =>
			node.element === 'html' || node.element === 'tag' ? { ...node, value: '<hr>' } : node,
		)
		expect(renderMarkdown(rewritten)).toBe('<hr>\n\na <hr>')
		const [refused] = rewriteMarkdownDocument(document, (node) =>
			node.element === 'html'
				? { element: 'tag', value: '<b>' }
				: node.element === 'tag'
					? { element: 'html', value: '<b>' }
					: node,
		)
		expect(refused).toEqual(document)
	})
})

describe('parseMarkdown — cost', () => {
	it.each([...INLINE_LOADS, ...BLOCK_LOADS])(
		'parses $name at a cost that grows with its length',
		({ build }) => {
			expect(measureCostRatio(build, parseMarkdown)).toBeLessThan(COST_RATIO_LIMIT)
		},
	)

	it('parses short rows past the pad limit at a cost that grows with their length', () => {
		const short = measureCost(buildShortRows(768, 768), parseMarkdown)
		const long = measureCost(buildShortRows(3_072, 3_072), parseMarkdown)
		expect(long / short).toBeLessThan(COST_RATIO_LIMIT)
	})
})

describe('parseMarkdown — white space at line ends', () => {
	it('keeps a no-break space before a line break', () => {
		expect(flattenText(parseMarkdown('a\u00a0\nb'))).toBe('a\u00a0\nb')
		expect(flattenText(parseMarkdown('- a\nb\u00a0\nc'))).toBe('a\nb\u00a0\nc')
	})

	it('keeps the white space before a line break inside a code span', () => {
		expect(parseMarkdown('x `a \nb`').children).toEqual([
			{
				element: 'paragraph',
				children: [
					{ element: 'text', value: 'x ' },
					{ element: 'code', value: 'a  b' },
				],
			},
		])
	})

	it.each([
		['a \nb', 'a\nb'],
		['a\t\nb', 'a\nb'],
		['a  \t\nb', 'a\nb'],
		['- a\nb \nc', 'a\nb\nc'],
	])('drops the white space before the line break of %j', (input, text) => {
		const [document, spans] = parseMarkdownProvenance(input)
		expect(flattenText(document)).toBe(text)
		expect([...walkMarkdownNodes(document)].map((node) => node.element)).not.toContain('break')
		expect(listUnmappedElements(document, spans)).toEqual([])
	})

	it('spans the dropped run with the text after it', () => {
		const [document, spans] = parseMarkdownProvenance('`a` \nb')
		const [, text] = assertParagraphNode(document.children[0]).children
		expect(text).toEqual({ element: 'text', value: '\nb' })
		expect(text === undefined ? undefined : spans.get(text)).toEqual({ start: 3, end: 6 })
	})

	it('reads a run that ends in two spaces as a hard break that spans the whole run', () => {
		for (const run of ['  ', '    ', '\t  ']) {
			const [document, spans] = parseMarkdownProvenance(`a${run}\nb`)
			const [text, line] = assertParagraphNode(document.children[0]).children
			expect([text, line]).toEqual([{ element: 'text', value: 'a' }, { element: 'break' }])
			expect(line === undefined ? undefined : spans.get(line)?.start).toBe(1)
		}
	})

	it('strips no Unicode white space after a quote marker', () => {
		expect(flattenText(parseMarkdown('>\u00a0a'))).toBe('\u00a0a')
		expect(flattenText(parseMarkdown('>\ta'))).toBe('a')
	})
})

describe('parseLayout — definition lines', () => {
	it('reads one definition per line and keeps another line as text', () => {
		const structures = ['[Amount]: <42>', '[ref]: https://a.example/x_(y', '[a\\]b]: /u'].map(
			(input) => parseLayout(input).children.map((node) => node.structure),
		)
		expect(structures).toEqual([[], [], ['paragraph']])
	})

	it('strips one white space character of any kind after a quote marker', () => {
		expect(parseLayout('>\u00a0a').children).toEqual(parseLayout('> a').children)
	})
})

describe('parseInline — images', () => {
	it('parses ![alt](src) to an image node', () => {
		const image = parseInline('![alt](x.png)')[0]
		expect(image).toEqual({
			element: 'image',
			src: 'x.png',
			children: [{ element: 'text', value: 'alt' }],
		})
	})

	it('parses emphasis inside image alternative content', () => {
		const image = parseInline('![an *important* image](x.png)')[0]
		if (image?.element !== 'image') throw new Error(`expected image, got ${image?.element}`)
		expect(image.children.map((child) => child.element)).toEqual(['text', 'emphasis', 'text'])
		expect(inlineText(image.children)).toBe('an important image')
	})

	it('allows empty alternative content and an empty destination', () => {
		const image = parseInline('![]()')[0]
		expect(image).toEqual({ element: 'image', src: '', children: [] })
	})

	it('parses balanced brackets and destination escapes like links', () => {
		const image = parseInline('![a [b] c](x\\)y)')[0]
		if (image?.element !== 'image') throw new Error(`expected image, got ${image?.element}`)
		expect(inlineText(image.children)).toBe('a [b] c')
		expect(image.src).toBe('x)y')
	})

	it('leaves ![alt] without a destination as literal text', () => {
		const nodes = parseInline('before ![alt] after')
		expect(nodes).toEqual([{ element: 'text', value: 'before ![alt] after' }])
	})

	it('parses an image inside a link text', () => {
		const link = assertLinkNode(parseInline('[![alt](image.png)](page.html)')[0])
		expect(link.children).toEqual([
			{
				element: 'image',
				src: 'image.png',
				children: [{ element: 'text', value: 'alt' }],
			},
		])
	})

	it('parses an image inside a table cell', () => {
		const table = assertTableNode(firstBlock('| image |\n| --- |\n| ![alt](image.png) |'))
		expect(table.rows[0]?.[0]?.[0]).toEqual({
			element: 'image',
			src: 'image.png',
			children: [{ element: 'text', value: 'alt' }],
		})
	})
})

describe('parseMarkdown — hard breaks', () => {
	it('parses two or more trailing spaces before a paragraph newline as a hard break', () => {
		for (const spaces of ['  ', '   ', '    ']) {
			const paragraph = assertParagraphNode(firstBlock(`first${spaces}\nsecond`))
			expect(paragraph.children).toEqual([
				{ element: 'text', value: 'first' },
				{ element: 'break' },
				{ element: 'text', value: 'second' },
			])
		}
	})

	it('omits a hard break for trailing spaces at paragraph end', () => {
		const paragraph = assertParagraphNode(firstBlock('line  '))
		expect(paragraph.children).toEqual([{ element: 'text', value: 'line' }])
	})

	it('keeps backslash-newline literal because the scanner does not escape line endings', () => {
		const paragraph = assertParagraphNode(firstBlock('first\\\nsecond'))
		expect(paragraph.children).toEqual([{ element: 'text', value: 'first\\\nsecond' }])
	})
})

describe('parseMarkdown — lists', () => {
	it('parses a bulleted list (-, *, +) to an unordered list', () => {
		for (const bullet of ['-', '*', '+']) {
			const list = assertListNode(firstBlock(`${bullet} one\n${bullet} two`))
			expect(list.ordered).toBe(false)
			expect(list.items).toHaveLength(2)
		}
	})

	it('parses a numbered list (1. / 1)) to an ordered list carrying its start', () => {
		const list = assertListNode(firstBlock('3. three\n4. four'))
		expect(list.ordered).toBe(true)
		expect(list.start).toBe(3)
		expect(list.items).toHaveLength(2)
	})

	it('parses the closing-paren ordinal marker (1))', () => {
		const list = assertListNode(firstBlock('7) seven\n8) eight'))
		expect(list.ordered).toBe(true)
		expect(list.start).toBe(7)
	})

	it('parses a large 9-digit start ordinal via the integer contract', () => {
		const list = assertListNode(firstBlock('999999999. last\n1000000000. over'))
		expect(list.ordered).toBe(true)
		expect(list.start).toBe(999999999)
		// The second line's 10-digit ordinal no longer matches the marker regex (\d{1,9}),
		// so it is not a sibling list item — it stops the top loop after the first item.
		expect(list.items).toHaveLength(1)
	})

	it('nests a deeper-indented list inside its parent item', () => {
		const list = assertListNode(firstBlock('- parent\n  - child\n  - child2\n- sibling'))
		expect(list.items).toHaveLength(2)
		const nested = list.items[0]?.children.find((child) => child.element === 'list')
		expect(assertListNode(nested ?? { element: 'rule' }).items).toHaveLength(2)
	})

	it('nests a three-level indented list structurally correctly', () => {
		const list = assertListNode(firstBlock(buildDeepListInput(3, 'leaf')))
		const level2 = assertListNode(
			list.items[0]?.children.find((child) => child.element === 'list') ?? {
				element: 'rule',
			},
		)
		const level3 = assertListNode(
			level2.items[0]?.children.find((child) => child.element === 'list') ?? {
				element: 'rule',
			},
		)
		expect(inlineText(assertParagraphNode(level3.items[0]?.children[0]).children)).toBe('leaf')
	})

	it('carries each item content as inline text', () => {
		const list = assertListNode(firstBlock('- a **bold** item'))
		expect(inlineText(assertParagraphNode(list.items[0]?.children[0]).children)).toBe('a bold item')
	})

	it('splits a blank-line-separated continuation into two paragraphs within one item', () => {
		const list = assertListNode(firstBlock('- para line\n\n  more para'))
		expect(list.items).toHaveLength(1)
		expect(list.items[0]?.children.map((child) => child.element)).toEqual([
			'paragraph',
			'paragraph',
		])
		expect(inlineText(assertParagraphNode(list.items[0]?.children[0]).children)).toBe('para line')
		expect(inlineText(assertParagraphNode(list.items[0]?.children[1]).children)).toBe('more para')
	})

	it('gathers a lazy continuation line into the same item', () => {
		const list = assertListNode(firstBlock('- one\ncontinued'))
		expect(list.items).toHaveLength(1)
		expect(inlineText(assertParagraphNode(list.items[0]?.children[0]).children)).toBe(
			'one\ncontinued',
		)
	})
})

describe('parseMarkdown — a line of Unicode white space', () => {
	it('counts as blank, so an item that holds only a line separator is empty', () => {
		expect(assertListNode(firstBlock('- \u2028')).items).toEqual([
			{ element: 'entry', children: [] },
		])
	})
})

describe('parseMarkdown — GFM tables', () => {
	const source = '| Name | Age |\n| :--- | ---: |\n| Ada | 36 |\n| Grace | 45 |'

	it('ends a table at the first row past the pad limit', () => {
		const { children } = parseMarkdown(buildShortRows(1_025, 515))
		expect(assertTableNode(children[0]).rows).toHaveLength(513)
		expect(children.slice(1)).toEqual([
			{ element: 'paragraph', children: [{ element: 'text', value: '|a|\n|a|' }] },
		])
	})

	it('counts no added cell for a row wider than the header', () => {
		const wide = `${'|a'.repeat(2_049)}|\n`
		const { children } = parseMarkdown(`${buildShortRows(1_025, 0)}${wide}${'|a|\n'.repeat(516)}`)
		expect(assertTableNode(children[0]).rows).toHaveLength(514)
	})

	it('parses a header + delimiter + rows into a table node', () => {
		const table = assertTableNode(firstBlock(source))
		expect(table.header.map(inlineText)).toEqual(['Name', 'Age'])
		expect(table.rows).toHaveLength(2)
		expect(table.rows.map((row) => row.map(inlineText))).toEqual([
			['Ada', '36'],
			['Grace', '45'],
		])
	})

	it('reads per-column alignment from the delimiter row (all four combinations)', () => {
		const table = assertTableNode(
			firstBlock('| l | c | r | n |\n| :- | :-: | -: | - |\n| 1 | 2 | 3 | 4 |'),
		)
		expect(table.align).toEqual(['left', 'center', 'right', null])
	})

	it('rejects a table whose delimiter cell count differs from the header (GFM §4.10)', () => {
		expect(firstBlock('| a | b |\n| :- |').element).toBe('paragraph')
		expect(firstBlock('| a |\n| :- | -: |').element).toBe('paragraph')
	})

	it('parses inline content inside a cell', () => {
		const table = assertTableNode(firstBlock('| api | kind |\n| - | - |\n| `parse` | function |'))
		expect(table.rows[0]?.[0]?.[0]?.element).toBe('code')
	})

	it('pads a short body row to the header column count', () => {
		const table = assertTableNode(firstBlock('| a | b | c |\n| - | - | - |\n| 1 |'))
		expect(table.rows[0]).toHaveLength(3)
		expect(table.rows[0]?.map(inlineText)).toEqual(['1', '', ''])
	})

	it('truncates a long body row to the header column count', () => {
		const table = assertTableNode(firstBlock('| a | b |\n| - | - |\n| 1 | 2 | 3 | 4 |'))
		expect(table.rows[0]).toHaveLength(2)
		expect(table.rows[0]?.map(inlineText)).toEqual(['1', '2'])
	})

	it('treats an escaped pipe inside a cell as literal, not a separator', () => {
		const table = assertTableNode(firstBlock('| a | b |\n| - | - |\n| x\\|y | z |'))
		expect(table.rows[0]?.map(inlineText)).toEqual(['x|y', 'z'])
	})

	it('parses a table without outer pipes', () => {
		const table = assertTableNode(firstBlock('a | b\n- | -\n1 | 2'))
		expect(table.header.map(inlineText)).toEqual(['a', 'b'])
		expect(table.rows.map((row) => row.map(inlineText))).toEqual([['1', '2']])
	})

	it('parses a header-only table (no body rows)', () => {
		const table = assertTableNode(firstBlock('| a | b |\n| - | - |'))
		expect(table.header.map(inlineText)).toEqual(['a', 'b'])
		expect(table.rows).toEqual([])
	})

	it('parses a single-column table', () => {
		const table = assertTableNode(firstBlock('| only |\n| - |\n| x |'))
		expect(table.header.map(inlineText)).toEqual(['only'])
		expect(table.rows.map((row) => row.map(inlineText))).toEqual([['x']])
	})

	it('keeps a lone pipe line without a delimiter row as a paragraph', () => {
		expect(firstBlock('| a | b |\njust text').element).toBe('paragraph')
	})
})

describe('parseMarkdown — fenced code blocks', () => {
	it('parses a ```lang block, preserving content verbatim and capturing the language', () => {
		const block = assertCodeBlockNode(firstBlock('```ts\nconst x = *1*\nif (x) y()\n```'))
		expect(block.lang).toBe('ts')
		expect(block.code).toBe('const x = *1*\nif (x) y()')
	})

	it('omits the language when the fence has no info string', () => {
		expect(assertCodeBlockNode(firstBlock('```\nplain\n```')).lang).toBeUndefined()
	})

	it('keeps the whole info string of a fence in lang and meta', () => {
		expect(firstBlock('```ts title="Harbor"  {1,3}\nx\n```')).toEqual({
			element: 'fence',
			lang: 'ts',
			meta: 'title="Harbor"  {1,3}',
			code: 'x',
		})
		expect(Object.keys(firstBlock('```ts\nx\n```'))).not.toContain('meta')
	})

	it.each([
		'```ts title="a \\\\ b" \\&amp; &lt;\n```',
		'~~~~ts a`b ~~~\n```\n~~~\n~~~~',
		'``` ts a&#96;b&#10;c\nx\n```',
		'~~~ ~ `\nx\n~~~',
		'- a\n\n  ```ts a b\n  x\n  ```',
		'> ~~~ts `a`\n> x\n> ~~~',
	])('reads back the info string renderMarkdown writes for %j', (source) => {
		const document = parseMarkdown(source)
		const fences = [...walkMarkdownNodes(document)].filter((node) => node.element === 'fence')
		expect(fences).toHaveLength(1)
		expect(fences[0]).toHaveProperty('meta')
		expect(parseMarkdown(renderMarkdown(document))).toEqual(document)
	})

	it('keeps an ampersand that opens no reference before one that does', () => {
		expect(inlineText(parseInline('a &x &amp; &#60;b'))).toBe('a &x & <b')
	})

	it('decodes a character reference in an inline address one time', () => {
		expect(assertLinkNode(parseInline('[a](x?b&amp;c)')[0]).href).toBe('x?b&c')
		expect(assertLinkNode(parseInline('[a](x?b\\&amp;c)')[0]).href).toBe('x?b&amp;c')
	})

	it('preserves markdown literally inside a code block', () => {
		const block = assertCodeBlockNode(firstBlock('```\n# not a heading\n- not a list\n```'))
		expect(block.code).toBe('# not a heading\n- not a list')
	})

	it('supports a ~~~ fence too', () => {
		expect(firstBlock('~~~\ncode\n~~~').element).toBe('fence')
	})

	it('runs an unterminated fence to EOF, capturing all remaining lines as code', () => {
		const block = assertCodeBlockNode(firstBlock('```ts\nline one\nline two'))
		expect(block.code).toBe('line one\nline two')
		expect(block.lang).toBe('ts')
	})

	it('closes on a longer closing-fence run than the opener', () => {
		const block = assertCodeBlockNode(firstBlock('```\ncode\n`````'))
		expect(block.code).toBe('code')
	})

	it('closes on a closing fence with trailing whitespace', () => {
		const block = assertCodeBlockNode(firstBlock('```\ncode\n```   '))
		expect(block.code).toBe('code')
	})

	it('ignores a tilde run inside a backtick fence and vice versa', () => {
		const backtickBlock = assertCodeBlockNode(firstBlock('```\ncode\n~~~\nmore'))
		expect(backtickBlock.code).toBe('code\n~~~\nmore')
		const tildeBlock = assertCodeBlockNode(firstBlock('~~~\ncode\n```\nmore'))
		expect(tildeBlock.code).toBe('code\n```\nmore')
	})
})

describe('parseMarkdown — thematic breaks', () => {
	it('parses ---, ***, ___ as a thematic break', () => {
		for (const rule of ['---', '***', '___']) {
			expect(firstBlock(rule).element).toBe('rule')
		}
	})

	it('parses a spaced thematic break variant (- - -)', () => {
		expect(firstBlock('- - -').element).toBe('rule')
	})

	it('parses a two-character run (--) as a paragraph rather than a thematic break', () => {
		expect(firstBlock('--').element).toBe('paragraph')
	})

	it('parses a single dash followed by a space as a list item rather than a thematic break', () => {
		expect(firstBlock('- item').element).toBe('list')
	})
})

describe('parseMarkdown — blockquotes', () => {
	it('parses > lines into a blockquote of nested blocks', () => {
		expect(
			assertBlockquoteNode(firstBlock('> a quoted line\n> over two')).children[0]?.element,
		).toBe('paragraph')
	})

	it('joins multiple > lines into one paragraph inside the blockquote', () => {
		const quote = assertBlockquoteNode(firstBlock('> line one\n> line two'))
		expect(inlineText(assertParagraphNode(quote.children[0]).children)).toBe('line one\nline two')
	})

	it('nests a heading inside a blockquote', () => {
		expect(assertBlockquoteNode(firstBlock('> ## quoted heading')).children[0]?.element).toBe(
			'heading',
		)
	})

	it('nests a blockquote two levels deep with correct AST shape', () => {
		const outer = assertBlockquoteNode(firstBlock('> > inner text'))
		const inner = assertBlockquoteNode(outer.children[0] ?? { element: 'rule' })
		expect(inlineText(assertParagraphNode(inner.children[0]).children)).toBe('inner text')
	})

	it('nests a blockquote three levels deep with correct AST shape', () => {
		const level1 = assertBlockquoteNode(firstBlock(buildDeepQuoteInput(3, 'deep leaf')))
		const level2 = assertBlockquoteNode(level1.children[0] ?? { element: 'rule' })
		const level3 = assertBlockquoteNode(level2.children[0] ?? { element: 'rule' })
		expect(inlineText(assertParagraphNode(level3.children[0]).children)).toBe('deep leaf')
	})

	it('ends the blockquote when a line is no longer prefixed with >', () => {
		const blocks = parseMarkdown('> quoted\nnot quoted').children
		expect(blocks.map((block) => block.element)).toEqual(['blockquote', 'paragraph'])
	})
})

describe('parseMarkdown — MAX_DEPTH recursion cap (block phase)', () => {
	it('degrades a blockquote nested past MAX_DEPTH to one literal paragraph', () => {
		const document = parseMarkdown(buildDeepQuoteInput(100, 'too deep'))
		// The outer 63 levels still nest normally; the recursion caps at MAX_DEPTH=64 and
		// the remaining lines degrade to a single literal paragraph rather than recursing
		// further, so the resulting AST never throws and stays bounded.
		expect(document.children).toHaveLength(1)
		const node = readQuoteLeaf(document.children[0], 200)
		expect(node?.element).toBe('paragraph')
	})

	it('pins the exact blockquote nesting depth MAX_DEPTH(=64) caps at', () => {
		const document = parseMarkdown(buildDeepQuoteInput(100, 'too deep'))
		const depth = countQuoteDepth(document.children[0])
		expect(depth).toBe(64)
	})

	it('caps at the MAX_DEPTH @orkestrel/html declares and exports no copy of it', () => {
		const document = parseMarkdown(buildDeepQuoteInput(MAX_DEPTH * 2, 'too deep'))
		expect(countQuoteDepth(document.children[0])).toBe(MAX_DEPTH)
		expect(Object.keys(core)).not.toContain('MAX_DEPTH')
	})

	it('degrades a deeply indented nested list past MAX_DEPTH without throwing', () => {
		expect(() => parseMarkdown(buildDeepListInput(200, 'leaf'))).not.toThrow()
	})

	it('pins deep-list degradation at MAX_DEPTH and retains the residual source', () => {
		const [node, depth] = readListChain(firstBlock(buildDeepListInput(100, 'leaf')))
		const paragraph = assertParagraphNode(node)
		const residual = inlineText(paragraph.children)
		expect(depth).toBe(MAX_DEPTH)
		expect(residual.startsWith('\n- ')).toBe(true)
		expect(residual.endsWith('leaf')).toBe(true)
	})
})

describe('parseMarkdown — total / malformed input never throws', () => {
	const cases = malformedCases.map((markdown, index) => ({
		index,
		markdown,
		preview: JSON.stringify(markdown.slice(0, 24)),
	}))

	it.for(cases)('parses $preview ($index) without throwing', ({ markdown }) => {
		expect(() => parseMarkdown(markdown)).not.toThrow()
	})

	it('produces an empty document for blank-only input (total)', () => {
		expect(parseMarkdown('\n\n  \n').children).toEqual([])
	})

	it('returns a document whose children carry the parsed blocks', () => {
		const document = parseMarkdown('# hi')
		expect(document.element).toBe('document')
		expect(document.children).toHaveLength(1)
	})

	it('dispatches each line to its block kind', () => {
		const doc = parseMarkdown('# h\n\npara\n\n- item\n\n> quote')
		expect(doc.children.map((block) => block.element)).toEqual([
			'heading',
			'paragraph',
			'list',
			'blockquote',
		])
	})

	it('parses a long emphasis-marker run quickly (linear-time, no ReDoS)', () => {
		const start = performance.now()
		parseMarkdown('a'.repeat(20_000) + '*'.repeat(20_000))
		expect(performance.now() - start).toBeLessThan(1000)
	})

	it('parses a pathologically deep blockquote (10,000 levels) without throwing', () => {
		expect(() => parseMarkdown(buildDeepQuoteInput(10_000)).children.length).not.toThrow()
	})

	it('parses a pathologically deep indented list (2,000 levels) without throwing', () => {
		expect(() => parseMarkdown(buildDeepListInput(2_000)).children.length).not.toThrow()
	})

	it('parses a pathologically deep emphasis/link chain (10,000 levels) without throwing', () => {
		expect(() => parseMarkdown(buildDeepEmphasisInput(10_000)).children.length).not.toThrow()
	})
})

describe('parseInline — coalescing and mixed runs', () => {
	it('coalesces and parses a mixed inline run', () => {
		const nodes = parseInline('a **b** `c` [d](e)')
		expect(nodes.map((node) => node.element)).toEqual([
			'text',
			'emphasis',
			'text',
			'code',
			'text',
			'link',
		])
	})
})

describe('parseInline — MAX_DEPTH recursion cap', () => {
	it('collapses a pathologically nested emphasis and image chain below its raw depth without throwing', () => {
		const nodes = parseInline(buildDeepEmphasisInput(200, 'leaf'))
		expect(nodes).toHaveLength(1)
	})

	it('preserves leaf text across a modest-depth 3-level emphasis and link chain', () => {
		const nodes = parseInline(buildDeepEmphasisInput(3, 'leaf'))
		expect(inlineText(nodes)).toContain('leaf')
	})
})

describe('parseMarkdown — line endings', () => {
	const markdown = '# Title\n\n- a\n- b\n\n> quote'

	it('parses CRLF input to the same AST as LF input', () => {
		const crlf = markdown.replace(/\n/g, '\r\n')
		expect(parseMarkdown(crlf)).toEqual(parseMarkdown(markdown))
	})

	it('parses lone-CR input to the same AST as LF input', () => {
		const cr = markdown.replace(/\n/g, '\r')
		expect(parseMarkdown(cr)).toEqual(parseMarkdown(markdown))
	})
})

describe('parseMarkdown — round-trip over a self-contained composite document', () => {
	// One inline fixture exercising every construct this parser supports, proving it
	// handles a realistic WHOLE document (not one construct at a time alone) — no disk
	// reads.
	const markdown = [
		'# Title',
		'',
		'An intro with **bold**, _italic_, `code`, and a [link](./guide.md).',
		'',
		'## Section',
		'',
		'- one',
		'- two',
		'  - nested',
		'',
		'1. first',
		'2. second',
		'',
		'| Name | Kind |',
		'| :--- | ---: |',
		'| `parse` | function |',
		'',
		'```ts',
		'const x = 1',
		'```',
		'',
		'> a quoted line',
		'',
		'---',
	].join('\n')
	const document = parseMarkdown(markdown)

	it('parses the composite document into the expected ordered top-level structure', () => {
		expect(document.element).toBe('document')
		expect(document.children.map((block) => block.element)).toEqual([
			'heading',
			'paragraph',
			'heading',
			'list',
			'list',
			'table',
			'fence',
			'blockquote',
			'rule',
		])
	})

	it('finds the H1 title as the first heading', () => {
		const heading = assertHeadingNode(firstBlock(markdown))
		expect(heading.level).toBe(1)
		expect(inlineText(heading.children)).toBe('Title')
	})
})

describe('parseBlocks', () => {
	it('preserves paragraph fence and quote boundaries across a wide source', () => {
		// Base: cc01cc6:src/core/parsers.ts:71.
		const source = 'paragraph\n\n```\ncode\n```\n> quote\n\n'.repeat(50_000)
		const blocks = parseBlocks(splitLines(source), 0)
		expect(blocks).toHaveLength(150_000)
		expect(blocks.slice(0, 3)).toEqual([
			{ element: 'paragraph', children: [{ element: 'text', value: 'paragraph' }] },
			{ element: 'fence', code: 'code' },
			{
				element: 'blockquote',
				children: [{ element: 'paragraph', children: [{ element: 'text', value: 'quote' }] }],
			},
		])
		expect(blocks.slice(-3)).toEqual(blocks.slice(0, 3))
	})

	it('honors the depth parameter — parseBlocks(lines, MAX_DEPTH) degrades to one literal paragraph', () => {
		const blocks = parseBlocks(splitLines('# heading\nplain'), MAX_DEPTH)
		expect(blocks).toHaveLength(1)
		expect(blocks[0]?.element).toBe('paragraph')
	})

	it('returns an empty array for empty input at depth MAX_DEPTH', () => {
		expect(parseBlocks([], MAX_DEPTH)).toEqual([])
	})

	it('parses normally below MAX_DEPTH', () => {
		const blocks = parseBlocks(splitLines('# h\npara'), 0)
		expect(blocks.map((block) => block.element)).toEqual(['heading', 'paragraph'])
	})
})

describe('parseMarkdownProvenance — original-source spans', () => {
	it('retains span insertion order from inline text through the document', () => {
		// Base: cc01cc6:src/core/parsers.ts:113,126,233.
		const [, spans] = parseMarkdownProvenance('# H')
		expect(Array.from(spans.keys(), (node) => node.element)).toEqual([
			'text',
			'heading',
			'document',
		])
	})

	it('records the document span through a trailing terminator', () => {
		const markdown = '# Head\n'
		const [document, spans] = parseMarkdownProvenance(markdown)
		const span = spans.get(document)
		if (span === undefined) throw new Error('expected a document span')
		expect(markdown.slice(span.start, span.end)).toBe(markdown)
	})

	it('spans the whole input on the document a handle-free parse returns', () => {
		const [document, spans] = parseMarkdownProvenance('# Title\n\nA **bold** word.')
		expect(spans.get(document)).toEqual({ start: 0, end: 25 })
	})

	it('records heading and heading-text spans', () => {
		const markdown = '  ## Head ##  '
		const [document, spans] = parseMarkdownProvenance(markdown)
		const heading = assertHeadingNode(document.children[0])
		const headingSpan = spans.get(heading)
		const text = heading.children[0]
		const textSpan = text === undefined ? undefined : spans.get(text)
		if (headingSpan === undefined || textSpan === undefined)
			throw new Error('expected heading spans')
		expect(markdown.slice(headingSpan.start, headingSpan.end)).toBe(markdown)
		expect(markdown.slice(textSpan.start, textSpan.end)).toBe('Head')
	})

	it('records paragraph and coalesced text spans over consumed spelling', () => {
		const markdown = '  escaped \\* text  '
		const [document, spans] = parseMarkdownProvenance(markdown)
		const paragraph = assertParagraphNode(document.children[0])
		const text = paragraph.children[0]
		const paragraphSpan = spans.get(paragraph)
		const textSpan = text === undefined ? undefined : spans.get(text)
		if (paragraphSpan === undefined || textSpan === undefined)
			throw new Error('expected paragraph spans')
		expect(markdown.slice(paragraphSpan.start, paragraphSpan.end)).toBe(markdown)
		expect(markdown.slice(textSpan.start, textSpan.end)).toBe('escaped \\* text')
	})

	it('records blockquote and nested block spans', () => {
		const markdown = '> quote\n> **bold**'
		const [document, spans] = parseMarkdownProvenance(markdown)
		const quote = assertBlockquoteNode(document.children[0])
		const paragraph = assertParagraphNode(quote.children[0])
		const quoteSpan = spans.get(quote)
		const paragraphSpan = spans.get(paragraph)
		if (quoteSpan === undefined || paragraphSpan === undefined)
			throw new Error('expected blockquote spans')
		expect(markdown.slice(quoteSpan.start, quoteSpan.end)).toBe(markdown)
		expect(markdown.slice(paragraphSpan.start, paragraphSpan.end)).toBe('quote\n> **bold**')
	})

	it('records list and list-item spans through indented and lazy continuations', () => {
		const markdown = '- item\n  indented\nlazy\n- next'
		const [document, spans] = parseMarkdownProvenance(markdown)
		const list = assertListNode(document.children[0])
		const first = list.items[0]
		const second = list.items[1]
		const listSpan = spans.get(list)
		const firstSpan = first === undefined ? undefined : spans.get(first)
		const secondSpan = second === undefined ? undefined : spans.get(second)
		if (listSpan === undefined || firstSpan === undefined || secondSpan === undefined)
			throw new Error('expected list spans')
		expect(markdown.slice(listSpan.start, listSpan.end)).toBe(markdown)
		expect(markdown.slice(firstSpan.start, firstSpan.end)).toBe('- item\n  indented\nlazy')
		expect(markdown.slice(secondSpan.start, secondSpan.end)).toBe('- next')
	})

	it('preserves spans through nested-list and blank-continuation branches', () => {
		const nestedMarkdown = '- parent\n  - child'
		const [nestedDocument, nestedSpans] = parseMarkdownProvenance(nestedMarkdown)
		const outer = assertListNode(nestedDocument.children[0])
		const nested = assertListNode(outer.items[0]?.children[1])
		const nestedItem = nested.items[0]
		const nestedSpan = nestedSpans.get(nested)
		const nestedItemSpan = nestedItem === undefined ? undefined : nestedSpans.get(nestedItem)
		if (nestedSpan === undefined || nestedItemSpan === undefined)
			throw new Error('expected nested-list spans')
		expect(nestedMarkdown.slice(nestedSpan.start, nestedSpan.end)).toBe('- child')
		expect(nestedMarkdown.slice(nestedItemSpan.start, nestedItemSpan.end)).toBe('- child')

		const continuationMarkdown = '- first\n\n  second'
		const [continuationDocument, continuationSpans] = parseMarkdownProvenance(continuationMarkdown)
		const list = assertListNode(continuationDocument.children[0])
		const item = list.items[0]
		const itemSpan = item === undefined ? undefined : continuationSpans.get(item)
		if (itemSpan === undefined) throw new Error('expected a blank-continuation span')
		expect(continuationMarkdown.slice(itemSpan.start, itemSpan.end)).toBe(continuationMarkdown)
	})

	it('records table and cell-inline spans through escaped pipes', () => {
		const markdown = '| head |\n| --- |\n| a\\|b |'
		const [document, spans] = parseMarkdownProvenance(markdown)
		const table = assertTableNode(document.children[0])
		const header = table.header[0]?.[0]
		const cell = table.rows[0]?.[0]?.[0]
		const tableSpan = spans.get(table)
		const headerSpan = header === undefined ? undefined : spans.get(header)
		const cellSpan = cell === undefined ? undefined : spans.get(cell)
		if (tableSpan === undefined || headerSpan === undefined || cellSpan === undefined)
			throw new Error('expected table spans')
		expect(markdown.slice(tableSpan.start, tableSpan.end)).toBe(markdown)
		expect(markdown.slice(headerSpan.start, headerSpan.end)).toBe('head')
		expect(markdown.slice(cellSpan.start, cellSpan.end)).toBe('a\\|b')
	})

	it('records fenced-code and thematic-break spans', () => {
		const markdown = '```ts\ncode\n```\n---'
		const [document, spans] = parseMarkdownProvenance(markdown)
		const fence = assertCodeBlockNode(document.children[0])
		const rule = document.children[1]
		const fenceSpan = spans.get(fence)
		const ruleSpan = rule === undefined ? undefined : spans.get(rule)
		if (fenceSpan === undefined || ruleSpan === undefined)
			throw new Error('expected leaf block spans')
		expect(markdown.slice(fenceSpan.start, fenceSpan.end)).toBe('```ts\ncode\n```')
		expect(markdown.slice(ruleSpan.start, ruleSpan.end)).toBe('---')
	})

	it('runs an unclosed fence span through the original input end', () => {
		const markdown = '```ts\r\ncode\r\n'
		const [document, spans] = parseMarkdownProvenance(markdown)
		const fence = assertCodeBlockNode(document.children[0])
		const span = spans.get(fence)
		if (span === undefined) throw new Error('expected an unclosed-fence span')
		expect(markdown.slice(span.start, span.end)).toBe(markdown)
	})

	it('records emphasis, code-span, link, image, and descendant text spans', () => {
		const markdown = '**bold** `code` [link](target) ![alt](image)'
		const [document, spans] = parseMarkdownProvenance(markdown)
		const paragraph = assertParagraphNode(document.children[0])
		const emphasis = assertEmphasisNode(paragraph.children[0])
		const code = assertCodeSpanNode(paragraph.children[2])
		const link = assertLinkNode(paragraph.children[4])
		const image = paragraph.children[6]
		if (image?.element !== 'image') throw new Error('expected an image node')
		const emphasisSpan = spans.get(emphasis)
		const codeSpan = spans.get(code)
		const linkSpan = spans.get(link)
		const imageSpan = spans.get(image)
		const bold = emphasis.children[0]
		const label = link.children[0]
		const alt = image.children[0]
		const boldSpan = bold === undefined ? undefined : spans.get(bold)
		const labelSpan = label === undefined ? undefined : spans.get(label)
		const altSpan = alt === undefined ? undefined : spans.get(alt)
		if (
			emphasisSpan === undefined ||
			codeSpan === undefined ||
			linkSpan === undefined ||
			imageSpan === undefined ||
			boldSpan === undefined ||
			labelSpan === undefined ||
			altSpan === undefined
		)
			throw new Error('expected inline spans')
		expect(markdown.slice(emphasisSpan.start, emphasisSpan.end)).toBe('**bold**')
		expect(markdown.slice(codeSpan.start, codeSpan.end)).toBe('`code`')
		expect(markdown.slice(linkSpan.start, linkSpan.end)).toBe('[link](target)')
		expect(markdown.slice(imageSpan.start, imageSpan.end)).toBe('![alt](image)')
		expect(markdown.slice(boldSpan.start, boldSpan.end)).toBe('bold')
		expect(markdown.slice(labelSpan.start, labelSpan.end)).toBe('link')
		expect(markdown.slice(altSpan.start, altSpan.end)).toBe('alt')
	})

	it('assigns the whole trailing-space run and CRLF terminator to a hard break', () => {
		const markdown = 'start   \r\nend'
		const [document, spans] = parseMarkdownProvenance(markdown)
		const paragraph = assertParagraphNode(document.children[0])
		const lineBreak = paragraph.children[1]
		if (lineBreak?.element !== 'break') throw new Error('expected a hard break')
		const span = spans.get(lineBreak)
		if (span === undefined) throw new Error('expected a hard-break span')
		expect(markdown.slice(span.start, span.end)).toBe('   \r\n')
	})

	it('keeps every composite node value byte-identical to the pre-threading parse', () => {
		const markdown = [
			'# Head',
			'',
			'Plain \\*literal\\* **bold** `code` [link](target) ![alt](image)  ',
			'next',
			'',
			'> quote',
			'',
			'- item',
			'  continuation',
			'',
			'| head |',
			'| --- |',
			'| cell |',
			'',
			'```ts',
			'code',
			'```',
			'',
			'---',
		].join('\n')
		const [document, spans] = parseMarkdownProvenance(markdown)
		expect(JSON.stringify(document)).toBe(
			'{"element":"document","children":[{"element":"heading","level":1,"children":[{"element":"text","value":"Head"}]},{"element":"paragraph","children":[{"element":"text","value":"Plain *literal* "},{"element":"emphasis","strong":true,"children":[{"element":"text","value":"bold"}]},{"element":"text","value":" "},{"element":"code","value":"code"},{"element":"text","value":" "},{"element":"link","href":"target","children":[{"element":"text","value":"link"}]},{"element":"text","value":" "},{"element":"image","src":"image","children":[{"element":"text","value":"alt"}]},{"element":"break"},{"element":"text","value":"next"}]},{"element":"blockquote","children":[{"element":"paragraph","children":[{"element":"text","value":"quote"}]}]},{"element":"list","ordered":false,"start":1,"items":[{"element":"entry","children":[{"element":"paragraph","children":[{"element":"text","value":"item\\ncontinuation"}]}]}]},{"element":"table","header":[[{"element":"text","value":"head"}]],"rows":[[[{"element":"text","value":"cell"}]]],"align":[null]},{"element":"fence","lang":"ts","code":"code"},{"element":"rule"}]}',
		)
		for (const node of walkMarkdownNodes(document)) expect(spans.has(node)).toBe(true)
		const nodes = new Set(walkMarkdownNodes(document))
		expect([...spans.keys()].every((node) => nodes.has(node))).toBe(true)
	})
})

describe('parseMarkdownProvenance — a span for every block', () => {
	it.each(TAB_BLOCKS)(
		'records a span for a tab-indented $name whose first line a list strip padded',
		({ block }) => {
			for (const opener of ['- a', '1. a']) {
				const markdown = `${opener}\n\n${block}`
				const [document, spans] = parseMarkdownProvenance(markdown)
				const child = assertListNode(document.children[0]).items[0]?.children[1]
				const span = child === undefined ? undefined : spans.get(child)
				expect(span).toEqual({ start: opener.length + 2, end: markdown.length })
				expect(listUnmappedElements(document, spans)).toEqual([])
			}
		},
	)

	it('yields the same block from the lines of its span under the same container', () => {
		for (const opener of ['- a', '1. a']) {
			const markdown = [opener, ...TAB_BLOCKS.map((row) => row.block)].join('\n\n')
			const [document, spans] = parseMarkdownProvenance(markdown)
			const blocks = assertListNode(document.children[0]).items[0]?.children.slice(1) ?? []
			expect(blocks).toHaveLength(TAB_BLOCKS.length)
			for (const block of blocks) {
				const span = spans.get(block)
				const lines = span === undefined ? '' : markdown.slice(span.start, span.end)
				const again = assertListNode(parseMarkdown(`${opener}\n\n${lines}`).children[0])
				expect(again.items[0]?.children[1]).toEqual(block)
			}
		}
	})

	it('records a span for a block after a list marker and two tabs', () => {
		const markdown = '-\t\tword'
		const [document, spans] = parseMarkdownProvenance(markdown)
		const paragraph = assertParagraphNode(
			assertListNode(document.children[0]).items[0]?.children[0],
		)
		const text = paragraph.children[0]
		expect(spans.get(paragraph)).toEqual({ start: 1, end: 7 })
		expect(text).toEqual({ element: 'text', value: 'word' })
		expect(text === undefined ? undefined : spans.get(text)).toEqual({ start: 3, end: 7 })
	})

	it('keeps the span of a block when a nested list strips part of the padding', () => {
		const markdown = '100. - a\n\n\t\t```\n\t\tx\n\t\t```'
		const [document, spans] = parseMarkdownProvenance(markdown)
		const nested = assertListNode(assertListNode(document.children[0]).items[0]?.children[0])
		const fence = assertCodeBlockNode(nested.items[0]?.children[1])
		const span = spans.get(fence)
		expect(fence.code).toBe(' x')
		expect(span === undefined ? '' : markdown.slice(span.start, span.end)).toBe(
			'\t```\n\t\tx\n\t\t```',
		)
	})

	it('records a span for a tab-indented fence in a list item', () => {
		const markdown = '- a\n\n\t```\n\tx\n\t```\n\nafter'
		const [document, spans] = parseMarkdownProvenance(markdown)
		const fence = assertCodeBlockNode(assertListNode(document.children[0]).items[0]?.children[1])
		const span = spans.get(fence)
		expect(span === undefined ? '' : markdown.slice(span.start, span.end)).toBe('\t```\n\tx\n\t```')
	})

	it('records a span for a tab-indented table in an ordered list item', () => {
		const markdown = '1. a\n\n\t| h |\n\t| - |\n\t| x |\n\nafter'
		const [document, spans] = parseMarkdownProvenance(markdown)
		const table = assertTableNode(assertListNode(document.children[0]).items[0]?.children[1])
		const span = spans.get(table)
		expect(span === undefined ? '' : markdown.slice(span.start, span.end)).toBe(
			'\t| h |\n\t| - |\n\t| x |',
		)
	})

	it('records a span for a tab-indented block in a list inside a quote', () => {
		const markdown = '> - a\n>\n> \t```\n> \tx\n> \t```'
		const [document, spans] = parseMarkdownProvenance(markdown)
		const list = assertListNode(assertBlockquoteNode(document.children[0]).children[0])
		const fence = assertCodeBlockNode(list.items[0]?.children[1])
		const span = spans.get(fence)
		expect(span === undefined ? '' : markdown.slice(span.start, span.end)).toBe(
			'\t```\n> \tx\n> \t```',
		)
	})

	it('records a span for an open fence whose last quoted line is a bare marker', () => {
		const markdown = '> ```\n> a\n>'
		const [document, spans] = parseMarkdownProvenance(markdown)
		const fence = assertCodeBlockNode(assertBlockquoteNode(document.children[0]).children[0])
		expect(fence.code).toBe('a\n')
		expect(spans.get(fence)).toEqual({ start: 2, end: markdown.length })
	})

	it('records a span for every node of a list chain past the cap', () => {
		expect(
			listUnmappedElements(...parseMarkdownProvenance(buildDeepListInput(MAX_DEPTH + 6, 'leaf'))),
		).toEqual([])
	})

	it('records a span for an item at the cap whose first line is empty', () => {
		const quote = '> '.repeat(MAX_DEPTH - 1)
		expect(listUnmappedElements(...parseMarkdownProvenance(`${quote}-\n${quote}  text`))).toEqual(
			[],
		)
	})
})

describe('parseMarkdownProvenance — uncapped final tree', () => {
	it('retains the deepest text span and walks to its node', () => {
		const markdown = buildDeepQuoteInput(70, 'leaf')
		const [document, spans] = parseMarkdownProvenance(markdown)
		const first = document.children[0]
		if (first === undefined) throw new Error('expected a nested quote')
		const leaf = readQuoteLeaf(first, 100)
		const text = assertParagraphNode(leaf).children[0]
		if (text?.element !== 'text') throw new Error('expected the deepest text')
		expect([...walkMarkdownNodes(document)].at(-1)).toBe(text)
		expect(spans.get(text)?.end).toBe(markdown.length)
		expect(spans.has(text)).toBe(true)
	})
})

describe('parseFence', () => {
	it('parses a backtick fence with a language tag', () => {
		expect(parseFence('```ts\nconst x = 1\n```')).toEqual({
			language: 'ts',
			text: 'const x = 1',
		})
	})

	it('parses a tilde fence with a language tag and extra info-string words', () => {
		expect(parseFence('~~~python title="demo"\nprint(1)\n~~~')).toEqual({
			language: 'python',
			text: 'print(1)',
		})
	})

	it('omits the language key when the fence has no info string', () => {
		const backtick = parseFence('```\nhello\n```')
		expect(backtick).toEqual({ text: 'hello' })
		if (backtick === undefined) throw new Error('expected fence block')
		expect('language' in backtick).toBe(false)

		const tilde = parseFence('~~~\nhello\n~~~')
		expect(tilde).toEqual({ text: 'hello' })
		if (tilde === undefined) throw new Error('expected fence block')
		expect('language' in tilde).toBe(false)
	})

	it('supports longer fence runs containing shorter inner fences', () => {
		expect(parseFence('````md\n```ts\nconst x = 1\n```\n````')).toEqual({
			language: 'md',
			text: '```ts\nconst x = 1\n```',
		})
		expect(parseFence('~~~~md\n~~~\nhi\n~~~\n~~~~')).toEqual({
			language: 'md',
			text: '~~~\nhi\n~~~',
		})
	})

	it('normalizes CRLF line endings inside the fence', () => {
		expect(parseFence('```ts\r\nline 1\r\nline 2\r\n```')).toEqual({
			language: 'ts',
			text: 'line 1\nline 2',
		})
	})

	it('skips leading and trailing blank lines while preserving internal blank lines', () => {
		expect(parseFence('\n  \n```js\n\nok\n\n```\n\t\n')).toEqual({
			language: 'js',
			text: '\nok\n',
		})
	})

	it('parses an empty-body closed fence', () => {
		const block = parseFence('```\n```')
		expect(block).toEqual({ text: '' })
		if (block === undefined) throw new Error('expected empty fence block')
		expect('language' in block).toBe(false)
	})

	it('accepts up to three leading spaces on opener and closer and treats 4-space/tab inner lines as body', () => {
		expect(parseFence('   ```ts\ncode\n    ```\n\t```\n   ```')).toEqual({
			language: 'ts',
			text: 'code\n    ```\n\t```',
		})
	})

	it('returns undefined for unclosed fences', () => {
		expect(parseFence('```ts\ncode')).toBeUndefined()
		expect(parseFence('~~~\ncode')).toBeUndefined()
	})

	it('returns undefined when non-blank lines precede or follow the fence', () => {
		expect(parseFence('intro\n```\ncode\n```')).toBeUndefined()
		expect(parseFence('```\ncode\n```\noutro')).toBeUndefined()
		expect(parseFence('```\na\n```\n\n```\nb\n```')).toBeUndefined()
	})

	it('returns undefined for inline code spans', () => {
		expect(parseFence('`code`')).toBeUndefined()
		expect(parseFence('``code``')).toBeUndefined()
		expect(parseFence('```inline```')).toBeUndefined()
	})

	it('returns undefined when opener or closer is indented by four spaces or a tab', () => {
		expect(parseFence('    ```\ncode\n```')).toBeUndefined()
		expect(parseFence('\t```\ncode\n```')).toBeUndefined()
		expect(parseFence('```\ncode\n    ```')).toBeUndefined()
		expect(parseFence('```\ncode\n\t```')).toBeUndefined()
	})

	it('returns undefined for empty or whitespace-only text', () => {
		expect(parseFence('')).toBeUndefined()
		expect(parseFence('   \n\t\n')).toBeUndefined()
	})

	it('returns undefined for a backtick in a backtick fence info string', () => {
		expect(parseFence('```ts`extra\ncode\n```')).toBeUndefined()
	})
})

describe('CommonMark block and span fixes', () => {
	it('parses Setext H1 and H2 headings and keeps fixpoint escaping safe for literal underlines', () => {
		const h1 = parseMarkdown('Title One\n===')
		expect(h1.children[0]).toMatchObject({ element: 'heading', level: 1 })
		const h2 = parseMarkdown('Title Two\n---')
		expect(h2.children[0]).toMatchObject({ element: 'heading', level: 2 })

		const docLiteral = {
			element: 'document' as const,
			children: [
				{
					element: 'paragraph' as const,
					children: [{ element: 'text' as const, value: 'para\n---' }],
				},
			],
		}
		const rendered = renderMarkdown(docLiteral)
		expect(parseMarkdown(rendered)).toEqual(docLiteral)
	})

	it('splits adjacent lists with distinct delimiters and keeps loose lists unified across blanks', () => {
		const splitDelims = parseMarkdown('- a\n* b\n1. c\n2) d')
		expect(splitDelims.children.map((b) => b.element)).toEqual(['list', 'list', 'list', 'list'])

		const loose = parseMarkdown('- first\n\n\n  continued\n\n- second')
		expect(loose.children).toHaveLength(1)
		expect(loose.children[0]?.element === 'list' ? loose.children[0].items.length : 0).toBe(2)

		const twoDigit = parseMarkdown('10. alpha\n    beta\n')
		expect(twoDigit.children[0]?.element === 'list' ? twoDigit.children[0].start : 0).toBe(10)

		const interrupt = parseMarkdown('para\n1. one\n\nother\n2. two')
		expect(interrupt.children.map((b) => b.element)).toEqual(
			['list', 'paragraph'].reverse().concat(['paragraph']).reverse(),
		)
	})

	it('stops tables cleanly on block starters and parses triple emphasis combinations', () => {
		const tableAndRule = parseMarkdown('| a | b |\n| - | - |\n| 1 | 2 |\n***\n# Next')
		expect(tableAndRule.children.map((b) => b.element)).toEqual(['table', 'rule', 'heading'])

		const triple = parseMarkdown('***abc***')
		expect(triple.children[0]).toEqual({
			element: 'paragraph',
			children: [
				{
					element: 'emphasis',
					strong: false,
					children: [
						{
							element: 'emphasis',
							strong: true,
							children: [{ element: 'text', value: 'abc' }],
						},
					],
				},
			],
		})
	})

	it('records exact UTF-16 spans for every table cell InlineNode and marker-start ListItemNode', () => {
		const source = '  - 🚀 *one*\n\n| **H1** | `H2` |\n| --- | --- |\n| *v1* | a\\|b |'
		const [doc, spans] = parseMarkdownProvenance(source)
		const list = doc.children[0]
		if (list?.element !== 'list' || list.items[0] === undefined) throw new Error('expected list')
		const itemSpan = spans.get(list.items[0])
		expect(itemSpan).toBeDefined()
		if (itemSpan === undefined) throw new Error('expected item span')
		expect(source.slice(itemSpan.start, itemSpan.end)).toBe('  - 🚀 *one*')

		const table = doc.children[1]
		if (table?.element !== 'table') throw new Error('expected table')
		for (const cell of [...table.header, ...table.rows.flat()]) {
			for (const inline of cell) {
				const span = spans.get(inline)
				expect(span).toBeDefined()
				if (span === undefined) throw new Error('expected table cell inline span')
				expect(span.start).toBeGreaterThanOrEqual(0)
				expect(span.end).toBeLessThanOrEqual(source.length)
				expect(span.start).toBeLessThanOrEqual(span.end)
			}
		}
	})
})

describe('parseLayout — segments of trimmed and empty text', () => {
	it('gives no cell a segment past its text or of negative length', () => {
		const table = parseLayout('name,note\n"alpha\n",1\nbeta,2\ngamma,3').children[0]
		if (table?.structure !== 'table') throw new Error('expected a table')
		expect(table.rows[0]?.[0]?.text).toBe('alpha')
		for (const cell of [...table.header, ...table.rows.flat()])
			for (const segment of cell.segments) {
				expect(segment.end).toBeGreaterThanOrEqual(segment.start)
				expect(segment.offset).toBeLessThanOrEqual(cell.text.length)
			}
	})

	it('maps an empty title and a blank cell to their original position', () => {
		const section = parseLayout('Part I  ').children[0]
		if (section?.structure !== 'section') throw new Error('expected a section')
		expect(section.title).toEqual({ text: '', segments: [{ offset: 0, start: 8, end: 8 }] })

		const table = parseLayout('| a | b |\n| - | - |\n| | x |').children[0]
		if (table?.structure !== 'table') throw new Error('expected a table')
		expect(table.rows[0]?.[0]).toEqual({
			text: '',
			segments: [{ offset: 0, start: 22, end: 22 }],
		})
	})
})

describe('parseLayout and parseLayoutProvenance', () => {
	it('parses mixed PDF/plain-text sections, outlines, tables, cards, pairs, stacked blocks, code, quotes, rules, and paragraphs', () => {
		const docText = [
			'Part I Overview',
			'',
			'First speci-',
			'fication paragraph.',
			'',
			'1. Primary topic',
			'   continued detail',
			'   a) Nested alpha',
			'',
			'Name      Role',
			'Alice     Author',
			'Bob       Reviewer',
			'',
			'Budget',
			'42 units',
			'',
			'Timeout: 30 s',
			'120 ms -- Latency Cap',
			'',
			'P50',
			'P99',
			'Measured over steady warmup.',
			'8 ms',
			'15 ms',
			'',
			'```ts',
			'const ready = true',
			'```',
			'',
			'> Note line',
			'',
			'---',
		].join('\n')
		const fast = parseLayout(docText)
		const [provenanceDoc, spans] = parseLayoutProvenance(docText)
		expect(fast).toEqual(provenanceDoc)
		expect(spans.get(provenanceDoc)).toEqual({ start: 0, end: docText.length })
		const totalNodes = verifyLayoutSpans(provenanceDoc, spans, docText.length)
		expect(totalNodes).toBeGreaterThan(8)
	})

	it('separates consecutive cards from stacked blocks and preserves split-label stacks and no-blank-line stacks', () => {
		const cards = parseLayout('Net mass\n78 kg\n\nGross mass\n120 kg')
		expect(cards.children.map((node) => node.structure)).toEqual(['card', 'card'])

		const cardAndTable = parseLayout(
			'Net mass\n78 kg\n\nMetric      Target\nLatency     12 ms\nThroughput  540 req/s',
		)
		expect(cardAndTable.children.map((node) => node.structure)).toEqual(['card', 'table'])

		const noBlank = parseLayout('A\nB\n10\n20')
		expect(noBlank.children[0]).toMatchObject({ structure: 'stacked', interrupted: false })

		const splitLabelText = 'A\nNote.\nB\n10\n20'
		const [splitDoc, splitSpans] = parseLayoutProvenance(splitLabelText)
		expect(splitDoc.children[0]).toMatchObject({ structure: 'stacked', interrupted: true })
		verifyLayoutSpans(splitDoc, splitSpans, splitLabelText.length)
	})

	it('preserves decimal measurements as plain text and refuses stacked matches across outlines, pairs, and equations', () => {
		const decimalsText = '9.7 meters\n35.2 percent\n12.50 USD'
		const [decimalsDoc, decimalsSpans] = parseLayoutProvenance(decimalsText)
		expect(decimalsDoc.children.some((node) => node.structure === 'section')).toBe(false)
		expect(flattenLayoutText(decimalsDoc)).toBe('9.7 meters 35.2 percent 12.50 USD')
		verifyLayoutSpans(decimalsDoc, decimalsSpans, decimalsText.length)

		const outlineGuardText = 'Header A\nHeader B\n- item 1\n- item 2'
		const [outlineDoc, outlineSpans] = parseLayoutProvenance(outlineGuardText)
		expect(outlineDoc.children.some((node) => node.structure === 'stacked')).toBe(false)
		verifyLayoutSpans(outlineDoc, outlineSpans, outlineGuardText.length)

		const pairEquationText = 'Alpha\nBeta\nKey: 10\nValue = 20'
		const [pairDoc, pairSpans] = parseLayoutProvenance(pairEquationText)
		expect(pairDoc.children.some((node) => node.structure === 'stacked')).toBe(false)
		verifyLayoutSpans(pairDoc, pairSpans, pairEquationText.length)

		const wrappedColonText =
			'Note - Alpha: 8.1 m. Note - Beta:\n162 m. Note - Gamma\nstatus: ready.'
		const [wrappedDoc, wrappedSpans] = parseLayoutProvenance(wrappedColonText)
		expect(wrappedDoc.children).toHaveLength(1)
		expect(wrappedDoc.children[0]?.structure).toBe('paragraph')
		expect(flattenLayoutText(wrappedDoc)).toBe(
			'Note - Alpha: 8.1 m. Note - Beta: 162 m. Note - Gamma status: ready.',
		)
		verifyLayoutSpans(wrappedDoc, wrappedSpans, wrappedColonText.length)

		const rotatedFollowText = 'Width = 14 kg\n42 kg -- Tare weight'
		const [rotatedDoc, rotatedSpans] = parseLayoutProvenance(rotatedFollowText)
		expect(rotatedDoc.children.map((node) => node.structure)).toEqual(['paragraph', 'pair'])
		expect(rotatedDoc.children[1]).toMatchObject({ structure: 'pair', direction: 'rotated' })
		verifyLayoutSpans(rotatedDoc, rotatedSpans, rotatedFollowText.length)

		const proseBeforePairText =
			'The crew walked along the walkway during the warm\nRecorded load: 5.6 m.'
		const [prosePairDoc, prosePairSpans] = parseLayoutProvenance(proseBeforePairText)
		expect(prosePairDoc.children.map((node) => node.structure)).toEqual(['paragraph', 'pair'])
		expect(prosePairDoc.children[1]).toMatchObject({
			structure: 'pair',
			direction: 'forward',
			label: { text: 'Recorded load' },
			value: { text: '5.6 m.' },
		})
		verifyLayoutSpans(prosePairDoc, prosePairSpans, proseBeforePairText.length)

		const blankMultiColText = [
			'System trace - itemized statement',
			'Code\n\nID-A\n\nID-B\n\nID-C',
			'Metric\n\nPeak rate\n\nWindow span\n\nWindow span',
			'Value\n\n25103\n\n14\n\n39',
			'Unit\n\nops\n\nms\n\nms',
		].join('\n\n')
		const [blankMultiDoc, blankMultiSpans] = parseLayoutProvenance(blankMultiColText)
		expect(blankMultiDoc.children.map((node) => node.structure)).toEqual(['paragraph', 'stacked'])
		expect(blankMultiDoc.children[1]).toMatchObject({
			structure: 'stacked',
			interrupted: false,
		})
		verifyLayoutSpans(blankMultiDoc, blankMultiSpans, blankMultiColText.length)

		const splitWithTitleText = [
			'Title Line Header Only',
			'ID',
			'Code',
			'Routine batches stretched over 28 to 51 ms.',
			'Metric A',
			'Metric B',
			'10',
			'20',
			'30 m',
			'40 m',
		].join('\n\n')
		const [splitTitleDoc, splitTitleSpans] = parseLayoutProvenance(splitWithTitleText)
		expect(splitTitleDoc.children.map((node) => node.structure)).toEqual(['paragraph', 'stacked'])
		expect(splitTitleDoc.children[1]).toMatchObject({
			structure: 'stacked',
			interrupted: true,
		})
		verifyLayoutSpans(splitTitleDoc, splitTitleSpans, splitWithTitleText.length)

		const wrappedAfterColonText =
			'Alpha score: 728 pts. Beta ratio: 59.9 pct. Beta ratio:\n63.3 pct. Gamma span: 14 ms.'
		const [afterColonDoc, afterColonSpans] = parseLayoutProvenance(wrappedAfterColonText)
		expect(afterColonDoc.children).toHaveLength(1)
		expect(afterColonDoc.children[0]?.structure).toBe('paragraph')
		expect(flattenLayoutText(afterColonDoc)).toBe(
			'Alpha score: 728 pts. Beta ratio: 59.9 pct. Beta ratio: 63.3 pct. Gamma span: 14 ms.',
		)
		verifyLayoutSpans(afterColonDoc, afterColonSpans, wrappedAfterColonText.length)

		const wrappedMidLabelText = 'Alpha score: 728 pts. Beta\nratio: 63.3 pct.'
		const [midLabelDoc, midLabelSpans] = parseLayoutProvenance(wrappedMidLabelText)
		expect(midLabelDoc.children).toHaveLength(1)
		expect(midLabelDoc.children[0]?.structure).toBe('paragraph')
		expect(flattenLayoutText(midLabelDoc)).toBe('Alpha score: 728 pts. Beta ratio: 63.3 pct.')
		verifyLayoutSpans(midLabelDoc, midLabelSpans, wrappedMidLabelText.length)

		const introColonPairsText = 'Summary of readings:\nGross mass: 120 kg\nTare mass: 40 kg'
		const [introPairsDoc, introPairsSpans] = parseLayoutProvenance(introColonPairsText)
		expect(introPairsDoc.children.map((node) => node.structure)).toEqual([
			'paragraph',
			'pair',
			'pair',
		])
		verifyLayoutSpans(introPairsDoc, introPairsSpans, introColonPairsText.length)

		const barePipeAfterProse = [
			'Observed measurements across the interval:',
			'in units | col_alpha | col_beta',
			'2013 | 1338 | 221',
			'2014 | 2048 | 475',
			'( a ) note outside table rows.',
		].join('\n')
		const [bareDoc, bareSpans] = parseLayoutProvenance(barePipeAfterProse)
		expect(bareDoc.children.map((node) => node.structure)).toEqual([
			'paragraph',
			'table',
			'paragraph',
		])
		expect(bareDoc.children[1]).toMatchObject({ structure: 'table', format: 'pipe' })
		verifyLayoutSpans(bareDoc, bareSpans, barePipeAfterProse.length)

		const commaAfterHeaderText = [
			'Input block:',
			'field,measured',
			'metric_load,691.7',
			'metric_flow,222.1',
			'End marker:',
		].join('\n')
		const [commaDoc, commaSpans] = parseLayoutProvenance(commaAfterHeaderText)
		expect(commaDoc.children.map((node) => node.structure)).toEqual([
			'paragraph',
			'table',
			'paragraph',
		])
		expect(commaDoc.children[1]).toMatchObject({ structure: 'table', format: 'comma' })
		verifyLayoutSpans(commaDoc, commaSpans, commaAfterHeaderText.length)

		const arrowSpecAndLedger = [
			'metric_temp :: 307.4 | metric_load :: 637',
			'',
			'[metric_load] => 356.9',
			'[metric_flow] => 335.1',
			'metric_temp :: 307.4',
		].join('\n')
		const [specDoc, specSpans] = parseLayoutProvenance(arrowSpecAndLedger)
		expect(specDoc.children.map((node) => node.structure)).toEqual([
			'paragraph',
			'pair',
			'pair',
			'pair',
		])
		verifyLayoutSpans(specDoc, specSpans, arrowSpecAndLedger.length)

		const leadingPipeTableText = [
			'Observed telemetry follow:',
			' |  | 2021 | 2022',
			'sensor_alpha ( $ /unit ) ( 1 ) | $ 12.50 | $ 14.00 | $ 16.25',
			'sensor_beta ( 2 ) | 40% ( 40 % ) | 55% ( 55 % ) | 60% ( 60 % )',
		].join('\n')
		const [leadingPipeDoc, leadingPipeSpans] = parseLayoutProvenance(leadingPipeTableText)
		expect(leadingPipeDoc.children.map((node) => node.structure)).toEqual(['paragraph', 'table'])
		expect(leadingPipeDoc.children[1]).toMatchObject({
			structure: 'table',
			format: 'pipe',
		})
		verifyLayoutSpans(leadingPipeDoc, leadingPipeSpans, leadingPipeTableText.length)

		const spacedCardsText = ['PEAK FLOW', '', '240 L/s', '', 'CYCLE SPAN', '', '38 hours'].join(
			'\n',
		)
		const [spacedCardsDoc, spacedCardsSpans] = parseLayoutProvenance(spacedCardsText)
		expect(spacedCardsDoc.children.map((node) => node.structure)).toEqual(['card', 'card'])
		expect(spacedCardsDoc.children).toMatchObject([
			{ structure: 'card', label: { text: 'PEAK FLOW' }, value: { text: '240 L/s' } },
			{ structure: 'card', label: { text: 'CYCLE SPAN' }, value: { text: '38 hours' } },
		])
		verifyLayoutSpans(spacedCardsDoc, spacedCardsSpans, spacedCardsText.length)

		const round3LayoutText = [
			'"Slot","1 unit","2 units"',
			'"Alpha","12","24"',
			'"Beta","15","30"',
			'',
			' |  | Cycle | ',
			' | 2019 | 2018 | 2017',
			'Section: |  |  | ',
			'Metric A | 10 | 20 | 30',
			'',
			'Total output',
			'',
			'(a) Primary load',
			'',
			'(b) Backup load',
			'',
			'Measured across the standard baseline window.',
			'',
			'120 kg',
			'',
			'45 kg',
			'',
			'165 kg',
			'Metric key: 99',
		].join('\n')
		const [round3Doc, round3Spans] = parseLayoutProvenance(round3LayoutText)
		expect(round3Doc.children.map((node) => node.structure)).toEqual([
			'table',
			'table',
			'stacked',
			'pair',
		])
		expect(round3Doc.children[0]).toMatchObject({
			structure: 'table',
			format: 'comma',
		})
		expect(round3Doc.children[1]).toMatchObject({
			structure: 'table',
			format: 'pipe',
		})
		expect(round3Doc.children[2]).toMatchObject({
			structure: 'stacked',
			interrupted: true,
		})
		verifyLayoutSpans(round3Doc, round3Spans, round3LayoutText.length)
	})

	it('unescapes \\| inside backticked table cells without splitting columns and keeps UTF-16 spans exact', () => {
		const md = '| Name | Type |\n| --- | --- |\n| `parse` | `(x: string \\| number) => void` |\n'
		const [document, spans] = parseMarkdownProvenance(md)
		const table = document.children[0]
		if (table?.element !== 'table') throw new Error('expected table block')
		const typeCell = table.rows[0]?.[1]
		const inline = typeCell?.[0]
		if (inline?.element !== 'code') throw new Error('expected code inline')
		expect(inline.value).toBe('(x: string | number) => void')
		const span = spans.get(inline)
		if (span === undefined) throw new Error('expected inline span')
		expect(md.slice(span.start, span.end)).toBe('`(x: string \\| number) => void`')
	})

	it('parses comma, tab, and semicolon layouts with BOM offsets, quarantine counts, and validation', () => {
		const bomInput = '\ufeffmetric,value\r\nalpha,10\r\nbad,1,extra\r\n"beta\ntwo",20\r\n'
		const parsed = parseCSVLayout(bomInput)
		if (parsed === undefined) throw new Error('expected parsed CSV layout')
		expect(parsed.table.format).toBe('comma')
		expect(parsed.table.header.map((c) => c.text)).toEqual(['metric', 'value'])
		expect(parsed.table.rows.map((r) => r.map((c) => c.text))).toEqual([
			['alpha', '10'],
			['beta\ntwo', '20'],
		])
		expect(parsed.quarantined).toBe(1)
		expect(parsed.faults).toBe(0)
		expect(parsed.spans.get(parsed.table)).toEqual({ start: 0, end: bomInput.length })
		const alphaCell = parsed.table.rows[0]?.[0]
		if (alphaCell === undefined) throw new Error('expected alpha cell')
		expect(bomInput.slice(alphaCell.segments[0]?.start ?? 0, alphaCell.segments[0]?.end ?? 0)).toBe(
			'alpha',
		)

		const tsvParsed = parseCSVLayout('code\tcount\nA\t5\n', { delimiter: '\t' })
		expect(tsvParsed?.table.format).toBe('tab')
		expect(tsvParsed?.table.rows.map((r) => r.map((c) => c.text))).toEqual([['A', '5']])

		const semiParsed = parseCSVLayout('code;count\nB;9\n', { delimiter: ';' })
		expect(semiParsed?.table.format).toBe('semicolon')
		expect(semiParsed?.table.rows.map((r) => r.map((c) => c.text))).toEqual([['B', '9']])

		const manyFaultRows = [
			'key,val',
			...Array.from({ length: 120 }, () => 'left"mid,1'),
			'clean,2',
		].join('\n')
		const faulty = parseCSVLayout(manyFaultRows)
		expect(faulty?.faults).toBe(120)
		expect(faulty?.quarantined).toBe(120)
		expect(faulty?.table.rows.map((r) => r.map((c) => c.text))).toEqual([['clean', '2']])

		expect(parseCSVLayout('   \n  ')).toBeUndefined()
		expect(parseCSVLayout('"unterminated')).toBeUndefined()
		expect(() => parseCSVLayout('a,b\n1,2', { quote: '' })).toThrow('quote')
	})

	it('resolves reference links, autolinks, HTML entities, and layoutSafe definitions cleanly', () => {
		const md = [
			'See [guide][g], [docs][], [ref], [][g], ![logo][img], ![][img], <https://x.dev>, <a@b.dev>, and A &amp; B &#35;1 &#x2A;.',
			'',
			'| Link | Value |',
			'| ---- | ----- |',
			'| [post] | 10  |',
			'[post]: https://x.dev/post',
			'',
			'[g]: https://x.dev/guide',
			'[docs]: https://x.dev/docs',
			'[ref]: https://x.dev/ref',
			'[img]: https://x.dev/logo.png',
		].join('\n')
		const [document, spans] = parseMarkdownProvenance(md)
		const para = assertParagraphNode(document.children[0])
		const links = para.children.filter((node) => node.element === 'link')
		expect(links.map((node) => node.href)).toEqual([
			'https://x.dev/guide',
			'https://x.dev/docs',
			'https://x.dev/ref',
			'https://x.dev/guide',
			'https://x.dev',
			'mailto:a@b.dev',
		])
		const images = para.children.filter((node) => node.element === 'image')
		expect(images.map((node) => node.src)).toEqual([
			'https://x.dev/logo.png',
			'https://x.dev/logo.png',
		])
		expect(images.map((node) => inlineText(node.children))).toEqual(['logo', ''])
		const autoLink = links[4]
		if (autoLink === undefined) throw new Error('expected URI autolink')
		const autoChild = autoLink.children[0]
		if (autoChild === undefined) throw new Error('expected autolink child text node')
		const autoSpan = spans.get(autoChild)
		if (autoSpan === undefined) throw new Error('expected autolink child span')
		expect(md.slice(autoSpan.start, autoSpan.end)).toBe('https://x.dev')
		expect(inlineText(para.children)).toContain('A & B #1 *')

		const table = assertTableNode(document.children[1])
		const tableCellLink = table.rows[0]?.[0]?.[0]
		if (tableCellLink?.element !== 'link') throw new Error('expected link in table cell')
		expect(tableCellLink.href).toBe('https://x.dev/post')

		const [layoutDoc] = parseLayoutProvenance(
			'[g]: https://x.dev/guide\n\n[Amount]: 42\n\nLabel: 99\n',
		)
		expect(layoutDoc.children.map((node) => node.structure)).toEqual(['paragraph', 'pair'])
		expect(flattenLayoutText(layoutDoc)).not.toContain('https://x.dev')
		expect(flattenLayoutText(layoutDoc)).toContain('[Amount]: 42')
	})

	it('preserves fast-reject boundaries for tables, layout pairs, sections, and stacked labels', () => {
		const indentedTable = parseMarkdown(
			'    | Col A | Col B |\n    | ----- | ----- |\n    | 1 | 2 |',
		).children
		expect(indentedTable.map((block) => block.element)).toEqual(['paragraph'])

		const barePipe = parseLayout('Name | Score\n--- | ---\nAlice | 10')
		expect(barePipe.children.map((node) => node.structure)).toEqual(['table'])

		const layoutWithPairsAndCode = [
			'Section 1: Summary',
			'',
			'Mode :: fast',
			'Route => direct',
			'Status: ok',
			'',
			'Col A | Col B',
			'foo :: bar',
			'',
			'First paragraph line',
			'continues cleanly here.',
		].join('\n')
		const [provenanceDoc] = parseLayoutProvenance(layoutWithPairsAndCode)
		const section = provenanceDoc.children[0]
		if (section?.structure !== 'section') throw new Error('expected section')
		expect(section.children.map((node) => node.structure)).toContain('pair')
		expect(section.children.map((node) => node.structure)).toContain('paragraph')
		expect(flattenLayoutText(provenanceDoc)).toContain('foo :: bar')

		const stackedOrPunctuated = parseLayout('Note.\nDetails follow.\n\nWeight\n42 lb')
		expect(stackedOrPunctuated.children.some((node) => node.structure === 'paragraph')).toBe(true)
	})
})
