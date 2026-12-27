import type { MarkdownNode } from '@src/core'
import {
	Markdown,
	createProjection,
	flattenText,
	htmlToMarkdown,
	isHeadingNode,
	isMarkdownDocument,
	parseMarkdownProvenance,
	renderMarkdown,
} from '@src/core'
import { parseDocument as parseHTML } from '@orkestrel/html'
import { describe, expect, it } from 'vitest'
import {
	collectTags,
	collectUnclosedTags,
	readElement,
	readFirstChild,
	measureChainDepth,
	readChainLeaf,
	countToken,
	measureIndent,
	drawStream,
	buildCostLoads,
	buildRepeatedLoad,
	buildShortRows,
	collectNodes,
	holdThread,
	listUnmappedElements,
	measureCost,
	measureCostRatio,
	measureCostSpan,
	BLOCK_CASES,
	BLOCK_LOADS,
	COST_FLOOR,
	COST_LENGTHS,
	COST_RATIO_LIMIT,
	INLINE_CASES,
	INLINE_LOADS,
	MARKER_LOADS,
	SPACE_LOADS,
	TAB_BLOCKS,
	OPTIONAL_CASES,
	CHAIN_CASES,
	PROJECTION_PARTS,
	PROJECTION_CONSTRUCT_TAGS,
	MARKDOWN_FIXPOINT_CORPUS,
	PARITY_PAGES,
	PARITY_SOURCES,
	PARITY_TRIGGERS,
	PROJECTION_CORPUS,
	RAW_LOADS,
	RAW_THREATS,
	buildPagePairs,
	buildSourcePairs,
	buildText,
	tripMarkdown,
	TEST_SEED,
	assertBlockquoteNode,
	assertCodeBlockNode,
	assertCodeSpanNode,
	assertEmphasisNode,
	assertHeadingNode,
	assertInlineNode,
	assertLinkNode,
	assertListNode,
	assertParagraphNode,
	assertTableNode,
	buildCyclicNode,
	buildDeepBlockNode,
	buildDeepEmphasisInput,
	buildDeepInlineNode,
	buildDeepListInput,
	buildDeepQuoteInput,
	buildHTMLChain,
	buildHostileNode,
	buildProjection,
	buildWideBlocks,
	buildWideHTML,
	cellHandlers,
	collectThroughHeading,
	countHandlers,
	countNodes,
	countQuoteDepth,
	buildCyclicQuote,
	buildItemList,
	buildListChain,
	buildParagraph,
	buildQuoteChain,
	createOrderHandlers,
	createTextHandlers,
	firstBlock,
	guideCountHandlers,
	htmlLikeHandlers,
	inlineText,
	isFabricatedNode,
	isFabricatedTable,
	isRecordLike,
	isUnknownArray,
	narrowFixture,
	projectHTML,
	readCapNode,
	readListChain,
	readQuoteLeaf,
	rewrite,
	shout,
	toHTML,
	upper,
	yieldCompletedMarkdownIndices,
	yieldTrackedMarkdownIndices,
} from './setup.js'

// The subject is `tests/setup.ts` — the behavior this workspace's suites import from it,
// and nothing else. Production behavior reached through those helpers (the parser, the
// guards, `flattenText`, `htmlToMarkdown`, `createProjection`) is proved by the `src:core`
// suites; asserting it again here would move that proof to the wrong project. So each case
// below names a contract the setup module itself owns: what a helper returns, what it
// refuses, the shape a builder emits, and the invariants a data table's consumers rely on.
//
// Every expectation is derived by a route the module cannot share — string scanning over a
// builder's output, tag scanning over a corpus entry, parity arithmetic over a requested
// depth, or the production call the wrapper is claimed to compose. The case matrices and
// derivation helpers are imported from the root setup module.

