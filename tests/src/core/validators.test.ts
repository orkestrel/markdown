// Unit tests for the parser validators. Node guards narrow parsed AST nodes by their
// `element` discriminant; the from-unknown guards (isInlineNode / isBlockNode /
// isMarkdownNode / isMarkdownDocument) validate arbitrary `unknown` input against the
// full AST shape. Every guard is total and returns false for non-matches. The line and
// character structural predicates narrow nothing, so they live in helpers.ts and are
// proved in helpers.test.ts.

import {
	isBlockNode,
	isInlineNode,
	isLayoutCard,
	isLayoutCode,
	isLayoutDocument,
	isLayoutNode,
	isLayoutOutline,
	isLayoutOutlineEntry,
	isLayoutPair,
	isLayoutParagraph,
	isLayoutQuote,
	isLayoutRule,
	isLayoutSection,
	isLayoutStacked,
	isLayoutStackedEntry,
	isLayoutTable,
	isMarkdownDocument,
	isMarkdownNode,
	isMarkdownSource,
	isOutlineMarker,
	parseLayout,
	parseMarkdown,
} from '@src/core'
import { describe, expect, it } from 'vitest'
import {
	samples,
	assertInlineNode,
	assertListNode,
	buildCyclicLayoutSection,
	buildCyclicNode,
	buildDeepBlockNode,
	buildDeepInlineNode,
	buildDeepLayoutSection,
	buildHostileNode,
	firstBlock,
} from '../../setup.js'

describe('parser AST validators', () => {
	it.for(samples)('matches only $name', (sample) => {
		expect(sample.guard(sample.node)).toBe(true)
		for (const other of samples.filter((candidate) => candidate.name !== sample.name)) {
			expect(sample.guard(other.node)).toBe(false)
		}
	})

	it('stays total across the container nodes no guard covers', () => {
		const document = parseMarkdown('# H')
		const item = assertListNode(firstBlock('- a')).items[0]
		if (item === undefined) throw new Error('expected a list item')
		for (const { guard } of samples) {
			expect(guard(document)).toBe(false)
			expect(guard(item)).toBe(false)
		}
	})
})

