import type { ElementNode, HTMLDocument } from '@orkestrel/html'
import type { MatrixCase, MatrixSubject, StateScenario } from '@orkestrel/test'
import type { MarkdownDocument, MarkdownProjection } from '@src/core'
import { isDeepStrictEqual } from 'node:util'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseDocument as parseHTML } from '@orkestrel/html'
import { buildMatrixSubjects, resolveRoot } from '@orkestrel/test'
import {
	Markdown,
	MarkdownLineIterator,
	createProjection,
	delimiterToAlignments,
	flattenText,
	htmlToMarkdown,
	isLinkNode,
	isMarkdownDocument,
	isTableNode,
	mergeProjections,
	parseInline,
	parseMarkdown,
	projectHTMLNode,
	renderMarkdown,
	renderMarkdownHTML,
	splitLines,
	unescapeText,
	walkMarkdownNodes,
} from '@src/core'
import { buildDeepQuoteInput, buildProjection, readCapNode } from './setup.js'

/** Holds the absolute workspace root every path in this module resolves against. */
export const WORKSPACE_ROOT = fileURLToPath(resolveRoot(import.meta))

/** Holds the directory storing test-only Markdown decision matrices. */
export const MATRIX_DIRECTORY = join(WORKSPACE_ROOT, 'tests', 'fixtures', 'matrices')

/** Lists every rule area modeled by `tests/fixtures/matrices/markdown.md`. */
export const MARKDOWN_AREAS: readonly string[] = Object.freeze([
	'block',
	'fence',
	'table',
	'inline',
	'escaping',
	'iterator',
])

/** Lists every rule condition identifier covered by `tests/fixtures/matrices/markdown.md`. */
export const MARKDOWN_CONDITIONS: readonly string[] = Object.freeze([
	'atxHeading1To6',
	'sevenHashes',
	'hashNoSpace',
	'thematicBreak3',
	'twoDashes',
	'blockquoteMarker',
	'listBulletMarker',
	'quoteAtMaxDepth',
	'backtickMatchClose',
	'tildeInBacktick',
	'backtickInTilde',
	'longerCloseRun',
	'unterminatedFence',
	'headerAndDelimiter',
	'pipeWithoutDelimiter',
	'columnAlignment',
	'escapedPipeCell',
	'emphasisMatched',
	'emphasisSpaceAfter',
	'codeSpanPadded',
	'codeSpanAllSpaces',
	'linkBalanced',
	'imageWithDest',
	'imageNoDest',
	'hardBreakInternal',
	'hardBreakAtEnd',
	'escapablePunctuation',
	'nonEscapableChar',
	'trailingBackslash',
	'xssLinkScheme',
	'xssRawScript',
	'emptyInput',
	'transition',
])

/** Lists every state modeled for {@link MarkdownLineIterator}. */
export const MARKDOWN_ITERATOR_STATES: readonly MarkdownIteratorState[] = Object.freeze([
	'primed',
	'exhausted',
])

/** Lists every event modeled for {@link MarkdownLineIterator}. */
export const MARKDOWN_ITERATOR_EVENTS: readonly MarkdownIteratorEvent[] = Object.freeze([
	'peek',
	'consume',
])

/** Pairs prose concepts in `why` cells with the condition columns that ground them. */
export const MARKDOWN_SPOKEN_RULES: ReadonlyArray<readonly [RegExp, readonly string[]]> =
	Object.freeze([
		[/\bwhen flag is (?:true|false)\b/u, ['flag']],
		[/\bwhile in (?:primed|exhausted)\b/u, ['from']],
		[/\bwhen hasNext is (?:true|false)\b/u, ['hasNext']],
	])

/** Identifies the lifecycle states of {@link MarkdownLineIterator}. */
export type MarkdownIteratorState = 'primed' | 'exhausted'

/** Identifies the lifecycle events of {@link MarkdownLineIterator}. */
export type MarkdownIteratorEvent = 'peek' | 'consume'

/** Holds mutable scenario execution state for {@link MarkdownLineIterator} statechart proofs. */
export interface MarkdownIteratorContext {
	iterator: MarkdownLineIterator
	peeked: number | undefined
	consumed: IteratorResult<number> | undefined
}

/** Adopts a document only when its complete Markdown shape is valid. */
export function adopt(candidate: unknown): Markdown | undefined {
	if (!isMarkdownDocument(candidate)) return undefined
	return new Markdown(candidate)
}

/** Projects a `kbd` element as a code span and delegates every other container. */
export function projectKbdNode(
	node: ElementNode | HTMLDocument,
	children: readonly MarkdownProjection[],
): MarkdownProjection {
	if (node.category === 'element' && node.name === 'kbd') {
		const merged = mergeProjections(children)
		return createProjection({
			inlines: [{ element: 'code', value: merged.text }],
			text: merged.text,
		})
	}
	return projectHTMLNode(node, children)
}

/** Extracts every Surface-table identifier from a guide through Markdown itself. */
export function extractSurfaceNames(source: string): readonly string[] {
	const markdown = new Markdown(source)
	const tables = markdown.filter(isTableNode)
	return tables.flatMap((table) =>
		table.rows.map((row) => flattenText({ element: 'paragraph', children: row[0] ?? [] })),
	)
}

/** Builds an empty HTML element fixture with the given tag name. */
export function buildElement(name: string): ElementNode {
	return { category: 'element', name, attributes: [], children: [] }
}

/** Builds a single-run {@link MarkdownProjection} carrying plain text. */
export function buildText(value: string): MarkdownProjection {
	return buildProjection({ inlines: [{ element: 'text', value }], text: value })
}

export const ADOPTION_CASES = [
	{ label: 'a foreign root element', candidate: { element: 'bogus' } },
	{ label: 'a document without children', candidate: { element: 'document' } },
	{
		label: 'a document whose nested text node lacks its value',
		candidate: {
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text' }] }],
		},
	},
	{ label: 'a markdown source string', candidate: '# Title' },
	{ label: 'null', candidate: null },
]

export const SURFACE_CASES = [
	{ label: 'an empty source', source: '' },
	{ label: 'prose without a table', source: '# Guide\n\nThe `scanLink` function reads a link.' },
	{ label: 'a table with a header and no body row', source: '| Name |\n| --- |' },
]

/** Builds a complete {@link MatrixSubject} for `tests/fixtures/matrices/markdown.md`. */
export function buildMarkdownSubject(fields: Partial<MatrixSubject>): MatrixSubject {
	return {
		area: 'block',
		condition: 'na',
		flag: 'na',
		from: 'na',
		event: 'na',
		hasNext: 'na',
		...fields,
	}
}