describe('the assert{Element}Node narrowing family', () => {
	it('hands back the very node it was given when the element matches', () => {
		for (const testCase of BLOCK_CASES) {
			const block = firstBlock(testCase.source)
			expect(block.element).toBe(testCase.element)
			expect(testCase.narrow(block)).toBe(block)
		}
		for (const testCase of INLINE_CASES) {
			const node = assertInlineNode(testCase.source)
			expect(node.element).toBe(testCase.element)
			expect(testCase.narrow(node)).toBe(node)
		}
	})

	it('refuses a node of another element and names the element it found', () => {
		const heading = firstBlock('# h')
		const paragraph = firstBlock('para')
		for (const testCase of BLOCK_CASES) {
			const wrong = testCase.element === 'heading' ? paragraph : heading
			expect(() => testCase.narrow(wrong)).toThrow(
				`expected ${testCase.element}, got ${wrong.element}`,
			)
		}
		const text = assertInlineNode('plain')
		for (const testCase of INLINE_CASES) {
			expect(() => testCase.narrow(text)).toThrow(`expected ${testCase.element}, got text`)
		}
	})

	it('refuses a missing node instead of reading through it', () => {
		for (const testCase of OPTIONAL_CASES) {
			expect(() => testCase.narrow(undefined)).toThrow(
				`expected ${testCase.element}, got undefined`,
			)
		}
	})
})

describe('firstBlock', () => {
	it('returns the leading block rather than any later one', () => {
		expect(firstBlock('# h\n\npara').element).toBe('heading')
		expect(firstBlock('para\n\n# h').element).toBe('paragraph')
	})

	it('refuses a source that yields no block', () => {
		expect(() => firstBlock('')).toThrow('expected at least one block')
		expect(() => firstBlock('   ')).toThrow('expected at least one block')
	})
})

describe('assertInlineNode', () => {
	it('unwraps the paragraph and returns its leading inline node', () => {
		// The snippet's leading run is the text `a `, so the emphasis that follows it
		// must not be what comes back.
		expect(flattenText(assertInlineNode('a *b*'))).toBe('a ')
		expect(assertInlineNode('a *b*').element).toBe('text')
		expect(assertInlineNode('*b* a').element).toBe('emphasis')
	})

	it('refuses a snippet that parses to no block at all', () => {
		expect(() => assertInlineNode('')).toThrow('expected at least one block')
	})
})

describe('inlineText', () => {
	it('joins the nodes in order with nothing between them', () => {
		const nodes = assertParagraphNode(firstBlock('a *b* c')).children
		const parts = nodes.map((node) => flattenText(node))
		expect(parts).toEqual(['a ', 'b', ' c'])
		expect(inlineText(nodes)).toBe('a b c')
		expect(inlineText(nodes)).toBe(parts.join(''))
		expect(inlineText([...nodes].reverse())).toBe(' cba ')
	})

	it('returns the empty string for no nodes', () => {
		expect(inlineText([])).toBe('')
	})
})

describe('projectHTML', () => {
	it('applies the HTML parse and the markdown projection, in that order', () => {
		for (const entry of PROJECTION_CORPUS) {
			expect(projectHTML(entry.html)).toEqual(htmlToMarkdown(parseHTML(entry.html)))
		}
	})
})

describe('buildProjection', () => {
	it('carries the given parts through and defaults every field it was not given', () => {
		expect(buildProjection(PROJECTION_PARTS)).toEqual(createProjection(PROJECTION_PARTS))
		expect(buildProjection({})).toEqual(createProjection({}))
		expect(Object.keys(buildProjection(PROJECTION_PARTS))).toEqual(
			Object.keys(createProjection({})),
		)
	})
})