describe('layout AST validators', () => {
	it('validates every parsed LayoutNode kind and full LayoutDocument', () => {
		const layoutDoc = parseLayout(
			'# Heading\n\n- bullet\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\nKey: Value\n\nA\nB\n\n1\n2\n\n```\ncode\n```\n\n> quoted\n\n---\n\nParagraph text',
		)
		expect(isLayoutDocument(layoutDoc)).toBe(true)
		for (const child of layoutDoc.children) {
			expect(isLayoutNode(child)).toBe(true)
		}
		expect(
			isOutlineMarker({
				text: '1.',
				format: 'decimal',
				delimiter: '.',
				ordinal: 1,
				indent: 0,
				span: { start: 0, end: 2 },
			}),
		).toBe(true)
		expect(isMarkdownSource({ text: 'ok', segments: [{ offset: 0, start: 0, end: 2 }] })).toBe(true)
		expect(
			isLayoutStackedEntry({
				label: { text: 'a', segments: [] },
				value: { text: 'b', segments: [] },
			}),
		).toBe(true)
		expect(isLayoutRule({ structure: 'rule' })).toBe(true)
		expect(isLayoutParagraph({ structure: 'paragraph', source: { text: 'p', segments: [] } })).toBe(
			true,
		)
		expect(isLayoutCode({ structure: 'code', source: { text: 'c', segments: [] } })).toBe(true)
		expect(
			isLayoutPair({
				structure: 'pair',
				direction: 'forward',
				label: { text: 'k', segments: [] },
				value: { text: 'v', segments: [] },
			}),
		).toBe(true)
		expect(
			isLayoutCard({
				structure: 'card',
				label: { text: 'k', segments: [] },
				value: { text: 'v', segments: [] },
			}),
		).toBe(true)
		expect(isLayoutStacked({ structure: 'stacked', entries: [], interrupted: false })).toBe(true)
		expect(
			isLayoutTable({ structure: 'table', format: 'pipe', header: [], rows: [], align: [] }),
		).toBe(true)
		expect(
			isLayoutTable({ structure: 'table', format: 'comma', header: [], rows: [], align: [] }),
		).toBe(true)
		expect(
			isLayoutTable({ structure: 'table', format: 'tab', header: [], rows: [], align: [] }),
		).toBe(true)
		expect(
			isLayoutTable({ structure: 'table', format: 'semicolon', header: [], rows: [], align: [] }),
		).toBe(true)
		expect(
			isLayoutTable({ structure: 'table', format: 'tsv', header: [], rows: [], align: [] }),
		).toBe(false)
		expect(
			isLayoutOutline({ structure: 'outline', format: 'bullet', delimiter: '-', entries: [] }),
		).toBe(true)
		expect(
			isLayoutOutlineEntry({
				structure: 'entry',
				marker: {
					text: '-',
					format: 'bullet',
					delimiter: '-',
					indent: 0,
					span: { start: 0, end: 1 },
				},
				content: { text: 'x', segments: [] },
				children: [],
			}),
		).toBe(true)
		expect(
			isLayoutSection({
				structure: 'section',
				level: 1,
				title: { text: 's', segments: [] },
				children: [],
			}),
		).toBe(true)
		expect(isLayoutQuote({ structure: 'quote', children: [] })).toBe(true)
	})

	it('remains total and returns false on malformed, cyclic, deep, or hostile values', () => {
		const bogus = [null, undefined, 42, 'section', {}, { structure: 'unknown' }]
		for (const input of bogus) {
			expect(isLayoutDocument(input)).toBe(false)
			expect(isLayoutNode(input)).toBe(false)
		}
		expect(isLayoutNode(buildCyclicLayoutSection())).toBe(false)
		expect(isLayoutNode(buildHostileNode())).toBe(false)
		expect(() => {
			const deepResult = isLayoutNode(buildDeepLayoutSection(5000))
			expect(typeof deepResult).toBe('boolean')
		}).not.toThrow()
	})
})

describe('from-unknown AST guards: acceptance against a real parsed document', () => {
	const richSource = [
		'# Heading',
		'',
		'A paragraph with *em*, **strong**, `code`, and [a link](https://example.com).',
		'',
		'- one',
		'- two',
		'',
		'| a | b |',
		'| --- | --- |',
		'| 1 | 2 |',
		'',
		'> a quote',
		'',
		'```js',
		'code here',
		'```',
		'',
		'---',
	].join('\n')

	const document = parseMarkdown(richSource)

	it('accepts the whole document as a MarkdownDocument', () => {
		expect(isMarkdownDocument(document)).toBe(true)
		expect(isMarkdownNode(document)).toBe(true)
	})

	it('accepts every top-level block as a BlockNode and a MarkdownNode, never as an InlineNode', () => {
		expect(document.children.length).toBeGreaterThan(0)
		for (const block of document.children) {
			expect(isBlockNode(block)).toBe(true)
			expect(isMarkdownNode(block)).toBe(true)
			expect(isInlineNode(block)).toBe(false)
		}
	})

	it('accepts inline children of the paragraph as InlineNode and MarkdownNode, never as BlockNode', () => {
		const paragraph = assertInlineNode('plain')
		expect(isInlineNode(paragraph)).toBe(true)
		expect(isMarkdownNode(paragraph)).toBe(true)
		expect(isBlockNode(paragraph)).toBe(false)

		// pull the rich paragraph's inline children (emphasis / strong / codeSpan / link)
		const richParagraph = document.children.find((block): boolean => block.element === 'paragraph')
		if (richParagraph === undefined || !('children' in richParagraph)) {
			throw new Error('expected a paragraph with children')
		}
		for (const inline of richParagraph.children) {
			expect(isInlineNode(inline)).toBe(true)
			expect(isMarkdownNode(inline)).toBe(true)
			expect(isBlockNode(inline)).toBe(false)
		}
	})

	it('accepts a list item as a MarkdownNode but not as a BlockNode or InlineNode', () => {
		const list = assertListNode(firstBlock('- a\n- b'))
		const item = list.items[0]
		if (item === undefined) throw new Error('expected a list item')
		expect(isMarkdownNode(item)).toBe(true)
		expect(isBlockNode(item)).toBe(false)
		expect(isInlineNode(item)).toBe(false)
	})
})