/** Observes real `markdown` parser, renderer, and iterator behavior across `tests/fixtures/matrices/markdown.md`. */
export function collectMarkdownCases(): readonly MatrixCase[] {
	const cases: MatrixCase[] = []

	// Block cases
	const headingBlock = parseMarkdown('# Title').children[0]
	cases.push({
		label: 'block/atxHeading1To6',
		subject: buildMarkdownSubject({ area: 'block', condition: 'atxHeading1To6' }),
		observed: {
			behavior: headingBlock?.element === 'heading' ? 'headingBlock' : 'other',
			element: headingBlock?.element ?? 'clear',
			to: 'na',
		},
	})

	const sevenHashesBlock = parseMarkdown('####### too deep').children[0]
	cases.push({
		label: 'block/sevenHashes',
		subject: buildMarkdownSubject({ area: 'block', condition: 'sevenHashes' }),
		observed: {
			behavior: sevenHashesBlock?.element === 'paragraph' ? 'degradesPara' : 'other',
			element: sevenHashesBlock?.element ?? 'clear',
			to: 'na',
		},
	})

	const hashNoSpaceBlock = parseMarkdown('#notaheading').children[0]
	cases.push({
		label: 'block/hashNoSpace',
		subject: buildMarkdownSubject({ area: 'block', condition: 'hashNoSpace' }),
		observed: {
			behavior: hashNoSpaceBlock?.element === 'paragraph' ? 'degradesPara' : 'other',
			element: hashNoSpaceBlock?.element ?? 'clear',
			to: 'na',
		},
	})

	const breakBlock = parseMarkdown('---').children[0]
	cases.push({
		label: 'block/thematicBreak3',
		subject: buildMarkdownSubject({ area: 'block', condition: 'thematicBreak3' }),
		observed: {
			behavior: breakBlock?.element === 'rule' ? 'thematicBreak' : 'other',
			element: breakBlock?.element ?? 'clear',
			to: 'na',
		},
	})

	const twoDashesBlock = parseMarkdown('--').children[0]
	cases.push({
		label: 'block/twoDashes',
		subject: buildMarkdownSubject({ area: 'block', condition: 'twoDashes' }),
		observed: {
			behavior: twoDashesBlock?.element === 'paragraph' ? 'degradesPara' : 'other',
			element: twoDashesBlock?.element ?? 'clear',
			to: 'na',
		},
	})

	const quoteBlock = parseMarkdown('> quote').children[0]
	cases.push({
		label: 'block/blockquoteMarker',
		subject: buildMarkdownSubject({ area: 'block', condition: 'blockquoteMarker' }),
		observed: {
			behavior: quoteBlock?.element === 'blockquote' ? 'nestedBlockquote' : 'other',
			element: quoteBlock?.element ?? 'clear',
			to: 'na',
		},
	})

	const listBlock = parseMarkdown('- item').children[0]
	cases.push({
		label: 'block/listBulletMarker',
		subject: buildMarkdownSubject({ area: 'block', condition: 'listBulletMarker' }),
		observed: {
			behavior: listBlock?.element === 'list' ? 'listBlock' : 'other',
			element: listBlock?.element ?? 'clear',
			to: 'na',
		},
	})

	const deepDoc = parseMarkdown(buildDeepQuoteInput(200, 'leaf'))
	const leafAtCap = readCapNode(deepDoc.children[0])
	cases.push({
		label: 'block/quoteAtMaxDepth',
		subject: buildMarkdownSubject({ area: 'block', condition: 'quoteAtMaxDepth' }),
		observed: {
			behavior: leafAtCap?.element === 'paragraph' ? 'degradesPara' : 'other',
			element: leafAtCap?.element ?? 'clear',
			to: 'na',
		},
	})

	// Fence cases
	const backtickClosed = parseMarkdown('```ts\ncode\n```').children[0]
	cases.push({
		label: 'fence/backtickMatchClose',
		subject: buildMarkdownSubject({ area: 'fence', condition: 'backtickMatchClose' }),
		observed: {
			behavior:
				backtickClosed?.element === 'fence' && backtickClosed.code === 'code'
					? 'closedVerbatim'
					: 'other',
			element: backtickClosed?.element ?? 'clear',
			to: 'na',
		},
	})

	const tildeInside = parseMarkdown('```\ncode\n~~~\nmore').children[0]
	cases.push({
		label: 'fence/tildeInBacktick',
		subject: buildMarkdownSubject({ area: 'fence', condition: 'tildeInBacktick' }),
		observed: {
			behavior:
				tildeInside?.element === 'fence' && tildeInside.code === 'code\n~~~\nmore'
					? 'staysOpen'
					: 'other',
			element: tildeInside?.element ?? 'clear',
			to: 'na',
		},
	})

	const backtickInside = parseMarkdown('~~~\ncode\n```\nmore').children[0]
	cases.push({
		label: 'fence/backtickInTilde',
		subject: buildMarkdownSubject({ area: 'fence', condition: 'backtickInTilde' }),
		observed: {
			behavior:
				backtickInside?.element === 'fence' && backtickInside.code === 'code\n```\nmore'
					? 'staysOpen'
					: 'other',
			element: backtickInside?.element ?? 'clear',
			to: 'na',
		},
	})

	const longerClose = parseMarkdown('```\ncode\n`````').children[0]
	cases.push({
		label: 'fence/longerCloseRun',
		subject: buildMarkdownSubject({ area: 'fence', condition: 'longerCloseRun' }),
		observed: {
			behavior:
				longerClose?.element === 'fence' && longerClose.code === 'code'
					? 'closedVerbatim'
					: 'other',
			element: longerClose?.element ?? 'clear',
			to: 'na',
		},
	})

	const unterminated = parseMarkdown('```ts\nline1\nline2').children[0]
	cases.push({
		label: 'fence/unterminatedFence',
		subject: buildMarkdownSubject({ area: 'fence', condition: 'unterminatedFence' }),
		observed: {
			behavior:
				unterminated?.element === 'fence' && unterminated.code === 'line1\nline2'
					? 'runsToEof'
					: 'other',
			element: unterminated?.element ?? 'clear',
			to: 'na',
		},
	})

	// Table cases
	const validTable = parseMarkdown('| a | b |\n| - | - |\n| 1 | 2 |').children[0]
	cases.push({
		label: 'table/headerAndDelimiter',
		subject: buildMarkdownSubject({ area: 'table', condition: 'headerAndDelimiter' }),
		observed: {
			behavior: validTable?.element === 'table' ? 'parsedTable' : 'other',
			element: validTable?.element ?? 'clear',
			to: 'na',
		},
	})

	const lonePipe = parseMarkdown('| a | b |\njust text').children[0]
	cases.push({
		label: 'table/pipeWithoutDelimiter',
		subject: buildMarkdownSubject({ area: 'table', condition: 'pipeWithoutDelimiter' }),
		observed: {
			behavior: lonePipe?.element === 'paragraph' ? 'degradesPara' : 'other',
			element: lonePipe?.element ?? 'clear',
			to: 'na',
		},
	})

	const alignedTable = parseMarkdown('| a | b | c | d |\n| :- | :-: | -: | - |\n| 1 | 2 | 3 | 4 |')
		.children[0]
	const alignments = delimiterToAlignments('| :- | :-: | -: | - |')
	cases.push({
		label: 'table/columnAlignment',
		subject: buildMarkdownSubject({ area: 'table', condition: 'columnAlignment' }),
		observed: {
			behavior:
				alignedTable?.element === 'table' && alignments.join(',') === 'left,center,right,'
					? 'alignedColumns'
					: 'other',
			element: alignedTable?.element ?? 'clear',
			to: 'na',
		},
	})

	const escapedTable = parseMarkdown('| a\\|b |\n| - |\n| x |').children[0]
	const cellText = escapedTable?.element === 'table' ? flattenText(escapedTable) : ''
	cases.push({
		label: 'table/escapedPipeCell',
		subject: buildMarkdownSubject({ area: 'table', condition: 'escapedPipeCell' }),
		observed: {
			behavior: cellText === 'a|bx' ? 'literalPipe' : 'other',
			element: escapedTable?.element ?? 'clear',
			to: 'na',
		},
	})

	// Inline cases
	const emNode = parseInline('*em*')[0]
	cases.push({
		label: 'inline/emphasisMatched',
		subject: buildMarkdownSubject({ area: 'inline', condition: 'emphasisMatched' }),
		observed: {
			behavior: emNode?.element === 'emphasis' ? 'wrappedEmphasis' : 'other',
			element: emNode?.element ?? 'clear',
			to: 'na',
		},
	})

	const spacedEmNode = parseInline('a * b * c')[0]
	cases.push({
		label: 'inline/emphasisSpaceAfter',
		subject: buildMarkdownSubject({ area: 'inline', condition: 'emphasisSpaceAfter' }),
		observed: {
			behavior:
				spacedEmNode?.element === 'text' && spacedEmNode.value === 'a * b * c'
					? 'literalText'
					: 'other',
			element: spacedEmNode?.element ?? 'clear',
			to: 'na',
		},
	})

	const paddedCode = parseInline('` a `')[0]
	cases.push({
		label: 'inline/codeSpanPadded',
		subject: buildMarkdownSubject({ area: 'inline', condition: 'codeSpanPadded' }),
		observed: {
			behavior:
				paddedCode?.element === 'code' && paddedCode.value === 'a' ? 'trimmedOneSpace' : 'other',
			element: paddedCode?.element ?? 'clear',
			to: 'na',
		},
	})

	const blankCode = parseInline('`  `')[0]
	cases.push({
		label: 'inline/codeSpanAllSpaces',
		subject: buildMarkdownSubject({ area: 'inline', condition: 'codeSpanAllSpaces' }),
		observed: {
			behavior:
				blankCode?.element === 'code' && blankCode.value === '  ' ? 'keptWhitespace' : 'other',
			element: blankCode?.element ?? 'clear',
			to: 'na',
		},
	})

	const balancedLink = parseInline('[a [b] c](x\\)y)')[0]
	cases.push({
		label: 'inline/linkBalanced',
		subject: buildMarkdownSubject({ area: 'inline', condition: 'linkBalanced' }),
		observed: {
			behavior:
				balancedLink?.element === 'link' && balancedLink.href === 'x)y' ? 'parsedLink' : 'other',
			element: balancedLink?.element ?? 'clear',
			to: 'na',
		},
	})

	const imageNode = parseInline('![alt](x.png)')[0]
	cases.push({
		label: 'inline/imageWithDest',
		subject: buildMarkdownSubject({ area: 'inline', condition: 'imageWithDest' }),
		observed: {
			behavior: imageNode?.element === 'image' ? 'parsedImage' : 'other',
			element: imageNode?.element ?? 'clear',
			to: 'na',
		},
	})

	const missingDest = parseInline('before ![alt] after')[0]
	cases.push({
		label: 'inline/imageNoDest',
		subject: buildMarkdownSubject({ area: 'inline', condition: 'imageNoDest' }),
		observed: {
			behavior:
				missingDest?.element === 'text' && missingDest.value === 'before ![alt] after'
					? 'literalText'
					: 'other',
			element: missingDest?.element ?? 'clear',
			to: 'na',
		},
	})

	const internalBreak = parseMarkdown('a  \nb').children[0]
	const secondInline =
		internalBreak?.element === 'paragraph' ? internalBreak.children[1] : undefined
	cases.push({
		label: 'inline/hardBreakInternal',
		subject: buildMarkdownSubject({ area: 'inline', condition: 'hardBreakInternal' }),
		observed: {
			behavior: secondInline?.element === 'break' ? 'emittedBreak' : 'other',
			element: secondInline?.element ?? 'clear',
			to: 'na',
		},
	})

	const trailingSpaces = parseMarkdown('line  ').children[0]
	const trailingInline =
		trailingSpaces?.element === 'paragraph' ? trailingSpaces.children[0] : undefined
	cases.push({
		label: 'inline/hardBreakAtEnd',
		subject: buildMarkdownSubject({ area: 'inline', condition: 'hardBreakAtEnd' }),
		observed: {
			behavior:
				trailingSpaces?.element === 'paragraph' &&
				trailingSpaces.children.length === 1 &&
				trailingInline?.element === 'text'
					? 'omittedBreak'
					: 'other',
			element: trailingInline?.element ?? 'clear',
			to: 'na',
		},
	})

	// Escaping and HTML sanitization cases
	cases.push({
		label: 'escaping/escapablePunctuation',
		subject: buildMarkdownSubject({ area: 'escaping', condition: 'escapablePunctuation' }),
		observed: {
			behavior: unescapeText('a\\*b') === 'a*b' ? 'unescapedLiteral' : 'other',
			element: 'text',
			to: 'na',
		},
	})

	cases.push({
		label: 'escaping/nonEscapableChar',
		subject: buildMarkdownSubject({ area: 'escaping', condition: 'nonEscapableChar' }),
		observed: {
			behavior: unescapeText('a\\zb') === 'a\\zb' ? 'keptBackslash' : 'other',
			element: 'text',
			to: 'na',
		},
	})

	cases.push({
		label: 'escaping/trailingBackslash',
		subject: buildMarkdownSubject({ area: 'escaping', condition: 'trailingBackslash' }),
		observed: {
			behavior: unescapeText('a\\') === 'a\\' ? 'keptBackslash' : 'other',
			element: 'text',
			to: 'na',
		},
	})

	const safeLinkHtml = renderMarkdownHTML(parseMarkdown('[click](javascript:alert(1))'))
	cases.push({
		label: 'escaping/xssLinkScheme',
		subject: buildMarkdownSubject({ area: 'escaping', condition: 'xssLinkScheme', flag: true }),
		observed: {
			behavior: !safeLinkHtml.includes('javascript:') ? 'sanitizedHref' : 'unsafe',
			element: 'html',
			to: 'na',
		},
	})

	const escapedHtml = renderMarkdownHTML(parseMarkdown('<script>x</script>'))
	cases.push({
		label: 'escaping/xssRawScript',
		subject: buildMarkdownSubject({ area: 'escaping', condition: 'xssRawScript', flag: false }),
		observed: {
			behavior: escapedHtml.includes('&lt;script&gt;') ? 'escapedHtml' : 'unsafe',
			element: 'html',
			to: 'na',
		},
	})

	// Iterator empty construction rule + transitions
	const emptyIterator = new MarkdownLineIterator(splitLines('').slice(0, 0).keys())
	cases.push({
		label: 'iterator/emptyInput',
		subject: buildMarkdownSubject({ area: 'iterator', condition: 'emptyInput' }),
		observed: {
			behavior: emptyIterator.value === undefined ? 'startsExhausted' : 'other',
			element: 'iterator',
			to: 'na',
		},
	})

	const peekPrimed = new MarkdownLineIterator([0, 1].values())
	const peekedVal = peekPrimed.value
	cases.push({
		label: 'iterator/primed/peek',
		subject: buildMarkdownSubject({
			area: 'iterator',
			condition: 'transition',
			from: 'primed',
			event: 'peek',
			hasNext: true,
		}),
		observed: {
			behavior: peekedVal === 0 && peekPrimed.value === 0 ? 'yieldsLookahead' : 'other',
			element: 'na',
			to: peekPrimed.value === undefined ? 'exhausted' : 'primed',
		},
	})

	const advancePrimed = new MarkdownLineIterator([0, 1].values())
	const firstRead = advancePrimed.next()
	cases.push({
		label: 'iterator/primed/consume/hasNext-true',
		subject: buildMarkdownSubject({
			area: 'iterator',
			condition: 'transition',
			from: 'primed',
			event: 'consume',
			hasNext: true,
		}),
		observed: {
			behavior: !firstRead.done && advancePrimed.value === 1 ? 'advancesLookahead' : 'other',
			element: 'na',
			to: advancePrimed.value === undefined ? 'exhausted' : 'primed',
		},
	})

	const exhaustPrimed = new MarkdownLineIterator([0].values())
	const lastRead = exhaustPrimed.next()
	cases.push({
		label: 'iterator/primed/consume/hasNext-false',
		subject: buildMarkdownSubject({
			area: 'iterator',
			condition: 'transition',
			from: 'primed',
			event: 'consume',
			hasNext: false,
		}),
		observed: {
			behavior: !lastRead.done && exhaustPrimed.value === undefined ? 'becomesDone' : 'other',
			element: 'na',
			to: exhaustPrimed.value === undefined ? 'exhausted' : 'primed',
		},
	})

	const peekExhausted = new MarkdownLineIterator([].values())
	cases.push({
		label: 'iterator/exhausted/peek',
		subject: buildMarkdownSubject({
			area: 'iterator',
			condition: 'transition',
			from: 'exhausted',
			event: 'peek',
			hasNext: false,
		}),
		observed: {
			behavior: peekExhausted.value === undefined ? 'readsUndefined' : 'other',
			element: 'na',
			to: peekExhausted.value === undefined ? 'exhausted' : 'primed',
		},
	})

	const consumeExhausted = new MarkdownLineIterator([].values())
	const doneRead = consumeExhausted.next()
	cases.push({
		label: 'iterator/exhausted/consume',
		subject: buildMarkdownSubject({
			area: 'iterator',
			condition: 'transition',
			from: 'exhausted',
			event: 'consume',
			hasNext: false,
		}),
		observed: {
			behavior: doneRead.done && consumeExhausted.value === undefined ? 'staysDone' : 'other',
			element: 'na',
			to: consumeExhausted.value === undefined ? 'exhausted' : 'primed',
		},
	})

	return cases
}