describe('MARKDOWN_FIXPOINT_CORPUS', () => {
	it('names and sources every entry uniquely, so each registers its own case', () => {
		const names = MARKDOWN_FIXPOINT_CORPUS.map((entry) => entry.name)
		const sources = MARKDOWN_FIXPOINT_CORPUS.map((entry) => entry.source)
		expect(MARKDOWN_FIXPOINT_CORPUS.length).toBeGreaterThan(0)
		expect(new Set(names).size).toBe(names.length)
		expect(new Set(sources).size).toBe(sources.length)
		expect(names.every((name) => name.length > 0)).toBe(true)
	})

	it('carries both emphasis marker families in every entry, which is the parity law it anchors', () => {
		for (const entry of MARKDOWN_FIXPOINT_CORPUS) {
			expect(entry.source).toContain('*')
			expect(entry.source).toContain('_')
			expect(entry.rendered).toContain('*')
			expect(entry.rendered).toContain('_')
		}
	})
})

describe('PROJECTION_CORPUS', () => {
	it('names and sources every entry uniquely, so each registers its own case', () => {
		const names = PROJECTION_CORPUS.map((entry) => entry.name)
		const fragments = PROJECTION_CORPUS.map((entry) => entry.html)
		expect(PROJECTION_CORPUS.length).toBeGreaterThan(0)
		expect(new Set(names).size).toBe(names.length)
		expect(new Set(fragments).size).toBe(fragments.length)
		expect(names.every((name) => name.length > 0)).toBe(true)
	})

	it('covers every construct the projection can emit', () => {
		const tags = collectTags(PROJECTION_CORPUS.map((entry) => entry.html).join(''))
		const missing = PROJECTION_CONSTRUCT_TAGS.filter((tag) => !tags.has(tag))
		expect(missing).toEqual([])
	})

	it('closes every element it opens, so the entries concatenate into one document', () => {
		// The anchor law also runs over the whole corpus joined as a single fragment. An
		// entry left open there would take its neighbour's content into its own subtree.
		for (const entry of PROJECTION_CORPUS) {
			expect(collectUnclosedTags(entry.html)).toEqual([])
		}
		expect(collectUnclosedTags(PROJECTION_CORPUS.map((entry) => entry.html).join(''))).toEqual([])
	})
})

describe('the adversarial node builders', () => {
	it('builds a node whose children array holds the node itself', () => {
		const node = buildCyclicNode()
		expect(readElement(node)).toBe('emphasis')
		expect(readFirstChild(node)).toBe(node)
	})

	it('builds a node that throws from each property a guard inspects', () => {
		const node = buildHostileNode()
		expect(() => readElement(node)).toThrow('hostile getter')
		expect(() => readFirstChild(node)).toThrow('hostile getter')
	})

	it('nests exactly the requested number of levels and bottoms out at its leaf', () => {
		for (const chain of CHAIN_CASES) {
			for (const levels of [0, 1, 7]) {
				const node = chain.build(levels)
				expect(measureChainDepth(node, chain.wrapper)).toBe(levels)
				expect(readElement(readChainLeaf(node, chain.wrapper))).toBe(chain.leaf)
			}
		}
	})
})

describe('the deep markdown source builders', () => {
	it('repeats the blockquote marker once per level and ends with the text', () => {
		for (const levels of [0, 1, 5]) {
			const source = buildDeepQuoteInput(levels, 'tail')
			expect(countToken(source, '> ')).toBe(levels)
			expect(source.endsWith('tail')).toBe(true)
			expect(source.length).toBe(levels * 2 + 'tail'.length)
		}
	})

	it('emits one list line per level, indenting two spaces further each time', () => {
		expect(buildDeepListInput(0)).toBe('')
		for (const levels of [1, 5]) {
			const lines = buildDeepListInput(levels, 'tail').split('\n')
			expect(lines.length).toBe(levels)
			lines.forEach((line, index) => {
				expect(measureIndent(line)).toBe(index * 2)
				expect(line.trimStart().startsWith('- ')).toBe(true)
				expect(line.endsWith('tail')).toBe(index === levels - 1)
			})
		}
	})

	it('alternates the emphasis and link wrappers outward from the text', () => {
		for (const levels of [0, 1, 2, 7]) {
			const source = buildDeepEmphasisInput(levels, 'tail')
			// Emphasis wraps the even depths and a link wraps the odd ones, counting
			// outward from the text.
			expect(countToken(source, '*')).toBe(2 * Math.ceil(levels / 2))
			expect(countToken(source, '](url)')).toBe(Math.floor(levels / 2))
			expect(source).toContain('tail')
		}
	})

	it('defaults the text to leaf', () => {
		expect(buildDeepQuoteInput(1)).toBe('> leaf')
		expect(buildDeepListInput(1)).toBe('- leaf')
		expect(buildDeepEmphasisInput(1)).toBe('*leaf*')
	})
})