describe('from-unknown AST guards: rejection of non-node values', () => {
	const nonNodes: readonly unknown[] = [
		null,
		undefined,
		0,
		1,
		'',
		'text',
		true,
		false,
		[],
		[1, 2, 3],
		{},
		Symbol('x'),
	]

	const guards: ReadonlyArray<{
		readonly name: string
		readonly guard: (value: unknown) => boolean
	}> = [
		{ name: 'isInlineNode', guard: isInlineNode },
		{ name: 'isBlockNode', guard: isBlockNode },
		{ name: 'isMarkdownNode', guard: isMarkdownNode },
		{ name: 'isMarkdownDocument', guard: isMarkdownDocument },
	]
	it.for(guards)(
		'rejects null, undefined, primitives, arrays, and empty objects in $name',
		({ guard }) => {
			for (const value of nonNodes) {
				expect(guard(value)).toBe(false)
			}
		},
	)
})

describe('from-unknown AST guards: near-miss rejection', () => {
	it('`isInlineNode` rejects a text node missing its required value field', () => {
		expect(isInlineNode({ element: 'text' })).toBe(false)
	})

	it('`isInlineNode` rejects an unknown element string', () => {
		expect(isInlineNode({ element: 'bogus', value: 'x' })).toBe(false)
	})

	it('`isInlineNode` rejects a text node whose value has the wrong field type', () => {
		expect(isInlineNode({ element: 'text', value: 42 })).toBe(false)
	})

	it('`isInlineNode` rejects a text node with an EXTRA unknown key (recordOf exactness)', () => {
		expect(isInlineNode({ element: 'text', value: 'hi', extra: true })).toBe(false)
	})

	it('accepts exact image and line-break shapes and rejects their near misses', () => {
		expect(
			isInlineNode({
				element: 'image',
				src: 'image.png',
				children: [{ element: 'text', value: 'alt' }],
			}),
		).toBe(true)
		expect(isInlineNode({ element: 'image', children: [] })).toBe(false)
		expect(isInlineNode({ element: 'image', src: 1, children: [] })).toBe(false)
		expect(isInlineNode({ element: 'image', src: 'x', children: 'alt' })).toBe(false)
		expect(isInlineNode({ element: 'break' })).toBe(true)
		expect(isInlineNode({ element: 'break', extra: true })).toBe(false)
	})

	it('`isBlockNode` rejects a heading missing its required level field', () => {
		expect(isBlockNode({ element: 'heading', children: [] })).toBe(false)
	})

	it('`isBlockNode` rejects a heading with the wrong field type for level', () => {
		expect(isBlockNode({ element: 'heading', level: '1', children: [] })).toBe(false)
	})

	it('`isBlockNode` rejects a rule with an EXTRA unknown key (recordOf exactness)', () => {
		expect(isBlockNode({ element: 'rule', extra: true })).toBe(false)
	})

	it('`isBlockNode` accepts a fence without lang (optional) but rejects one with an extra key', () => {
		expect(isBlockNode({ element: 'fence', code: 'x' })).toBe(true)
		expect(isBlockNode({ element: 'fence', code: 'x', extra: true })).toBe(false)
	})

	it('`isBlockNode` accepts a fence with meta and rejects a meta that is no string', () => {
		expect(isBlockNode({ element: 'fence', code: 'x', lang: 'ts', meta: 'a b' })).toBe(true)
		expect(isBlockNode({ element: 'fence', code: 'x', meta: 5 })).toBe(false)
	})

	it('`isMarkdownDocument` rejects a document missing children', () => {
		expect(isMarkdownDocument({ element: 'document' })).toBe(false)
	})

	it('`isMarkdownDocument` rejects a document with an EXTRA unknown key (recordOf exactness)', () => {
		expect(isMarkdownDocument({ element: 'document', children: [], extra: true })).toBe(false)
	})

	it('`isMarkdownDocument` rejects wrong-typed children (not an array of blocks)', () => {
		expect(isMarkdownDocument({ element: 'document', children: 'nope' })).toBe(false)
	})

	it('accepts a boolean `loose` on a list and refuses any other type', () => {
		const list = { element: 'list', ordered: false, start: 1, items: [] }
		for (const value of [list, { ...list, loose: true }, { ...list, loose: false }]) {
			expect(isMarkdownNode(value)).toBe(true)
			expect(isBlockNode(value)).toBe(true)
		}
		for (const loose of ['true', 1, null]) {
			expect(isMarkdownNode({ ...list, loose })).toBe(false)
			expect(isBlockNode({ ...list, loose })).toBe(false)
		}
	})

	it('accepts a boolean `checked` on an item and refuses any other type', () => {
		const list = { element: 'list', ordered: false, start: 1 }
		for (const checked of [true, false]) {
			const item = { element: 'entry', checked, children: [] }
			expect(isMarkdownNode(item)).toBe(true)
			expect(isBlockNode({ ...list, items: [item] })).toBe(true)
		}
		for (const checked of ['true', 1, null]) {
			const item = { element: 'entry', checked, children: [] }
			expect(isMarkdownNode(item)).toBe(false)
			expect(isBlockNode({ ...list, items: [item] })).toBe(false)
		}
	})

	it('`isMarkdownNode` rejects a nested corruption: valid emphasis whose deep child is malformed', () => {
		const corrupted = {
			element: 'emphasis',
			strong: false,
			children: [{ element: 'emphasis', strong: false, children: [{ element: 'text' }] }],
		}
		expect(isInlineNode(corrupted)).toBe(false)
		expect(isMarkdownNode(corrupted)).toBe(false)
	})

	it('`isBlockNode` rejects nested corruption inside a blockquote child', () => {
		const corrupted = {
			element: 'blockquote',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 1 }] }],
		}
		expect(isBlockNode(corrupted)).toBe(false)
	})
})