/** Lists the values of every condition axis of `tests/fixtures/matrices/strike.md`. */
export const STRIKE_AXES: Readonly<Record<string, readonly string[]>> = Object.freeze({
	run: Object.freeze(['one', 'two', 'three', 'uneven']),
	flank: Object.freeze(['closed', 'spaced', 'intraword', 'punctuated']),
	beside: Object.freeze([
		'plain',
		'emphasisInside',
		'emphasisOutside',
		'crossed',
		'code',
		'link',
		'escaped',
	]),
	door: Object.freeze(['markdown', 'html']),
})

/** Pairs the markers of each `run` value, for Markdown and for HTML. */
export const STRIKE_MARKERS: Readonly<
	Record<string, Readonly<Record<string, readonly [open: string, close: string]>>>
> = Object.freeze({
	markdown: Object.freeze({
		one: ['~', '~'] as const,
		two: ['~~', '~~'] as const,
		three: ['~~~', '~~~'] as const,
		uneven: ['~~', '~'] as const,
	}),
	html: Object.freeze({
		one: ['<s>', '</s>'] as const,
		two: ['<del>', '</del>'] as const,
		three: ['<strike>', '</strike>'] as const,
		uneven: ['<del><s>', '</s></del>'] as const,
	}),
})

/** Pairs the text that each `flank` value puts outside and inside the markers. */
export const STRIKE_FLANKS: Readonly<
	Record<string, readonly [before: string, inner: string, after: string]>
> = Object.freeze({
	closed: ['A ', '', ' B'] as const,
	spaced: ['A ', ' ', ' B'] as const,
	intraword: ['A', '', 'B'] as const,
	punctuated: ['(', '', ')'] as const,
})