describe('TEST_SEED', () => {
	it('reproduces one stream across calls and diverges from its neighbour', () => {
		// `tests/src/core/shapers.test.ts` asserts a contract generates the same value
		// twice from this seed and a different value from `TEST_SEED + 1`, so the seed
		// itself has to hold both properties.
		expect(drawStream(TEST_SEED)).toEqual(drawStream(TEST_SEED))
		expect(drawStream(TEST_SEED)).not.toEqual(drawStream(TEST_SEED + 1))
	})
})

describe('individual node assertion helpers', () => {
	it('narrows every block element through its dedicated helper', () => {
		expect(assertHeadingNode(firstBlock('# h')).level).toBe(1)
		expect(assertListNode(firstBlock('- a')).ordered).toBe(false)
		expect(assertTableNode(firstBlock('| a |\n| --- |\n| 1 |')).header).toHaveLength(1)
		expect(assertCodeBlockNode(firstBlock('```ts\nx\n```')).lang).toBe('ts')
		expect(assertBlockquoteNode(firstBlock('> q')).children).toHaveLength(1)
	})

	it('narrows every inline element through its dedicated helper', () => {
		expect(assertEmphasisNode(assertInlineNode('*e*')).strong).toBe(false)
		expect(assertCodeSpanNode(assertInlineNode('`c`')).value).toBe('c')
		expect(assertLinkNode(assertInlineNode('[t](/u)')).href).toBe('/u')
	})
})

describe('deep node builders and traversal helpers', () => {
	it('constructs deep inline and block node chains with the requested depth', () => {
		expect(measureChainDepth(buildDeepInlineNode(3), 'emphasis')).toBe(3)
		expect(measureChainDepth(buildDeepBlockNode(4), 'blockquote')).toBe(4)
	})

	it('measures quote chains, reads quote leaves, list chains, and cap nodes', () => {
		const quoted = firstBlock(buildDeepQuoteInput(3, 'end'))
		expect(countQuoteDepth(quoted)).toBe(3)
		expect(readQuoteLeaf(quoted, 3)?.element).toBe('paragraph')

		const [leaf, depth] = readListChain(firstBlock(buildDeepListInput(3, 'tail')))
		expect(depth).toBe(3)
		expect(leaf.element).toBe('paragraph')

		const capInput = firstBlock(buildDeepQuoteInput(66, 'cap'))
		expect(readCapNode(capInput)?.element).toBe('paragraph')
	})

	it('builds wide block lists and deep or wide HTML fixtures', () => {
		const wideBlocks = buildWideBlocks()
		expect(wideBlocks.length).toBe(150_000)
		expect(wideBlocks[0]?.element).toBe('rule')

		const htmlChain = buildHTMLChain()
		expect(htmlChain.category).toBe('element')

		const wideHtml = buildWideHTML()
		expect(wideHtml.length).toBe(20_000)
		expect(wideHtml[0]?.category).toBe('element')
	})
})

describe('buildParagraph and buildItemList', () => {
	it('builds the nodes the parser returns for the same text', () => {
		expect(buildParagraph('a')).toEqual(firstBlock('a'))
		expect({ ...buildItemList(buildParagraph('a'), buildParagraph('b')), loose: true }).toEqual(
			firstBlock('- a\n\n  b'),
		)
		expect(buildItemList()).toEqual(firstBlock('-'))
	})
})