describe('from-unknown AST guards: totality against adversarial input', () => {
	it('returns false, never throws, for a cyclic node', () => {
		const cyclic = buildCyclicNode()
		expect(() => isMarkdownNode(cyclic)).not.toThrow()
		expect(isMarkdownNode(cyclic)).toBe(false)
		expect(() => isInlineNode(cyclic)).not.toThrow()
		expect(isInlineNode(cyclic)).toBe(false)
	})

	it('returns false, never throws, for a cyclic image alternative tree', () => {
		const children: unknown[] = []
		const cyclic = { element: 'image', src: 'x.png', children }
		children.push(cyclic)
		expect(() => isInlineNode(cyclic)).not.toThrow()
		expect(isInlineNode(cyclic)).toBe(false)
	})

	it('returns false, never throws, for image-like records with hostile prototypes', () => {
		const hostile: unknown = Object.create({
			get element(): string {
				throw new Error('hostile prototype')
			},
		})
		expect(() => isInlineNode(hostile)).not.toThrow()
		expect(isInlineNode(hostile)).toBe(false)
	})

	it('returns false, never throws, for a node with throwing getters', () => {
		const hostile = buildHostileNode()
		expect(() => isMarkdownNode(hostile)).not.toThrow()
		expect(isMarkdownNode(hostile)).toBe(false)
		expect(() => isBlockNode(hostile)).not.toThrow()
		expect(isBlockNode(hostile)).toBe(false)
		expect(() => isInlineNode(hostile)).not.toThrow()
		expect(isInlineNode(hostile)).toBe(false)
	})

	it('returns a boolean without throwing on a pathologically deep inline chain', () => {
		const deep = buildDeepInlineNode(100000)
		expect(() => {
			const result = isInlineNode(deep)
			expect(typeof result).toBe('boolean')
		}).not.toThrow()
		// Extreme depth may legitimately fail containment (recursion depth cap) -
		// only the no-throw + boolean-return contract is asserted here.
	})

	it('returns a boolean without throwing on a pathologically deep block chain', () => {
		const deep = buildDeepBlockNode(100000)
		expect(() => {
			const result = isBlockNode(deep)
			expect(typeof result).toBe('boolean')
		}).not.toThrow()
		// Extreme depth may legitimately fail containment (recursion depth cap) -
		// only the no-throw + boolean-return contract is asserted here.
	})

	it('rejects a modest-depth (10) chain built by buildDeepInlineNode (the fixture omits emphasis`s required `strong` field - it is a stack-safety shape, not a valid-node shape) but still does not throw', () => {
		const modest = buildDeepInlineNode(10)
		expect(() => isInlineNode(modest)).not.toThrow()
		expect(isInlineNode(modest)).toBe(false)
		expect(() => isMarkdownNode(modest)).not.toThrow()
		expect(isMarkdownNode(modest)).toBe(false)
	})

	it('accepts a modest-depth (10) valid block chain', () => {
		const modest = buildDeepBlockNode(10)
		expect(isBlockNode(modest)).toBe(true)
		expect(isMarkdownNode(modest)).toBe(true)
	})
})