/** Builds the source text of one subject of `tests/fixtures/matrices/strike.md`. */
export function buildStrikeSource(subject: MatrixSubject): string {
	const html = subject.door === 'html'
	const [open, close] = STRIKE_MARKERS[String(subject.door)]?.[String(subject.run)] ?? ['', '']
	const [before, inner, after] = STRIKE_FLANKS[String(subject.flank)] ?? ['', '', '']
	const [em, end] = html ? ['<em>', '</em>'] : ['*', '*']
	const struck = `${open}${inner}late${inner}${close}`
	switch (subject.beside) {
		case 'emphasisInside':
			return `${before}${open}${inner}${em}late${end}${inner}${close}${after}`
		case 'emphasisOutside':
			return `${before}${em}${struck}${end}${after}`
		case 'crossed':
			return `${before}${open}${inner}late ${em}load${inner}${close} due${end}${after}`
		case 'code':
			return html
				? `${before}${open}${inner}<code>late</code>${inner}${close}${after}`
				: `${before}${open}${inner}\`late\`${inner}${close}${after}`
		case 'link':
			return html
				? `${before}${open}${inner}<a href="/late">late</a>${inner}${close}${after}`
				: `${before}${open}${inner}[late](/late)${inner}${close}${after}`
		case 'escaped':
			return html
				? `${before}${open}${inner}~late~${inner}${close}${after}`
				: `${before}${struck.replaceAll('~', '\\~')}${after}`
		default:
			return `${before}${struck}${after}`
	}
}

/** Checks whether the canonical Markdown of a document parses to an equal document. */
export function matchesRoundTrip(document: MarkdownDocument): boolean {
	return isDeepStrictEqual(parseMarkdown(renderMarkdown(document)), document)
}

/** Observes struck text over the full product of {@link STRIKE_AXES}. */
export function collectStrikeCases(): readonly MatrixCase[] {
	return buildMatrixSubjects(STRIKE_AXES).map((subject) => {
		const source = buildStrikeSource(subject)
		const document =
			subject.door === 'html'
				? htmlToMarkdown(parseHTML(`<p>${source}</p>`))
				: parseMarkdown(source)
		const struck = Array.from(walkMarkdownNodes(document)).filter(
			(node) => String(node.element) === 'strike',
		)
		const [first] = struck
		return {
			label: `${Object.values(subject).join('/')} ${JSON.stringify(source)}`,
			subject,
			observed: {
				element: struck.length === 0 ? 'text' : struck.length === 1 ? 'strike' : 'several',
				words: first === undefined ? 'absent' : flattenText(first),
				equal: matchesRoundTrip(document) ? 'yes' : 'no',
			},
		}
	})
}

/** Lists the values of every condition axis of `tests/fixtures/matrices/address.md`. */
export const ADDRESS_AXES: Readonly<Record<string, readonly string[]>> = Object.freeze({
	kind: Object.freeze(['http', 'https', 'www', 'mailbox']),
	before: Object.freeze(['start', 'line', 'space', 'marker', 'parenthesis', 'letter', 'quote']),
	domain: Object.freeze(['valid', 'numbered', 'release', 'mixed', 'short', 'underscored']),
	end: Object.freeze(['plain', 'period', 'parenthesis', 'paired', 'entity', 'quote', 'marker']),
	place: Object.freeze([
		'paragraph',
		'heading',
		'cell',
		'item',
		'loose',
		'link',
		'image',
		'code',
		'tag',
	]),
})

/** Gives the source text of each value that `tests/fixtures/matrices/address.md` writes literally. */
export const ADDRESS_PARTS: Readonly<Record<string, Readonly<Record<string, string>>>> =
	Object.freeze({
		kind: Object.freeze({ http: 'http://', https: 'https://', www: 'www.', mailbox: 'dock@' }),
		before: Object.freeze({
			start: '',
			line: 'late\n',
			space: 'late ',
			marker: '*',
			parenthesis: '(',
			letter: 'é',
			quote: '"',
		}),
		domain: Object.freeze({
			valid: 'harbor.example',
			numbered: '8.4.6',
			release: '1.0.0-beta',
			mixed: '8.depot7',
			short: 'harborline',
			underscored: 'harbor_line.example',
		}),
		end: Object.freeze({
			plain: '',
			period: '.',
			parenthesis: ')',
			paired: '/(x)',
			entity: '&copy;',
			quote: '"',
			marker: '*',
		}),
	})

/** Builds the source text of one subject of `tests/fixtures/matrices/address.md`. */
export function buildAddressSource(subject: MatrixSubject): string {
	const [kind, before, domain, end] = ['kind', 'before', 'domain', 'end'].map(
		(column) => ADDRESS_PARTS[column]?.[String(subject[column])] ?? '',
	)
	const words = `${before}${kind}${domain}${end} due`
	switch (subject.place) {
		case 'heading':
			return `${words}\n===`
		case 'cell':
			return `| h |\n| - |\n| ${words} |`
		case 'item':
			return `- ${words.replaceAll('\n', '\n  ')}`
		case 'loose':
			return `[ ${words} ]`
		case 'link':
			return `[${words}](/x)`
		case 'image':
			return `![${words}](/x)`
		case 'code':
			return `\`${words}\``
		case 'tag':
			return `A <i title='${words}'>`
		default:
			return words
	}
}

/** Observes bare addresses over the product of {@link ADDRESS_AXES}, less a line ending in a cell. */
export function collectAddressCases(): readonly MatrixCase[] {
	return buildMatrixSubjects(ADDRESS_AXES)
		.filter((subject) => subject.place !== 'cell' || subject.before !== 'line')
		.map((subject) => {
			const source = buildAddressSource(subject)
			const document = parseMarkdown(source)
			const link = Array.from(walkMarkdownNodes(document))
				.filter(isLinkNode)
				.find((node) => node.href !== '/x')
			const text = link === undefined ? '' : flattenText(link)
			const words = flattenText(document)
			const [after = ''] = words.slice(words.indexOf(text) + text.length).split(' due')
			const added = link === undefined ? '' : link.href.slice(0, link.href.length - text.length)
			const domain = ADDRESS_PARTS.domain?.[String(subject.domain)] ?? ''
			return {
				label: `${Object.values(subject).join('/')} ${JSON.stringify(source)}`,
				subject,
				observed: {
					href:
						link === undefined ? 'absent' : added === '' ? 'verbatim' : added.replace(/:.*$/, ''),
					text: link === undefined ? 'absent' : text.endsWith(domain) ? 'domain' : 'path',
					after:
						link === undefined
							? 'absent'
							: after === ''
								? 'nothing'
								: after.replace('"', 'quotation'),
					equal: matchesRoundTrip(document) ? 'yes' : 'no',
				},
			}
		})
}

/** Lists the values of every condition axis of the first table of `tests/fixtures/matrices/task.md`. */
export const TASK_AXES: Readonly<Record<string, readonly string[]>> = Object.freeze({
	door: Object.freeze(['markdown', 'html']),
	marker: Object.freeze(['open', 'checked', 'upper', 'empty', 'glued', 'escaped']),
	list: Object.freeze(['bulleted', 'ordered']),
	first: Object.freeze(['paragraph', 'heading', 'fence', 'list']),
	shape: Object.freeze(['tight', 'loose', 'nested']),
})

/** Lists the values of every condition axis of the raw HTML table of `tests/fixtures/matrices/task.md`. */
export const TASK_RAW_AXES: Readonly<Record<string, readonly string[]>> = Object.freeze({
	door: Object.freeze(['raw']),
	raw: Object.freeze(['checkbox', 'text', 'form']),
	stand: Object.freeze(['line', 'paragraph', 'item', 'task']),
})

/** Pairs the first words of an item with each `marker` value, for Markdown and for HTML. */
export const TASK_WORDS: Readonly<Record<string, Readonly<Record<string, string>>>> = Object.freeze(
	{
		markdown: Object.freeze({
			open: '[ ] Weigh',
			checked: '[x] Weigh',
			upper: '[X] Weigh',
			empty: '[x]',
			glued: '[x]Weigh',
			escaped: '\\[x\\] Weigh',
		}),
		html: Object.freeze({
			open: '<input type="checkbox" disabled> Weigh',
			checked: '<input type="checkbox" checked disabled> Weigh',
			upper: '<INPUT class="box" CHECKED TYPE="CheckBox"> Weigh',
			empty: '<input type="checkbox" checked>',
			glued: '<input type="checkbox" checked>Weigh',
			escaped: '[x] Weigh',
		}),
	},
)

/** Lists the raw HTML that each `raw` value of `tests/fixtures/matrices/task.md` writes. */
export const TASK_RAW_PARTS: Readonly<Record<string, string>> = Object.freeze({
	checkbox: '<input type=checkbox>',
	text: '<input type=text autofocus>',
	form: '<form action="/x"><input type="checkbox" checked>',
})