describe('collectNodes', () => {
	it('returns every node of a chain deeper than the public walk cap', () => {
		const quoted = firstBlock(buildDeepQuoteInput(64, 'end'))
		expect(collectNodes(quoted).map((node) => node.element)).toEqual([
			...Array.from({ length: 64 }, () => 'blockquote'),
			'paragraph',
			'text',
		])
	})
})

describe('listUnmappedElements', () => {
	it('returns nothing for a document whose every node has a span', () => {
		expect(listUnmappedElements(...parseMarkdownProvenance('# Harbor\n\n- light'))).toEqual([])
	})

	it('names the element of a node that carries no span', () => {
		const [document, spans] = parseMarkdownProvenance('# Harbor\n\n- light')
		const heading = document.children[0]
		const partial = new Map([...spans].filter(([node]) => node !== heading))
		expect(listUnmappedElements(document, partial)).toEqual(['heading'])
	})
})

describe('TAB_BLOCKS', () => {
	it('opens every line of every block with a tab and names each kind one time', () => {
		expect(
			TAB_BLOCKS.flatMap((row) => row.block.split('\n')).every((line) => line[0] === '\t'),
		).toBe(true)
		expect(new Set(TAB_BLOCKS.map((row) => row.name)).size).toBe(TAB_BLOCKS.length)
	})
})

describe('buildCostLoads', () => {
	it('repeats each run to the requested length before each follower', () => {
		const loads = buildCostLoads([['pairs', 'ab']])
		expect(loads.map((load) => load.build(4))).toEqual([
			'abab',
			'ababx',
			'abab\u2028x',
			'abab\u2029x',
			'abab\nx',
		])
		expect(loads[0]?.name).toBe('pairs before the end')
	})

	it('names every shared load one time', () => {
		const loads = [...SPACE_LOADS, ...MARKER_LOADS, ...INLINE_LOADS, ...BLOCK_LOADS]
		const names = loads.map((load) => load.name)
		expect(new Set(names).size).toBe(names.length)
	})
})

describe('buildRepeatedLoad', () => {
	it('repeats whole units between the opening and the closing text', () => {
		expect(buildRepeatedLoad('pairs', 'ab', '>', '<').build(3)).toBe('>abab<')
		expect(buildRepeatedLoad('pairs', 'ab').build(4)).toBe('abab')
	})
})

describe('buildShortRows', () => {
	it('builds one-cell rows under a wide header', () => {
		expect(buildShortRows(3, 2)).toBe('|a|a|a|\n|-|-|-|\n|a|\n|a|\n')
	})
})

describe('INLINE_LOADS and BLOCK_LOADS', () => {
	it('builds documents that grow with the requested length', () => {
		for (const { build } of [...INLINE_LOADS, ...BLOCK_LOADS]) {
			const ratio = build(65_536).length / build(16_384).length
			expect(ratio).toBeGreaterThan(3.8)
			expect(ratio).toBeLessThan(4.2)
		}
	})
})

describe('measureCost', () => {
	it('reads the text five times and never reports less than the floor', () => {
		const reads: string[] = []
		expect(measureCost('a', (text) => reads.push(text))).toBeGreaterThanOrEqual(COST_FLOOR)
		expect(reads).toEqual(['a', 'a', 'a', 'a', 'a'])
	})
})

describe('holdThread', () => {
	it('holds the thread for a time that grows with the length', () => {
		expect(measureCost('a'.repeat(1024), holdThread)).toBeGreaterThanOrEqual(1.5)
		expect(measureCost('a'.repeat(4096), holdThread)).toBeGreaterThanOrEqual(6)
	})
})

describe('measureCostSpan', () => {
	it('compares a load with one four times as long', () => {
		const lengths = new Set<number>()
		const ratio = measureCostSpan(
			(length) => 'a'.repeat(length),
			(text) => {
				lengths.add(text.length)
				holdThread(text)
			},
			4096,
			1,
		)
		expect([...lengths]).toStrictEqual([4096, 16_384])
		expect(ratio).toBeGreaterThan(2)
		expect(ratio).toBeLessThan(COST_RATIO_LIMIT)
	})
})