describe('raw HTML nodes', () => {
	it('accepts an HTML block as a block and a tag as an inline, and refuses their near misses', () => {
		const block = { element: 'html', value: '<div>' }
		const tag = { element: 'tag', value: '<b>' }
		expect([isBlockNode(block), isInlineNode(block), isMarkdownNode(block)]).toEqual([
			true,
			false,
			true,
		])
		expect([isBlockNode(tag), isInlineNode(tag), isMarkdownNode(tag)]).toEqual([false, true, true])
		for (const node of [block, tag])
			for (const miss of [{ element: node.element }, { ...node, value: 1 }, { ...node, extra: 1 }])
				expect(isMarkdownNode(miss)).toBe(false)
	})
})

describe('titles and definitions', () => {
	it('accepts a link and an image with a title and refuses a title that is no string', () => {
		for (const node of [
			{ element: 'link', href: '/a', children: [] },
			{ element: 'image', src: '/a', children: [] },
		]) {
			expect(isInlineNode({ ...node, title: 'b' })).toBe(true)
			expect(isInlineNode({ ...node, title: 1 })).toBe(false)
		}
	})

	it('accepts a definition and refuses a missing label or a title that is no string', () => {
		const node = { element: 'definition', label: 'a', href: '/b' }
		expect(isBlockNode(node)).toBe(true)
		expect(isBlockNode({ ...node, title: 'c' })).toBe(true)
		expect(isBlockNode({ ...node, title: null })).toBe(false)
		expect(isBlockNode({ element: 'definition', href: '/b' })).toBe(false)
		expect(isInlineNode(node)).toBe(false)
	})
})

describe('parse <-> guard consistency', () => {
	it('matches the type-specific guard whenever isMarkdownNode accepts a real parsed node', () => {
		for (const sample of samples) {
			expect(isMarkdownNode(sample.node)).toBe(true)
			expect(sample.guard(sample.node)).toBe(true)
		}
	})

	it('accepts the document root under both isMarkdownDocument and isMarkdownNode', () => {
		const document = parseMarkdown('# H\n\ntext')
		expect(isMarkdownDocument(document)).toBe(true)
		expect(isMarkdownNode(document)).toBe(true)
		expect(isBlockNode(document)).toBe(false)
		expect(isInlineNode(document)).toBe(false)
	})
})