/** Builds the source text of one subject of `tests/fixtures/matrices/task.md`. */
export function buildTaskSource(subject: MatrixSubject): string {
	if (subject.door === 'raw') {
		const raw = TASK_RAW_PARTS[String(subject.raw)] ?? ''
		if (subject.stand === 'line') return raw
		if (subject.stand === 'paragraph') return `Weigh ${raw} Load`
		return subject.stand === 'item' ? `- ${raw} Load` : `- [x] ${raw} Load`
	}
	const words = TASK_WORDS[String(subject.door)]?.[String(subject.marker)] ?? ''
	const { first, shape } = subject
	if (subject.door === 'html') {
		const block =
			first === 'heading'
				? `<h1>${words}</h1>`
				: first === 'fence'
					? `<pre>${words}</pre>`
					: first === 'list'
						? `<ul><li>${words}</li></ul>`
						: shape === 'loose'
							? `<p>${words}</p>`
							: words
		const after =
			shape === 'loose' ? '<p>Due</p>' : shape === 'nested' ? '<ol><li>Load</li></ol>' : ''
		const name = subject.list === 'ordered' ? 'ol' : 'ul'
		return `<${name}><li>${block}${after}</li></${name}>`
	}
	const block =
		first === 'heading'
			? `# ${words}`
			: first === 'fence'
				? `\`\`\`\n${words}\n\`\`\``
				: first === 'list'
					? `- ${words}`
					: words
	const after = shape === 'loose' ? '\n\nDue' : shape === 'nested' ? '\n\n1. Load' : ''
	const marker = subject.list === 'ordered' ? '1. ' : '- '
	return `${marker}${`${block}${after}`.replace(/\n(?!\n)/g, `\n${' '.repeat(marker.length)}`)}`
}

/** Observes task items over {@link TASK_AXES} and raw HTML over {@link TASK_RAW_AXES}. */
export function collectTaskCases(): readonly MatrixCase[] {
	return [...buildMatrixSubjects(TASK_AXES), ...buildMatrixSubjects(TASK_RAW_AXES)].map(
		(subject) => {
			const source = buildTaskSource(subject)
			const document =
				subject.door === 'html' ? htmlToMarkdown(parseHTML(source)) : parseMarkdown(source)
			const page = renderMarkdownHTML(document)
			const written = renderMarkdown(document)
			const states = Array.from(walkMarkdownNodes(document))
				.map((node): unknown => Reflect.get(node, 'checked'))
				.filter((checked) => checked !== undefined)
			const boxes = page.match(/<input[^>]*>/g) ?? []
			const [box = 'absent'] = boxes
			const observed = {
				checked:
					states.length > 1
						? 'several'
						: states[0] === undefined
							? 'absent'
							: states[0] === true
								? 'yes'
								: 'no',
				html:
					boxes.length > 1
						? 'several'
						: box === '<input type="checkbox" disabled>'
							? 'open'
							: box === '<input type="checkbox" checked disabled>'
								? 'marked'
								: box,
				equal: matchesRoundTrip(document) ? 'yes' : 'no',
			}
			return {
				label: `${Object.values(subject).join('/')} ${JSON.stringify(source)}`,
				subject,
				observed:
					subject.door === 'raw'
						? { ...observed, escaped: page.includes('&lt;input type=') ? 'yes' : 'no' }
						: {
								...observed,
								inside: /<(li|p)><input[^>]*> (?=Weigh)/.exec(page)?.[1] ?? 'absent',
								written: /(?:[-*]|\d\.) \[ \] Weigh/.test(written)
									? 'open'
									: /(?:[-*]|\d\.) \[x\] Weigh/.test(written)
										? 'marked'
										: 'absent',
							},
			}
		},
	)
}

/** Lists the values of every condition axis of `tests/fixtures/matrices/parity.md`. */
export const PARITY_AXES: Readonly<Record<string, readonly string[]>> = Object.freeze({
	door: Object.freeze(['markdown', 'html']),
	construct: Object.freeze([
		'emphasis',
		'strong',
		'strike',
		'code',
		'link',
		'image',
		'sized',
		'soft',
		'break',
		'breaks',
		'nbsp',
		'kbd',
		'abbr',
		'sup',
		'ruby',
		'box',
		'heading',
		'setext',
		'quote',
		'rule',
		'fence',
		'meta',
		'bullet',
		'ordinal',
		'loose',
		'blocks',
		'task',
		'lettered',
		'reversed',
		'valued',
		'signed',
		'details',
		'definitions',
		'figure',
		'table',
		'aligned',
		'headless',
		'reference',
		'division',
		'section',
		'span',
		'comment',
		'doctype',
		'script',
		'handler',
		'address',
		'style',
		'frame',
		'vector',
		'control',
		'form',
		'unclosed',
		'split',
		'item-end',
		'quote-end',
		'details-end',
		'leading',
		'closing',
		'terms',
		'nested',
		'hollow',
		'beside',
		'nameless',
		'linked',
		'titles',
		'worded',
		'annotated',
		'refused',
		'quoted',
	]),
	form: Object.freeze(['native', 'canonical', 'variant', 'unsafe']),
	stand: Object.freeze(['block', 'item', 'quote', 'cell', 'heading']),
})

/**
 * Lists the constructs of `tests/fixtures/matrices/parity.md` that stand in a line of text; every
 * other one is a block.
 */
export const PARITY_INLINE: readonly string[] = Object.freeze([
	'emphasis',
	'strong',
	'strike',
	'code',
	'link',
	'image',
	'sized',
	'soft',
	'break',
	'breaks',
	'nbsp',
	'kbd',
	'abbr',
	'sup',
	'ruby',
	'box',
	'span',
	'comment',
	'handler',
	'address',
	'style',
	'unclosed',
	'split',
	'leading',
	'closing',
	'hollow',
	'linked',
])

/**
 * Pairs each `door`, `construct`, and `form` of `tests/fixtures/matrices/parity.md` with its
 * source, then with the markup that a page holds when the state of the construct is there.
 */
export const PARITY_PARTS: Readonly<
	Record<string, Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>>