describe('measureCostRatio', () => {
	it('takes the first length whose read takes 4 ms as the shorter load', () => {
		const lengths = new Set<number>()
		measureCostRatio(
			(length) => 'a'.repeat(length),
			(text) => {
				lengths.add(text.length)
				holdThread(text)
			},
		)
		expect(Math.max(...lengths)).toBe(16_384)
	})

	it('doubles the shorter load two times', () => {
		const lengths = new Set<number>()
		measureCostRatio(
			(length) => 'a'.repeat(length),
			(text) => lengths.add(text.length),
		)
		expect(COST_LENGTHS.every((length, step) => length === 1024 * 2 ** step)).toBe(true)
		expect(Math.max(...lengths)).toBe(4 * Math.max(...COST_LENGTHS))
	})

	it('stays under COST_RATIO_LIMIT for a reader that reads each character one time', () => {
		expect(
			measureCostRatio(
				(length) => `${' '.repeat(length)}x`,
				(text) => /^ +$/.test(text),
			),
		).toBeLessThan(COST_RATIO_LIMIT)
	})

	it('stays under COST_RATIO_LIMIT for a reader whose cost steps up at one length', () => {
		expect(
			measureCostRatio(
				(length) => 'a'.repeat(length),
				(text) => holdThread(text.length < 16_384 ? text : text.repeat(3)),
			),
		).toBeLessThan(COST_RATIO_LIMIT)
	}, 30_000)

	it('passes COST_RATIO_LIMIT for a reader that starts again at each character', () => {
		expect(
			measureCostRatio(
				(length) => `${' '.repeat(length)}x`,
				(text) => /\s+$/.test(text),
			),
		).toBeGreaterThan(COST_RATIO_LIMIT)
	}, 30_000)
})

describe('rewriters and fold handler tables', () => {
	it('transforms text nodes through upper, shout, and rewrite while leaving non-text intact', () => {
		const text = { element: 'text', value: 'hi' } as const
		const br = { element: 'break' } as const
		expect(upper(text)).toEqual({ element: 'text', value: 'HI' })
		expect(upper(br)).toBe(br)
		expect(shout(text)).toEqual({ element: 'text', value: 'hi!' })
		expect(shout(br)).toBe(br)
		expect(rewrite(text)).toEqual({ element: 'text', value: 'X' })
		expect(rewrite(br)).toBe(br)
	})

	it('folds markdown trees through countHandlers, cellHandlers, htmlLikeHandlers, toHTML, and guideCountHandlers', () => {
		const headingDoc = new Markdown('# Hi')
		const tableDoc = new Markdown('| a | b |\n| - | - |\n| 1 | 2 |')
		expect(headingDoc.fold(countHandlers)).toBe(3)
		expect(headingDoc.fold(guideCountHandlers)).toBe(2)
		expect(headingDoc.fold(htmlLikeHandlers)).toBe('<h1>Hi</h1>')
		expect(headingDoc.fold(toHTML)).toBe('<h1>Hi</h1>')
		expect(tableDoc.fold(cellHandlers)).toBe('a,b,1,2')
	})

	it('wraps a leaf in quotes and lists and builds a quote that contains itself', () => {
		const leaf = firstBlock('x')
		expect(buildQuoteChain(leaf, 2)).toEqual({
			element: 'blockquote',
			children: [{ element: 'blockquote', children: [leaf] }],
		})
		expect(renderMarkdown(buildListChain(leaf, 2))).toBe('- * x')
		const cyclic = buildCyclicQuote('x')
		expect(cyclic.children[0]).toEqual(leaf)
		expect(cyclic.children[1]).toBe(cyclic)
	})

	it('reads "- - *" back to the same lists, which one bullet writes as the rule "- - -"', () => {
		const lists = firstBlock('- - *')
		expect(lists).toEqual(buildItemList(buildItemList(buildItemList())))
		expect(firstBlock('- - -')).toEqual({ element: 'rule' })
		expect(renderMarkdown(lists)).toBe('- * - ')
		expect(firstBlock(renderMarkdown(lists))).toEqual(lists)
	})

	it('records ordered and table-text folds via handler factories', () => {
		const order: string[] = []
		expect(new Markdown('# Hi').fold(createOrderHandlers(order))).toBe('document')
		expect(order).toEqual(['text', 'heading', 'document'])

		const cells: string[] = []
		expect(new Markdown('| a | b |\n| - | - |\n| 1 | 2 |').fold(createTextHandlers(cells))).toBe(
			'a,b,1,2',
		)
		expect(cells).toEqual(['a', 'b', '1', '2'])
	})

	it('counts and collects walked nodes asynchronously', async () => {
		const doc = new Markdown('# Title\n\npara')
		expect(await countNodes(doc.walk())).toBe(5)
		const collected: MarkdownNode[] = []
		await collectThroughHeading(doc.walk(), collected)
		expect(collected.map((node) => node.element)).toEqual(['document', 'heading'])
	})
})