> = Object.freeze({
	markdown: Object.freeze({
		emphasis: { native: ['*Weigh*', '<em>Weigh</em>'] },
		strong: { native: ['**Weigh**', '<strong>Weigh</strong>'] },
		strike: { native: ['~~Weigh~~', '<del>Weigh</del>'] },
		code: { native: ['`Weigh`', '<code>Weigh</code>'] },
		link: { native: ['[Weigh](/x "t")', '<a href="/x" title="t">Weigh</a>'] },
		image: { native: ['![Weigh](/x.png "t")', '<img src="/x.png" alt="Weigh" title="t">'] },
		sized: {
			canonical: [
				'<img src="/x.png" alt="Weigh" width="10" height="20">',
				'<img src="/x.png" alt="Weigh" width="10" height="20">',
			],
			variant: [
				'<IMG width=10 src="/x.png" alt=Weigh />',
				'<img width="10" src="/x.png" alt="Weigh">',
			],
		},
		soft: { native: ['Weigh\nLoad', 'Weigh\nLoad'] },
		break: {
			native: ['Weigh  \nLoad', 'Weigh<br>Load'],
			variant: ['Weigh<br>Load', 'Weigh<br>Load'],
		},
		breaks: { canonical: ['Weigh  \n<br>Load', 'Weigh<br><br>Load'] },
		nbsp: { native: ['Weigh\u00a0\u00a0Load', 'Weigh\u00a0\u00a0Load'] },
		kbd: {
			canonical: ['Press <kbd>Weigh</kbd> once', '<kbd>Weigh</kbd>'],
			variant: ['Press <KBD >Weigh</KBD > once', '<kbd>Weigh</kbd>'],
		},
		abbr: {
			canonical: ['<abbr title="t">Weigh</abbr> it', '<abbr title="t">Weigh</abbr>'],
			variant: ["<abbr title='t'>Weigh</abbr> it", '<abbr title="t">Weigh</abbr>'],
		},
		sup: { canonical: ['Weigh<sup>2</sup>', 'Weigh<sup>2</sup>'] },
		ruby: {
			canonical: [
				'<ruby>Weigh<rp>(</rp><rt>t</rt><rp>)</rp></ruby> it',
				'<ruby>Weigh<rp>(</rp><rt>t</rt><rp>)</rp></ruby>',
			],
		},
		box: {
			canonical: [
				'Weigh <input type="checkbox" checked disabled>',
				'<input type="checkbox" checked disabled>',
			],
			variant: ['Weigh <input checked type=checkbox>', '<input type="checkbox" checked disabled>'],
		},
		heading: { native: ['## Weigh', '<h2>Weigh</h2>'] },
		setext: { native: ['Weigh\nLoad\n===', '<h1>Weigh\nLoad</h1>'] },
		quote: { native: ['> Weigh', '<blockquote><p>Weigh</p></blockquote>'] },
		rule: { native: ['---', '<hr>'] },
		fence: {
			native: ['```ts\nWeigh\n```', '<pre><code class="language-ts">Weigh</code></pre>'],
			variant: ['~~~ts\nWeigh\n~~~', '<pre><code class="language-ts">Weigh</code></pre>'],
		},
		meta: {
			native: ['```ts title="a.ts"\nWeigh\n```', 'data-meta="title=&quot;a.ts&quot;"'],
		},
		bullet: { native: ['- Weigh\n- Load', '<ul><li>Weigh</li><li>Load</li></ul>'] },
		ordinal: { native: ['3. Weigh\n4. Load', '<ol start="3"><li>Weigh</li><li>Load</li></ol>'] },
		loose: {
			native: ['- Weigh\n\n- Load', '<ul><li><p>Weigh</p></li><li><p>Load</p></li></ul>'],
			variant: ['- Weigh\n\n- Load\n- Due', '<li><p>Due</p></li>'],
		},
		blocks: {
			native: [
				'- Weigh\n  - Load\n  > Due\n- # Pay',
				'<ul><li>Weigh<ul><li>Load</li></ul><blockquote><p>Due</p></blockquote></li><li><h1>Pay</h1></li></ul>',
			],
			variant: ['- Weigh\n\n  Load', '<ul><li><p>Weigh</p><p>Load</p></li></ul>'],
		},
		task: {
			native: [
				'- [x] Weigh\n- [ ] Load',
				'<li><input type="checkbox" checked disabled> Weigh</li>',
			],
			variant: [
				'- [x] Weigh\n\n  Load',
				'<li><p><input type="checkbox" checked disabled> Weigh</p><p>Load</p></li>',
			],
		},
		lettered: {
			canonical: [
				'<ol type="a">\n\n<li>Weigh</li>\n\n<li>Load</li>\n\n</ol>',
				'<ol type="a"><li>Weigh</li><li>Load</li></ol>',
			],
			variant: [
				'<ol type=a><li>Weigh<li>Load</ol>',
				'<ol type="a"><li>Weigh</li><li>Load</li></ol>',
			],
		},
		reversed: {
			canonical: [
				'<ol reversed>\n\n<li>Weigh</li>\n\n<li>Load</li>\n\n</ol>',
				'<ol reversed><li>Weigh</li><li>Load</li></ol>',
			],
		},
		valued: {
			canonical: ['<ol>\n\n<li value="7">Weigh</li>\n\n</ol>', '<ol><li value="7">Weigh</li></ol>'],
		},
		signed: {
			canonical: [
				'<ol start="-2">\n\n<li>Weigh</li>\n\n</ol>',
				'<ol start="-2"><li>Weigh</li></ol>',
			],
		},
		details: {
			canonical: [
				'<details open>\n\n<summary>Weigh</summary>\n\n- [x] Load\n\n</details>',
				'<details open><summary>Weigh</summary><ul><li><input type="checkbox" checked disabled> Load</li></ul></details>',
			],
			variant: [
				'<details open><summary>Weigh</summary>Load</details>',
				'<details open><summary>Weigh</summary>',
			],
		},
		definitions: {
			canonical: [
				'<dl>\n\n<dt>Weigh</dt>\n\n<dd>Load</dd>\n\n</dl>',
				'<dl><dt>Weigh</dt><dd>Load</dd></dl>',
			],
			variant: ['<dl><dt>Weigh<dd>Load</dl>', '<dl><dt>Weigh</dt><dd>Load</dd></dl>'],
		},
		figure: {
			canonical: [
				'<figure>\n\n![Load](/x.png)\n\n<figcaption>Weigh</figcaption>\n\n</figure>',
				'<figure><p><img src="/x.png" alt="Load"></p><figcaption>Weigh</figcaption></figure>',
			],
		},
		table: {
			native: [
				'| Weigh |\n| --- |\n| Load |',
				'<th>Weigh</th></tr></thead><tbody><tr><td>Load</td>',
			],
			variant: ['<table><tr><td>Weigh</table>', '<th>Weigh</th>'],
		},
		aligned: { native: ['| Weigh |\n| :-: |\n| 1 |', '<td align="center">1</td>'] },
		headless: {
			native: ['|  |\n| --- |\n| Weigh |', '<th></th></tr></thead><tbody><tr><td>Weigh</td>'],
		},
		reference: { native: ['[a]: /x "t"\n\n[Weigh][a]', '<a href="/x" title="t">Weigh</a>'] },
		division: { variant: ['<div class="t">Weigh</div>', '<div'] },
		section: { variant: ['<section>\n\nWeigh\n\n</section>', '<section>'] },
		span: { variant: ['<span class="t">Weigh</span> it', '<span'] },
		comment: { variant: ['Weigh <!-- Load --> it', 'Load'] },
		doctype: { variant: ['<!DOCTYPE html>', 'DOCTYPE'] },
		script: { unsafe: ['<script>Weigh()</script>', '<script'] },
		handler: { unsafe: ['<b onclick="x()">Weigh</b> it', 'onclick'] },
		address: { unsafe: ['<a href="javascript:x()">Weigh</a> it', 'javascript:'] },
		style: { unsafe: ['<b style="color:red">Weigh</b> it', 'style='] },
		frame: { unsafe: ['<iframe src="/x">Weigh</iframe>', '<iframe'] },
		vector: { unsafe: ['<svg><text>Weigh</text></svg>', '<svg'] },
		control: { unsafe: ['<input type="text" value="Weigh">', '<input'] },
		form: { unsafe: ['<form action="/x">Weigh</form>', '<form'] },
		unclosed: { unsafe: ['<b>Weigh it', '<b>'] },
		split: { unsafe: ['<b>*Weigh</b> it*', '<b>'] },
		'item-end': { unsafe: ['</li>\n\nWeigh', '</li>\n'] },
		'quote-end': { unsafe: ['</blockquote>\n\nWeigh', '</blockquote>\n'] },
		'details-end': { unsafe: ['</details>\n\nWeigh', '</details>'] },
		leading: { canonical: ['<kbd>&#10;Weigh</kbd>', '<kbd>\nWeigh</kbd>'] },
		closing: {
			canonical: ['<abbr title="</abbr>">Weigh</abbr>', '<abbr title="</abbr>">Weigh</abbr>'],
		},
		terms: {
			canonical: [
				'- Due\n- <dl><dt>Weigh</dt><dd>Load</dd></dl>',
				'<ul><li>Due</li><li><dl><dt>Weigh</dt><dd>Load</dd></dl></li></ul>',
			],
		},
		nameless: {
			canonical: [
				'<pre><code data-meta="t">Weigh</code></pre>',
				'<pre><code data-meta="t">Weigh</code></pre>',
			],
		},
		linked: { unsafe: ['<a href="/x"><i><a href="/y">Weigh</a></i></a> it', '<a href="/x"><i>'] },
		titles: { unsafe: ['<h1><h2>Weigh</h2></h1>', '<h1>'] },
		worded: { unsafe: ['<table>Weigh</table>', '<table>'] },
		annotated: { unsafe: ['<ruby>\n\n<rt>Weigh</rt>\n\n</ruby>', '<ruby>'] },
		refused: { unsafe: ['<table>\n\n<div title="Weigh\n\n</table>', '<table>'] },
		quoted: {
			unsafe: ['<div title="Weigh>\n\n<div title=" ><img src=/x>"></div>\n\n</div>', '<img'],
		},
	}),
	html: Object.freeze({
		emphasis: {
			canonical: ['<em>Weigh</em>', '<em>Weigh</em>'],
			variant: ['a<i> Weigh </i>b', 'a <em>Weigh</em> b'],
		},
		strong: {
			canonical: ['<strong>Weigh</strong>', '<strong>Weigh</strong>'],
			variant: ['<b>Weigh</b>', '<strong>Weigh</strong>'],
		},
		strike: {
			canonical: ['<del>Weigh</del>', '<del>Weigh</del>'],
			variant: ['<s>Weigh</s>', '<del>Weigh</del>'],
		},
		code: { canonical: ['<code>Weigh  it</code>', '<code>Weigh  it</code>'] },
		link: {
			canonical: ['<a href="/x" title="t">Weigh</a>', '<a href="/x" title="t">Weigh</a>'],
			variant: [
				'<a href="/x" title="t" target="_blank">Weigh</a>',
				'<a href="/x" title="t">Weigh</a>',
			],
		},
		image: {
			canonical: [
				'<img src="/x.png" alt="Weigh" title="t">',
				'<img src="/x.png" alt="Weigh" title="t">',
			],
		},
		sized: {
			canonical: [
				'<img src="/x.png" alt="Weigh" width="10" height="20">',
				'<img src="/x.png" alt="Weigh" width="10" height="20">',
			],
		},
		soft: {
			canonical: ['Weigh\nLoad', 'Weigh\nLoad'],
			variant: ['Weigh \n\t Load', 'Weigh\nLoad'],
		},
		break: { canonical: ['Weigh<br>Load', 'Weigh<br>Load'] },
		breaks: { canonical: ['Weigh<br><br>Load', 'Weigh<br><br>Load'] },
		nbsp: {
			canonical: ['Weigh\u00a0\u00a0Load', 'Weigh\u00a0\u00a0Load'],
			variant: ['Weigh&nbsp;&nbsp;Load', 'Weigh\u00a0\u00a0Load'],
		},
		kbd: { canonical: ['Press <kbd>Weigh</kbd> once', '<kbd>Weigh</kbd>'] },
		abbr: {
			canonical: ['<abbr title="t">Weigh</abbr> it', '<abbr title="t">Weigh</abbr>'],
			variant: ['<abbr title="t" id="a">Weigh</abbr> it', '<abbr title="t">Weigh</abbr>'],
		},
		sup: { canonical: ['Weigh<sup>2</sup>', 'Weigh<sup>2</sup>'] },
		ruby: {
			canonical: [
				'<ruby>Weigh<rp>(</rp><rt>t</rt><rp>)</rp></ruby> it',
				'<ruby>Weigh<rp>(</rp><rt>t</rt><rp>)</rp></ruby>',
			],
		},
		box: {
			canonical: [
				'Weigh <input type="checkbox" checked disabled>',
				'<input type="checkbox" checked disabled>',
			],
			variant: [
				'Weigh <input checked type="checkbox">',
				'<input type="checkbox" checked disabled>',
			],
		},
		heading: {
			canonical: ['<h2>Weigh</h2>', '<h2>Weigh</h2>'],
			variant: ['<h2 id="a">Weigh</h2>', '<h2>Weigh</h2>'],
		},
		setext: { canonical: ['<h1>Weigh\nLoad</h1>', '<h1>Weigh\nLoad</h1>'] },
		quote: {
			canonical: ['<blockquote><p>Weigh</p></blockquote>', '<blockquote><p>Weigh</p></blockquote>'],
			variant: [
				'<blockquote cite="/x">Weigh</blockquote>',
				'<blockquote><p>Weigh</p></blockquote>',
			],
		},
		rule: { canonical: ['<hr>', '<hr>'] },
		fence: {
			canonical: [
				'<pre><code class="language-ts">Weigh</code></pre>',
				'<pre><code class="language-ts">Weigh</code></pre>',
			],
			variant: ['<pre>Weigh</pre>', '<pre><code>Weigh</code></pre>'],
		},
		meta: {
			canonical: [
				'<pre><code class="language-ts" data-meta="t">Weigh</code></pre>',
				'<pre><code class="language-ts" data-meta="t">Weigh</code></pre>',
			],
		},
		bullet: {
			canonical: ['<ul><li>Weigh</li><li>Load</li></ul>', '<ul><li>Weigh</li><li>Load</li></ul>'],
			variant: ['<ul> <li>Weigh <li>Load</ul>', '<ul><li>Weigh</li><li>Load</li></ul>'],
		},
		ordinal: {
			canonical: ['<ol start="3"><li>Weigh</li></ol>', '<ol start="3"><li>Weigh</li></ol>'],
			variant: ['<ol start="1" type="1"><li>Weigh</li></ol>', '<ol><li>Weigh</li></ol>'],
		},
		loose: {
			canonical: [
				'<ul><li><p>Weigh</p></li><li><p>Load</p></li></ul>',
				'<ul><li><p>Weigh</p></li><li><p>Load</p></li></ul>',
			],
			variant: [
				'<ul><li><p>Weigh</p></li><li>Load</li></ul>',
				'<ul><li><p>Weigh</p></li><li><p>Load</p></li></ul>',
			],
		},
		blocks: {
			canonical: [
				'<ul><li>Weigh<ul><li>Load</li></ul></li></ul>',
				'<ul><li>Weigh<ul><li>Load</li></ul></li></ul>',
			],
			variant: ['<ul><li>Weigh<p>Load</p></li></ul>', '<ul><li><p>Weigh</p><p>Load</p></li></ul>'],
		},
		task: {
			canonical: [
				'<ul><li><input type="checkbox" checked disabled> Weigh</li></ul>',
				'<ul><li><input type="checkbox" checked disabled> Weigh</li></ul>',
			],
			variant: [
				'<ul><li><label><input type="checkbox" checked>Weigh</label></li></ul>',
				'<ul><li><input type="checkbox" checked disabled> Weigh</li></ul>',
			],
		},
		lettered: {
			canonical: [
				'<ol type="a"><li>Weigh</li><li>Load</li></ol>',
				'<ol type="a"><li>Weigh</li><li>Load</li></ol>',
			],
		},
		reversed: {
			canonical: [
				'<ol reversed><li>Weigh</li><li><p>Load</p></li></ol>',
				'<ol reversed><li>Weigh</li><li><p>Load</p></li></ol>',
			],
		},
		valued: {
			canonical: [
				'<ol><li>Weigh</li><li value="7">Load</li></ol>',
				'<ol><li>Weigh</li><li value="7">Load</li></ol>',
			],
		},
		signed: {
			canonical: ['<ol start="-2"><li>Weigh</li></ol>', '<ol start="-2"><li>Weigh</li></ol>'],
		},
		details: {
			canonical: [
				'<details open><summary>Weigh</summary><p>Load</p></details>',
				'<details open><summary>Weigh</summary><p>Load</p></details>',
			],
			variant: [
				'<details open><summary>Weigh</summary>Load</details>',
				'<details open><summary>Weigh</summary><p>Load</p></details>',
			],
		},
		definitions: {
			canonical: ['<dl><dt>Weigh</dt><dd>Load</dd></dl>', '<dl><dt>Weigh</dt><dd>Load</dd></dl>'],
		},
		figure: {
			canonical: [
				'<figure><p><img src="/x.png" alt="Load"></p><figcaption>Weigh</figcaption></figure>',
				'<figure><p><img src="/x.png" alt="Load"></p><figcaption>Weigh</figcaption></figure>',
			],
			variant: [
				'<figure><img src="/x.png" alt="Load"><figcaption>Weigh</figcaption></figure>',
				'<figure><p><img src="/x.png" alt="Load"></p><figcaption>Weigh</figcaption></figure>',
			],
		},
		table: {
			canonical: [
				'<table><thead><tr><th>Weigh</th></tr></thead><tbody><tr><td>Load</td></tr></tbody></table>',
				'<table><thead><tr><th>Weigh</th></tr></thead><tbody><tr><td>Load</td></tr></tbody></table>',
			],
			variant: [
				'<table><tr><td>Weigh</td></tr><tr><td>Load</td></tr></table>',
				'<table><thead><tr><th>Weigh</th></tr></thead><tbody><tr><td>Load</td></tr></tbody></table>',
			],
		},
		aligned: {
			canonical: [
				'<table><thead><tr><th align="center">Weigh</th></tr></thead></table>',
				'<th align="center">Weigh</th>',
			],
			variant: [
				'<table><thead><tr><th style="text-align: center">Weigh</th></tr></thead></table>',
				'<th align="center">Weigh</th>',
			],
		},
		headless: {
			canonical: [
				'<table><thead><tr><th></th></tr></thead><tbody><tr><td>Weigh</td></tr></tbody></table>',
				'<table><thead><tr><th></th></tr></thead><tbody><tr><td>Weigh</td></tr></tbody></table>',
			],
		},
		division: { variant: ['<div class="t">Weigh</div>', '<div'] },
		section: { variant: ['<section><p>Weigh</p></section>', '<section>'] },
		span: { variant: ['<span class="t">Weigh</span> it', '<span'] },
		comment: { variant: ['Weigh<!-- Load --> it', 'Load'] },
		doctype: { variant: ['<!DOCTYPE html>Weigh', 'DOCTYPE'] },
		script: { unsafe: ['<script>Weigh()</script>', 'Weigh'] },
		handler: { unsafe: ['<kbd onclick="x()">Weigh</kbd> it', 'onclick'] },
		address: { unsafe: ['<a href="javascript:x()">Weigh</a> it', 'javascript:'] },
		style: { unsafe: ['<kbd style="color:red">Weigh</kbd> it', 'style='] },
		frame: { unsafe: ['<iframe src="/x">Weigh</iframe>', 'Weigh'] },
		vector: { unsafe: ['<svg><text>Weigh</text></svg>', '<svg'] },
		control: { unsafe: ['<input type="text" value="Weigh">', 'Weigh'] },
		form: { unsafe: ['<form action="/x">Weigh</form>', '<form'] },
		leading: { canonical: ['<kbd>\nWeigh</kbd>', '<kbd>\nWeigh</kbd>'] },
		closing: {
			canonical: ['<abbr title="</abbr>">Weigh</abbr>', '<abbr title="</abbr>">Weigh</abbr>'],
		},
		terms: {
			canonical: [
				'<ul><li>Due</li><li><dl><dt>Weigh</dt><dd>Load</dd></dl></li></ul>',
				'<ul><li>Due</li><li><dl><dt>Weigh</dt><dd>Load</dd></dl></li></ul>',
			],
		},
		nested: {
			variant: ['<dl><dt><section><dt>Weigh</dt></section></dt></dl>', '<dl><dt>Weigh</dt></dl>'],
		},
		hollow: { variant: ['Weigh<kbd><tr></tr></kbd> it', '<kbd>'] },
		beside: {
			variant: [
				'<ul><li><input type="checkbox" checked disabled><p>Weigh</p></li></ul>',
				'<li><input type="checkbox" checked disabled> Weigh</li>',
			],
		},
		nameless: {
			canonical: [
				'<pre><code data-meta="t">Weigh</code></pre>',
				'<pre><code data-meta="t">Weigh</code></pre>',
			],
		},
	}),
})

/** Builds the source text of one subject of `tests/fixtures/matrices/parity.md`. */
export function buildParitySource(subject: MatrixSubject): string | undefined {
	const { stand } = subject
	const construct = String(subject.construct)
	const source = PARITY_PARTS[String(subject.door)]?.[construct]?.[String(subject.form)]?.[0]
	const inline = PARITY_INLINE.includes(construct)
	if (source === undefined) return undefined
	if (subject.door === 'markdown') {
		// A cell and a heading of level 3 hold one line.
		if (stand === 'cell' || stand === 'heading') {
			if (!inline || source.includes('\n')) return undefined
			return stand === 'cell' ? `| ${source} |\n| --- |` : `### ${source}`
		}
		if (stand === 'item') return `- ${source.replace(/\n(?!\n)/g, '\n  ')}`
		return stand === 'quote' ? source.replace(/^/gm, '> ') : source
	}
	const content = inline ? `<p>${source}</p>` : source
	if (stand === 'item') return `<ul><li>${inline ? source : content}</li></ul>`
	if (stand === 'quote') return `<blockquote>${content}</blockquote>`
	if (stand === 'cell')
		return `<table><thead><tr><th>Due</th></tr></thead><tbody><tr><td>${source}</td></tr></tbody></table>`
	return stand === 'heading' ? `<h3>${source}</h3>` : content
}