describe('fixture shape guards', () => {
	it('checks fabricated object, array, and narrowed shapes', () => {
		expect(isUnknownArray([])).toBe(true)
		expect(isUnknownArray({})).toBe(false)
		expect(isRecordLike({})).toBe(true)
		expect(isRecordLike(null)).toBe(false)
		expect(isFabricatedNode({ element: 'document', children: [] })).toBe(true)
		expect(isFabricatedNode('no')).toBe(false)
		expect(isFabricatedTable({ element: 'table', header: [], rows: [] })).toBe(true)
		expect(isFabricatedTable(null)).toBe(false)
		const doc = narrowFixture({ element: 'document', children: [] }, isMarkdownDocument)
		expect(isHeadingNode(firstBlock('# a'))).toBe(true)
		expect(doc.element).toBe('document')
		expect(() => narrowFixture('bad', isMarkdownDocument)).toThrow('fabricated shape')
	})

	it('yields tracked and completed markdown index sequences', () => {
		const state = { closed: 0 }
		const tracked = yieldTrackedMarkdownIndices(state)
		expect(tracked.next()).toEqual({ done: false, value: 0 })
		expect(tracked.return(undefined)).toEqual({ done: true, value: undefined })
		expect(state.closed).toBe(1)

		const completed = yieldCompletedMarkdownIndices()
		expect(completed.next()).toEqual({ done: false, value: 0 })
		expect(completed.next()).toEqual({ done: true, value: 99 })
	})
})

describe('parity fixtures', () => {
	it('places a pair beside each other and in each element or block that holds blocks', () => {
		expect(buildPagePairs('<p>a</p>', '<p>b</p>')[0]).toBe('<p>a</p><p>b</p>')
		expect(buildPagePairs('a', 'b')).toHaveLength(5)
		expect(buildSourcePairs('a\n\nb', 'c')[1]).toBe('- a\n\n  b\n  c\n- c')
	})

	it('takes a tree to a page and back', () => {
		const document = projectHTML('<p>a <b>b</b></p>')
		expect(tripMarkdown(document)).toEqual(document)
		expect(document.children).toEqual([
			{
				element: 'paragraph',
				children: [
					buildText('a '),
					{ element: 'emphasis', strong: true, children: [buildText('b')] },
				],
			},
		])
	})

	it('lists each parity source one time', () => {
		for (const list of [PARITY_PAGES, [...PARITY_SOURCES, ...PARITY_TRIGGERS], RAW_THREATS])
			expect(new Set(list).size).toBe(list.length)
		expect(new Set(RAW_LOADS.map(({ name }) => name)).size).toBe(RAW_LOADS.length)
	})
})