/** Observes what each construct of {@link PARITY_PARTS} keeps between Markdown and a page. */
export function collectParityCases(): readonly MatrixCase[] {
	return buildMatrixSubjects(PARITY_AXES).flatMap((subject) => {
		const source = buildParitySource(subject)
		if (source === undefined) return []
		const parts = PARITY_PARTS[String(subject.door)]?.[String(subject.construct)]
		const probe = parts?.[String(subject.form)]?.[1] ?? ''
		const markdown = subject.door === 'markdown'
		const tree = markdown ? parseMarkdown(source) : htmlToMarkdown(parseHTML(source))
		const page = renderMarkdownHTML(tree)
		const back = htmlToMarkdown(parseHTML(page))
		const again = renderMarkdownHTML(back)
		const kept = again.includes(probe)
		const raw = Array.from(walkMarkdownNodes(tree)).some(
			({ element }) => element === 'html' || element === 'tag',
		)
		const shown = /&lt;[!/a-z]/.test(again)
		const worded = again.includes('Weigh') || !source.includes('Weigh')
		return [
			{
				label: `${Object.values(subject).join('/')} ${JSON.stringify(source)}`,
				subject,
				observed: {
					carrier: shown
						? 'text'
						: !kept
							? 'lost'
							: again.includes(' data-meta=')
								? 'attribute'
								: raw
									? 'raw'
									: 'syntax',
					kept: kept ? 'yes' : 'no',
					equal: isDeepStrictEqual(back, tree) ? 'yes' : 'no',
					settles:
						isDeepStrictEqual(htmlToMarkdown(parseHTML(again)), back) && matchesRoundTrip(back)
							? 'yes'
							: 'no',
					written:
						again === (markdown ? page : source)
							? 'same'
							: !worded
								? 'dropped'
								: shown
									? 'text'
									: !kept
										? 'melted'
										: raw
											? 'raw'
											: 'native',
				},
			},
		]
	})
}

/**
 * Lists the matrices that hold over a product of their axes, with the size of that product and one
 * planted control: a row to drop or change, and a value whose absence leaves the listed rows idle.
 */
export const PRODUCT_MATRICES: ReadonlyArray<{
	readonly name: string
	readonly axes: Readonly<Record<string, readonly string[]>>
	readonly collect: () => readonly MatrixCase[]
	readonly size: number
	readonly control: {
		readonly row: string
		readonly outcome: string
		readonly value: string
		readonly column: string
		readonly absent: string
		readonly idle: readonly string[]
	}
}> = [
	{
		name: 'strike',
		axes: STRIKE_AXES,
		collect: collectStrikeCases,
		size: 224,
		control: {
			row: 'strike-5',
			outcome: 'element',
			value: 'text',
			column: 'beside',
			absent: 'crossed',
			idle: ['strike-7', 'strike-10'],
		},
	},
	{
		name: 'address',
		axes: ADDRESS_AXES,
		collect: collectAddressCases,
		size: 10416,
		control: {
			row: 'address-5',
			outcome: 'href',
			value: 'absent',
			column: 'before',
			absent: 'marker',
			idle: ['address-17', 'address-24'],
		},
	},
	{
		name: 'task',
		axes: { ...TASK_AXES, ...TASK_RAW_AXES, door: ['markdown', 'html', 'raw'] },
		collect: collectTaskCases,
		size: 300,
		control: {
			row: 'task-1',
			outcome: 'checked',
			value: 'yes',
			column: 'marker',
			absent: 'open',
			idle: ['task-1', 'task-19'],
		},
	},
	{
		name: 'parity',
		axes: PARITY_AXES,
		collect: collectParityCases,
		size: 678,
		control: {
			row: 'parity-8',
			outcome: 'carrier',
			value: 'lost',
			column: 'construct',
			absent: 'meta',
			idle: ['parity-12', 'parity-24'],
		},
	},
]

/** Builds a fresh {@link MarkdownIteratorContext} seeded for one statechart scenario. */
export function buildMarkdownIteratorContext(
	scenario: StateScenario<MarkdownIteratorState, MarkdownIteratorEvent, MarkdownIteratorContext>,
): MarkdownIteratorContext {
	const items =
		scenario.transition.from === 'exhausted'
			? []
			: scenario.transition.to === 'exhausted'
				? [0]
				: [0, 1]
	return {
		iterator: new MarkdownLineIterator(items.values()),
		peeked: undefined,
		consumed: undefined,
	}
}

function arrangeIterator(context: MarkdownIteratorContext, state: MarkdownIteratorState): void {
	if (state === 'primed' && context.iterator.value === undefined) {
		throw new Error('Expected primed iterator lookahead')
	}
	if (state === 'exhausted' && context.iterator.value !== undefined) {
		throw new Error('Expected exhausted iterator lookahead to be undefined')
	}
}

function actIterator(context: MarkdownIteratorContext, event: MarkdownIteratorEvent): void {
	if (event === 'peek') {
		context.peeked = context.iterator.value
		return
	}
	context.consumed = context.iterator.next()
}

function assertIteratorState(context: MarkdownIteratorContext, state: MarkdownIteratorState): void {
	const actual: MarkdownIteratorState =
		context.iterator.value === undefined ? 'exhausted' : 'primed'
	if (actual !== state) {
		throw new Error(`Expected iterator state ${state}, observed ${actual}`)
	}
}

/** Enumerates the five state-transition scenarios proving {@link MarkdownLineIterator}. */
export const MARKDOWN_ITERATOR_SCENARIOS: ReadonlyArray<
	StateScenario<MarkdownIteratorState, MarkdownIteratorEvent, MarkdownIteratorContext>
> = Object.freeze([
	{
		transition: { name: 'primed-peek', from: 'primed', event: 'peek', to: 'primed' },
		arrange: arrangeIterator,
		act: actIterator,
		assert: assertIteratorState,
	},
	{
		transition: {
			name: 'primed-consume-hasNext-true',
			from: 'primed',
			event: 'consume',
			to: 'primed',
		},
		arrange: arrangeIterator,
		act: actIterator,
		assert: assertIteratorState,
	},
	{
		transition: {
			name: 'primed-consume-hasNext-false',
			from: 'primed',
			event: 'consume',
			to: 'exhausted',
		},
		arrange: arrangeIterator,
		act: actIterator,
		assert: assertIteratorState,
	},
	{
		transition: { name: 'exhausted-peek', from: 'exhausted', event: 'peek', to: 'exhausted' },
		arrange: arrangeIterator,
		act: actIterator,
		assert: assertIteratorState,
	},
	{
		transition: {
			name: 'exhausted-consume',
			from: 'exhausted',
			event: 'consume',
			to: 'exhausted',
		},
		arrange: arrangeIterator,
		act: actIterator,
		assert: assertIteratorState,
	},
])
