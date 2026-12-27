import type { ElementNode, HTMLDocument, HTMLNode } from '@orkestrel/html'
import type {
	BlockNode,
	BlockquoteNode,
	InlineNode,
	MarkdownCell,
	MarkdownDocument,
	MarkdownNode,
	ParagraphNode,
	MarkdownSource,
	MarkdownSpan,
	TableNode,
} from '@src/core'
import {
	buildWideBlocks,
	buildHTMLChain,
	buildWideHTML,
	readCapNode,
	countHandlers,
	createOrderHandlers,
	createTextHandlers,
	rewrite,
	countQuoteDepth,
	assertListNode,
	buildTableChain,
	foldCells,
	measureCost,
	measureCostRatio,
	readListChain,
	BLANK_LOADS,
	COST_RATIO_LIMIT,
	LINK_CASES,
	MARKER_LOADS,
	PLAIN_CASES,
	SPACE_LOADS,
} from '../../setup.js'
import {
	projectMarkdownNode,
	renderMarkdownNode,
	foldMarkdownNode,
	rebuildMarkdownNode,
	rebuildMarkdownCell,
	acceptMarkdownNode,
	walkMarkdownCharacters,
	countMarkdownRun,
	findFollowingNode,
	escapeFenceText,
	escapeMarkdownText,
	collectBacktickRuns,
	collectEmphasisBounds,
	matchesMarkerEdge,
	extractTaskMarker,
	extractCheckbox,
	matchesRemovedTag,
	scanMarkup,
	locateImpliedCloses,
	locateBrowserCloses,
	collectMarkup,
	collectTableSlots,
	projectHTMLElement,
	renderTightHTML,
	tightenItems,
	projectMarkdownChildren,
	collapseSpaceWithinLines,
	joinInlineLines,
	normalizeBlockInlines,
	restoreLeadingBreak,
	mergeCodeAndStrike,
	mergeVoidTagBlocks,
	inlinesToBlock,
	flattenVisibleText,
	renderStartTag,
	projectHTMLBlock,
	matchesPlainTable,
	listElements,
	separateBlocks,
	matchesBlockGap,
	matchesLooseItem,
	matchesLooseList,
	matchesTaskItem,
	matchesAddressStart,
	findAddressEnd,
	findDomainEnd,
	locateAddress,
	locateMailbox,
	collectHeldAddresses,
	collectInlineBounds,
	extractHTMLCondition,
	HTML_BLOCK_NAMES,
	MARKDOWN_MAX_DEPTH,
	HTML_LITERAL_NAMES,
	LINK_LABEL_LIMIT,
	LINK_PARENTHESES_LIMIT,
	locateAutolink,
	locateHTMLTag,
	normalizeLinkLabel,
	scanLinkDestination,
	scanLinkLabel,
	scanLinkResource,
	scanLinkTitle,
	recordMarkdownText,
	scanMarkdownInline,
	walkMarkdownLines,
	EMPTY_PROJECTION,
	LAYOUT_RATIO_PATTERN,
	coalesceText,
	splitTextRuns,
	listChildren,
	trimLeading,
	trimTrailing,
	collectList,
	collectLayoutDefinitions,
	deferInline,
	drainInlines,
	renderLinkResource,
	scanLinkDefinition,
	collectLayoutCard,
	collectLayoutCommaTable,
	collectLayoutOutline,
	collectLayoutPipeTable,
	collectLayoutStacked,
	collectLayoutWhitespaceTable,
	collectTable,
	computeColumnIndent,
	computeTableHeaderIndices,
	createProjection,
	extractFence,
	extractHeading,
	extractLayoutPair,
	extractListDelimiter,
	extractListItem,
	extractOutlineMarker,
	extractSectionHeader,
	extractSetextLevel,
	flattenLayoutText,
	flattenText,
	foldMarkdownTree,
	htmlToMarkdown,
	countIndent,
	isBarePipeTableStart,
	isBlankLine,
	isGridRowBlank,
	isLeadingParentheticalBannerRow,
	isStandaloneSuffixCell,
	stripColumnIndent,
	unwrapLayoutSources,
	walkLayoutNodes,
	isEscapable,
	isFenceClose,
	isFenceWhitespace,
	isFlankingWhitespace,
	isLayoutLabel,
	isQuote,
	isTableStart,
	isThematicBreak,
	markdownToHTML,
	joinSources,
	locateEmphasis,
	locateLink,
	matchesHTMLClose,
	matchesOuterPipeRow,
	mergeProjections,
	normalizeInlines,
	normalizeParagraphLine,
	parseLayoutBlocks,
	parseMarkdown,
	projectHTMLLeaf,
	projectHTMLNode,
	projectMarkdownSpan,
	projectionToBlocks,
	projectionToInlines,
	extractGridCellText,
	renderMarkdownHTML,
	renderMarkdown,
	rewriteMarkdownDocument,
	scanCode,
	scanDelimitedRecord,
	scanEmphasis,
	scanInline,
	scanInlineSource,
	scanLink,
	sliceSource,
	splitBarePipeSources,
	splitLines,
	splitTableRow,
	splitTableSources,
	startsBlock,
	stripQuote,
	delimiterToAlignments,
	trimInlines,
	trimSource,
	unescapeText,
	walkMarkdownNodes,
} from '@src/core'
import { MAX_DEPTH, parseDocument as parseHTMLDocument, renderHTML } from '@orkestrel/html'
import {
	MARKDOWN_FIXPOINT_CORPUS,
	PROJECTION_CORPUS,
	assertEmphasisNode,
	assertTableNode,
	buildCyclicQuote,
	buildDeepEmphasisInput,
	buildDeepListInput,
	buildListChain,
	buildParagraph,
	buildProjection,
	buildQuoteChain,
	buildText,
	cellHandlers,
	firstBlock,
	inlineText,
	projectHTML,
} from '../../setup'
import { describe, expect, it } from 'vitest'

// The markdown parser's pure helper surface (line and character predicates, block
// extractors, inline scanners, construct scanners, escaping / sanitization primitives)
// plus the AST-level surface (markdownToHTML, renderMarkdown, walkMarkdownNodes, foldMarkdownTree,
// rewriteMarkdownDocument, flattenText, createProjection). Each is pure and total; malformed
// input degrades instead of throwing. parsers.test.ts covers the composed
// parse-behavior corpus, and compilers.test.ts covers the class-driving renderMarkdownHTML
// pipeline. This suite mirrors every exported helpers.ts symbol.

describe('splitLines', () => {
	it('splits on \\n', () => {
		expect(splitLines('a\nb\nc').map((line) => line.text)).toEqual(['a', 'b', 'c'])
	})

	it('normalizes CRLF and bare CR to \\n', () => {
		expect(splitLines('a\r\nb\rc').map((line) => line.text)).toEqual(['a', 'b', 'c'])
	})

	it('normalizes mixed line endings in one document', () => {
		expect(splitLines('a\r\nb\nc\rd').map((line) => line.text)).toEqual(['a', 'b', 'c', 'd'])
	})

	it('drops a single trailing-newline empty line but keeps interior blanks', () => {
		expect(splitLines('a\n\nb\n').map((line) => line.text)).toEqual(['a', '', 'b'])
	})

	it('drops one trailing LF, CR, or CRLF terminator', () => {
		expect(splitLines('a\n').map((line) => line.text)).toEqual(['a'])
		expect(splitLines('a\r').map((line) => line.text)).toEqual(['a'])
		expect(splitLines('a\r\n').map((line) => line.text)).toEqual(['a'])
	})

	it('keeps multiple trailing blank lines except the very last', () => {
		expect(splitLines('a\n\n\n').map((line) => line.text)).toEqual(['a', '', ''])
	})

	it('returns a single empty line for an empty string', () => {
		expect(splitLines('').map((line) => line.text)).toEqual([''])
	})

	it('maps normalized lines to their original UTF-16 offsets', () => {
		const markdown = 'alpha\r\nbeta\rgamma\0🙂\nomega\n'
		const lines = splitLines(markdown)
		expect(lines).toEqual([
			{ text: 'alpha', segments: [{ offset: 0, start: 0, end: 5 }] },
			{ text: 'beta', segments: [{ offset: 0, start: 7, end: 11 }] },
			{ text: 'gamma\0🙂', segments: [{ offset: 0, start: 12, end: 20 }] },
			{ text: 'omega', segments: [{ offset: 0, start: 21, end: 26 }] },
		])
		for (const line of lines.filter((item) => item.segments[0] !== undefined)) {
			const segment = line.segments[0]
			if (segment === undefined) throw new Error('expected segment')
			expect(markdown.slice(segment.start, segment.end)).toBe(line.text)
		}
	})
})

describe('sliceSource', () => {
	it('narrows a mapped run to the requested text range', () => {
		const source: MarkdownSource = {
			text: 'alpha',
			segments: [{ offset: 0, start: 10, end: 15 }],
		}
		expect(sliceSource(source, 1, 4)).toEqual({
			text: 'lph',
			segments: [{ offset: 0, start: 11, end: 14 }],
		})
	})

	it('returns no segment for a range that misses every mapped run', () => {
		const source: MarkdownSource = {
			text: 'a_b',
			segments: [
				{ offset: 0, start: 0, end: 1 },
				{ offset: 2, start: 2, end: 3 },
			],
		}
		expect(sliceSource(source, 1, 2)).toEqual({ text: '_', segments: [] })
	})

	it('preserves the whole source at its boundaries', () => {
		const source: MarkdownSource = {
			text: 'edge',
			segments: [{ offset: 0, start: 4, end: 8 }],
		}
		expect(sliceSource(source, 0, 4)).toEqual(source)
	})

	it('maps an empty range to its one original position', () => {
		const source: MarkdownSource = {
			text: 'a_b',
			segments: [
				{ offset: 0, start: 4, end: 5 },
				{ offset: 2, start: 8, end: 9 },
			],
		}
		expect(sliceSource(source, 0, 0).segments).toEqual([{ offset: 0, start: 4, end: 4 }])
		expect(sliceSource(source, 2, 2).segments).toEqual([{ offset: 0, start: 8, end: 8 }])
		expect(sliceSource(source, 3, 3).segments).toEqual([{ offset: 0, start: 9, end: 9 }])
	})

	it('keeps a fabricated blank source without inventing a segment', () => {
		expect(sliceSource({ text: '', segments: [] }, 0, 0)).toEqual({ text: '', segments: [] })
	})

	it('collapses a segment at the text length over the full range', () => {
		const source: MarkdownSource = {
			text: 'ab',
			segments: [
				{ offset: 0, start: 0, end: 2 },
				{ offset: 2, start: 2, end: 4 },
			],
		}
		expect(sliceSource(source, 0, 2)).toEqual({
			text: 'ab',
			segments: [
				{ offset: 0, start: 0, end: 2 },
				{ offset: 2, start: 4, end: 4 },
			],
		})
	})

	it('drops a segment past the text length over the full range', () => {
		const source: MarkdownSource = {
			text: 'a',
			segments: [
				{ offset: 0, start: 0, end: 1 },
				{ offset: 5, start: 5, end: 6 },
			],
		}
		expect(sliceSource(source, 0, 1)).toEqual({
			text: 'a',
			segments: [{ offset: 0, start: 0, end: 1 }],
		})
	})

	it('narrows every hand-built source the same way over the full range', () => {
		const cases: ReadonlyArray<readonly [MarkdownSource, MarkdownSource['segments']]> = [
			[{ text: 'ab', segments: [] }, []],
			[
				{ text: 'ab', segments: [{ offset: 0, start: 4, end: 6 }] },
				[{ offset: 0, start: 4, end: 6 }],
			],
			[
				{ text: 'ab', segments: [{ offset: 2, start: 7, end: 7 }] },
				[{ offset: 2, start: 7, end: 7 }],
			],
			[
				{ text: 'ab', segments: [{ offset: 2, start: 2, end: 4 }] },
				[{ offset: 2, start: 4, end: 4 }],
			],
			[{ text: 'ab', segments: [{ offset: 5, start: 5, end: 5 }] }, []],
			[
				{
					text: 'abcd',
					segments: [
						{ offset: 0, start: 0, end: 2 },
						{ offset: 2, start: 3, end: 5 },
					],
				},
				[
					{ offset: 0, start: 0, end: 2 },
					{ offset: 2, start: 3, end: 5 },
				],
			],
			[
				{
					text: 'ab',
					segments: [
						{ offset: 0, start: 0, end: 9 },
						{ offset: 4, start: 4, end: 5 },
					],
				},
				[{ offset: 0, start: 0, end: 2 }],
			],
		]
		for (const [source, segments] of cases) {
			expect(sliceSource(source, 0, source.text.length)).toEqual({ text: source.text, segments })
		}
	})

	it('drops a zero-width segment that lies past the requested range', () => {
		const single: MarkdownSource = { text: 'ab', segments: [{ offset: 2, start: 7, end: 7 }] }
		const joined = joinSources(splitLines('a\n\nb'), '\n')
		for (const slice of [sliceSource(single, 0, 1), sliceSource(joined, 0, 1)])
			for (const segment of slice.segments) {
				expect(segment.end).toBeGreaterThanOrEqual(segment.start)
				expect(segment.offset).toBeLessThanOrEqual(slice.text.length)
			}
		expect(sliceSource(joined, 0, 1)).toEqual({
			text: 'a',
			segments: [{ offset: 0, start: 0, end: 1 }],
		})
	})
})

describe('joinSources', () => {
	it('maps a separator to the original newline between sources', () => {
		const sources: readonly MarkdownSource[] = [
			{ text: 'a', segments: [{ offset: 0, start: 0, end: 1 }] },
			{ text: 'b', segments: [{ offset: 0, start: 2, end: 3 }] },
		]
		expect(joinSources(sources, '\n')).toEqual({
			text: 'a\nb',
			segments: [
				{ offset: 0, start: 0, end: 1 },
				{ offset: 1, start: 1, end: 2 },
				{ offset: 2, start: 2, end: 3 },
			],
		})
	})

	it('maps a normalized separator across an original CRLF boundary', () => {
		const sources: readonly MarkdownSource[] = [
			{ text: 'a', segments: [{ offset: 0, start: 0, end: 1 }] },
			{ text: 'b', segments: [{ offset: 0, start: 3, end: 4 }] },
		]
		const joined = joinSources(sources, '\n')
		expect(joined).toEqual({
			text: 'a\nb',
			segments: [
				{ offset: 0, start: 0, end: 1 },
				{ offset: 1, start: 1, end: 3 },
				{ offset: 2, start: 3, end: 4 },
			],
		})
		expect(projectMarkdownSpan(joined, 1, 2)).toEqual({ start: 1, end: 3 })
	})

	it('returns an empty source when no sources can contribute', () => {
		expect(joinSources([], '\n')).toEqual({ text: '', segments: [] })
	})

	it('preserves a single source without adding a boundary', () => {
		const source: MarkdownSource = {
			text: 'edge',
			segments: [{ offset: 0, start: 4, end: 8 }],
		}
		expect(joinSources([source], '\n')).toEqual(source)
	})

	it('leaves separators unmapped around a fabricated blank source', () => {
		const sources: readonly MarkdownSource[] = [
			{ text: 'a', segments: [{ offset: 0, start: 0, end: 1 }] },
			{ text: '', segments: [] },
			{ text: 'b', segments: [{ offset: 0, start: 2, end: 3 }] },
		]
		expect(joinSources(sources, '\n')).toEqual({
			text: 'a\n\nb',
			segments: [
				{ offset: 0, start: 0, end: 1 },
				{ offset: 3, start: 2, end: 3 },
			],
		})
	})
})

describe('projectMarkdownSpan', () => {
	it('projects a range across mapped source runs', () => {
		const source: MarkdownSource = {
			text: 'a\nb',
			segments: [
				{ offset: 0, start: 0, end: 1 },
				{ offset: 1, start: 1, end: 2 },
				{ offset: 2, start: 2, end: 3 },
			],
		}
		expect(projectMarkdownSpan(source, 0, 3)).toEqual({ start: 0, end: 3 })
	})

	it('returns undefined when either boundary misses every segment', () => {
		const source: MarkdownSource = {
			text: '_a_',
			segments: [{ offset: 1, start: 4, end: 5 }],
		}
		expect(projectMarkdownSpan(source, 0, 2)).toBeUndefined()
		expect(projectMarkdownSpan(source, 1, 3)).toBeUndefined()
	})

	it('projects exact segment boundaries', () => {
		const source: MarkdownSource = {
			text: 'edge',
			segments: [{ offset: 0, start: 4, end: 8 }],
		}
		expect(projectMarkdownSpan(source, 0, 4)).toEqual({ start: 4, end: 8 })
	})

	it('projects a zero-width abutment through the later segment', () => {
		const source: MarkdownSource = {
			text: 'ab',
			segments: [
				{ offset: 0, start: 0, end: 1 },
				{ offset: 1, start: 5, end: 6 },
			],
		}
		expect(projectMarkdownSpan(source, 1, 1)).toEqual({ start: 5, end: 5 })
	})

	it('resolves a zero-width position shared by several segments through the last one at that offset', () => {
		const source: MarkdownSource = {
			text: 'ab',
			segments: [
				{ offset: 0, start: 0, end: 1 },
				{ offset: 1, start: 5, end: 5 },
				{ offset: 1, start: 9, end: 10 },
			],
		}
		expect(projectMarkdownSpan(source, 1, 1)).toEqual({ start: 9, end: 9 })
	})

	it('bridges an uncovered interior when both range boundaries resolve', () => {
		const source: MarkdownSource = {
			text: 'a\nb',
			segments: [
				{ offset: 0, start: 0, end: 1 },
				{ offset: 2, start: 1, end: 2 },
			],
		}
		expect(projectMarkdownSpan(source, 0, 3)).toEqual({ start: 0, end: 2 })
		expect(projectMarkdownSpan(source, 1, 2)).toBeUndefined()
		expect(projectMarkdownSpan(source, 2, 3)).toEqual({ start: 1, end: 2 })
	})

	it('returns undefined for a fabricated blank source', () => {
		expect(projectMarkdownSpan({ text: '', segments: [] }, 0, 0)).toBeUndefined()
	})
})

describe('trimSource / normalizeParagraphLine', () => {
	it('trims through source coordinates', () => {
		const source = splitLines('  text  ')[0]
		if (source === undefined) throw new Error('expected a source line')
		expect(trimSource(source)).toEqual({
			text: 'text',
			segments: [{ offset: 0, start: 2, end: 6 }],
		})
	})

	it('keeps the trailing run of an interior line as written and strips that of a last line', () => {
		const source = splitLines('  text \t  \r\nnext')[0]
		if (source === undefined) throw new Error('expected a source line')
		expect(normalizeParagraphLine(source, true)).toEqual({
			text: 'text \t  ',
			segments: [{ offset: 0, start: 2, end: 10 }],
		})
		expect(normalizeParagraphLine(source, false)).toEqual({
			text: 'text',
			segments: [{ offset: 0, start: 2, end: 6 }],
		})
	})
})

describe('countIndent', () => {
	it('counts leading spaces and tabs', () => {
		expect(countIndent('   x')).toBe(3)
		expect(countIndent('\t\tx')).toBe(2)
		expect(countIndent('x')).toBe(0)
	})

	it('counts mixed spaces and tabs, stopping at the first non-whitespace', () => {
		expect(countIndent(' \t x')).toBe(3)
	})

	it('returns the full length for an all-whitespace line', () => {
		expect(countIndent('   ')).toBe(3)
	})

	it('returns 0 for an empty string', () => {
		expect(countIndent('')).toBe(0)
	})
})

describe('line predicates', () => {
	it('recognizes the whitespace characters the emphasis flanking rule tests for', () => {
		expect(isFlankingWhitespace(' ')).toBe(true)
		expect(isFlankingWhitespace('\t')).toBe(true)
		expect(isFlankingWhitespace('\n')).toBe(true)
		expect(isFlankingWhitespace('x')).toBe(false)
	})

	it('recognizes blank lines (empty or whitespace-only)', () => {
		expect(isBlankLine('')).toBe(true)
		expect(isBlankLine('  ')).toBe(true)
		expect(isBlankLine('\t')).toBe(true)
		expect(isBlankLine(' \t ')).toBe(true)
		expect(isBlankLine('a')).toBe(false)
		expect(isBlankLine(' a ')).toBe(false)
	})

	it('recognizes markdown punctuation as escapable', () => {
		expect(isEscapable('*')).toBe(true)
		expect(isEscapable('[')).toBe(true)
		expect(isEscapable('a')).toBe(false)
	})

	it('recognizes blockquote lines', () => {
		expect(isQuote('> hi')).toBe(true)
		expect(isQuote('   > hi')).toBe(true)
		expect(isQuote('hi')).toBe(false)
	})

	it('recognizes fence-close whitespace characters, rejects everything else', () => {
		expect(isFenceWhitespace(' ')).toBe(true)
		expect(isFenceWhitespace('\t')).toBe(true)
		expect(isFenceWhitespace('\n')).toBe(true)
		expect(isFenceWhitespace('\r')).toBe(true)
		expect(isFenceWhitespace('\f')).toBe(true)
		expect(isFenceWhitespace('\v')).toBe(true)
		expect(isFenceWhitespace('x')).toBe(false)
		expect(isFenceWhitespace(undefined)).toBe(false)
	})

	it('matches a closing fence of at least the opener length', () => {
		expect(isFenceClose('```', '```')).toBe(true)
		expect(isFenceClose('````', '```')).toBe(true)
		expect(isFenceClose('``', '```')).toBe(false)
		expect(isFenceClose('~~~', '```')).toBe(false)
	})

	it('exercises the full isFenceClose semantics table (regex-free scan)', () => {
		// exact-length close
		expect(isFenceClose('```', '```')).toBe(true)
		// longer close
		expect(isFenceClose('````', '```')).toBe(true)
		// shorter run fails
		expect(isFenceClose('``', '```')).toBe(false)
		// wrong char fails (tilde marker vs backtick close)
		expect(isFenceClose('```', '~~~')).toBe(false)
		expect(isFenceClose('~~', '~~~')).toBe(false)
		// leading whitespace allowed
		expect(isFenceClose('   ```', '```')).toBe(true)
		// trailing whitespace allowed
		expect(isFenceClose('```   ', '```')).toBe(true)
		// leading + trailing whitespace allowed
		expect(isFenceClose('  ```  ', '```')).toBe(true)
		// interior text fails
		expect(isFenceClose('``` js', '```')).toBe(false)
		expect(isFenceClose('x```', '```')).toBe(false)
		// empty line never closes
		expect(isFenceClose('', '```')).toBe(false)
		// tilde fence, tilde close
		expect(isFenceClose('~~~~', '~~~')).toBe(true)
	})

	it('accepts 3+ thematic-break markers, spaced or not', () => {
		expect(isThematicBreak('---')).toBe(true)
		expect(isThematicBreak('***')).toBe(true)
		expect(isThematicBreak('___')).toBe(true)
		expect(isThematicBreak('- - -')).toBe(true)
	})

	it('rejects too-few or mixed thematic-break markers', () => {
		expect(isThematicBreak('--')).toBe(false)
		expect(isThematicBreak('-*-')).toBe(false)
		expect(isThematicBreak('text')).toBe(false)
	})

	it('recognizes a header plus delimiter as a table start', () => {
		expect(isTableStart('| a | b |', '| - | - |')).toBe(true)
		expect(isTableStart('| a | b |', '| :- | -: |')).toBe(true)
		expect(isTableStart('| a | b |', 'not a delimiter')).toBe(false)
		expect(isTableStart('no pipe', '| - |')).toBe(false)
	})

	it('rejects a table start with no delimiter line at all', () => {
		expect(isTableStart('| a | b |', undefined)).toBe(false)
	})

	it('enforces GFM §4.10 cell-count parity between header and delimiter', () => {
		expect(isTableStart('| a | b |', '| - |')).toBe(false)
		expect(isTableStart('| a |', '| - | - |')).toBe(false)
		expect(isTableStart('| a | b |', '| - | - |')).toBe(true)
		expect(isTableStart('a | b', '- | -')).toBe(true)
	})
})

describe('extractHeading', () => {
	it('extracts every level 1-6 with its level and text', () => {
		expect(extractHeading('# A')).toEqual({ level: 1, text: 'A', offset: 2 })
		expect(extractHeading('## A')).toEqual({ level: 2, text: 'A', offset: 3 })
		expect(extractHeading('### A')).toEqual({ level: 3, text: 'A', offset: 4 })
		expect(extractHeading('#### A')).toEqual({ level: 4, text: 'A', offset: 5 })
		expect(extractHeading('##### A')).toEqual({ level: 5, text: 'A', offset: 6 })
		expect(extractHeading('###### A')).toEqual({ level: 6, text: 'A', offset: 7 })
	})

	it('rejects a no-space #tag', () => {
		expect(extractHeading('#tag')).toBeUndefined()
	})

	it('rejects a run of 7+ #s', () => {
		expect(extractHeading('####### x')).toBeUndefined()
	})

	it('strips a closing ### run and trailing whitespace', () => {
		expect(extractHeading('## Title ##')).toEqual({ level: 2, text: 'Title', offset: 3 })
		expect(extractHeading('# Title   ')).toEqual({ level: 1, text: 'Title', offset: 2 })
	})

	it('yields empty text for a bare heading marker with no text', () => {
		expect(extractHeading('###')).toEqual({ level: 3, text: '', offset: 3 })
	})

	it('locates trimmed heading text inside the original line', () => {
		expect(extractHeading('  ##   Title ##  ')).toEqual({ level: 2, text: 'Title', offset: 7 })
	})

	it('drops only the last closing run and keeps a run that no white space precedes', () => {
		expect(extractHeading('# a # #')).toEqual({ level: 1, text: 'a #', offset: 2 })
		expect(extractHeading('# a#')).toEqual({ level: 1, text: 'a#', offset: 2 })
		expect(extractHeading('# a\t#')).toEqual({ level: 1, text: 'a', offset: 2 })
		expect(extractHeading('# a \\#')).toEqual({ level: 1, text: 'a \\#', offset: 2 })
	})

	it('reads a closing run after only a space or a tab, and a heading that holds nothing else', () => {
		expect(extractHeading('# #')).toEqual({ level: 1, text: '', offset: 2 })
		expect(extractHeading('### ###')).toEqual({ level: 3, text: '', offset: 4 })
		expect(extractHeading('# a\u00a0#')).toEqual({ level: 1, text: 'a\u00a0#', offset: 2 })
	})

	it('strips only spaces and tabs from the ends of the text', () => {
		expect(extractHeading('# a\u2028#')).toEqual({ level: 1, text: 'a\u2028#', offset: 2 })
		expect(extractHeading('# a\u2028')).toEqual({ level: 1, text: 'a\u2028', offset: 2 })
		expect(extractHeading('# \u00a0a \t')).toEqual({ level: 1, text: '\u00a0a', offset: 2 })
	})

	it('keeps a line separator and a paragraph separator as heading text', () => {
		expect(extractHeading('# a\u2028b')).toEqual({ level: 1, text: 'a\u2028b', offset: 2 })
		expect(extractHeading('# a\u2029b #')).toEqual({ level: 1, text: 'a\u2029b', offset: 2 })
	})

	it('refuses a string that holds a line end', () => {
		expect(extractHeading('# a\nb')).toBeUndefined()
		expect(extractHeading('# a\rb')).toBeUndefined()
	})

	it.each(SPACE_LOADS)(
		'reads a run of $name after the opening marker at a cost that grows with its length',
		({ build }) => {
			expect(measureCostRatio((length) => `# ${build(length)}`, extractHeading)).toBeLessThan(
				COST_RATIO_LIMIT,
			)
		},
	)

	it.each(SPACE_LOADS)(
		'reads a run of $name after the title at a cost that grows with its length',
		({ build }) => {
			expect(measureCostRatio((length) => `# a${build(length)}`, extractHeading)).toBeLessThan(
				COST_RATIO_LIMIT,
			)
		},
	)
})

describe('extractFence', () => {
	it('extracts a backtick fence and its language', () => {
		expect(extractFence('```ts')).toEqual({ marker: '```', lang: 'ts' })
		expect(extractFence('```')).toEqual({ marker: '```', lang: undefined })
		expect(extractFence('~~~js extra')).toEqual({ marker: '~~~', lang: 'js', meta: 'extra' })
	})

	it('accepts a tilde fence with no info string', () => {
		expect(extractFence('~~~')).toEqual({ marker: '~~~', lang: undefined })
	})

	it('accepts longer-than-minimum fence runs', () => {
		expect(extractFence('`````python')).toEqual({ marker: '`````', lang: 'python' })
		expect(extractFence('~~~~~~')).toEqual({ marker: '~~~~~~', lang: undefined })
	})

	it('returns the words after the language as meta', () => {
		expect(extractFence('```ts extra stuff')).toEqual({
			marker: '```',
			lang: 'ts',
			meta: 'extra stuff',
		})
		expect(extractFence('```ts title="a  b"')?.meta).toBe('title="a  b"')
	})

	it('omits meta when the info string is one word', () => {
		expect(extractFence('``` ts \t')).toStrictEqual({ marker: '```', lang: 'ts', meta: undefined })
		expect(extractFence('``` \t')).toStrictEqual({
			marker: '```',
			lang: undefined,
			meta: undefined,
		})
	})

	it('removes only spaces and tabs from the end of the info string', () => {
		expect(extractFence('``` \t ts \t a b \t ')).toEqual({ marker: '```', lang: 'ts', meta: 'a b' })
		expect(extractFence('```ts a\u00a0 ')?.meta).toBe('a\u00a0')
	})

	it('rejects a backtick fence whose info string contains a backtick', () => {
		expect(extractFence('```a`b')).toBeUndefined()
		expect(extractFence('```ts a`b')).toBeUndefined()
	})

	it('keeps backticks and tildes in the info string of a tilde fence', () => {
		expect(extractFence('~~~ts a`b ~~~ ``` c')).toEqual({
			marker: '~~~',
			lang: 'ts',
			meta: 'a`b ~~~ ``` c',
		})
		expect(extractFence('~~~ ~~~')).toEqual({ marker: '~~~', lang: '~~~', meta: undefined })
	})

	it('decodes escapes and character references in the info string', () => {
		expect(extractFence('```a\\&amp;b &lt;x\\> \\* \\q &unknown;')).toEqual({
			marker: '```',
			lang: 'a&amp;b',
			meta: '<x> * \\q &unknown;',
		})
		expect(extractFence('```ts a&#96;b')?.meta).toBe('a`b')
		expect(extractFence('```ts&#32;a&#32;')).toEqual({ marker: '```', lang: 'ts', meta: 'a' })
	})

	it.each([
		{ name: 'a line separator', source: '~~~js\u2028b c', lang: 'js\u2028b' },
		{ name: 'a paragraph separator', source: '~~~js\u2029b c', lang: 'js\u2029b' },
		{ name: 'a no-break space', source: '```\u00a0js\u00a0b\tc', lang: '\u00a0js\u00a0b' },
		{ name: 'a decoded no-break space', source: '```js&nbsp;b c', lang: 'js\u00a0b' },
		{ name: 'a decoded line feed', source: '```js&#10;b c', lang: 'js\nb' },
	])('keeps $name inside the language, which ends at a space or a tab', ({ source, lang }) => {
		expect(extractFence(source)).toMatchObject({ lang, meta: 'c' })
	})

	it('rejects a fence under the minimum length', () => {
		expect(extractFence('``')).toBeUndefined()
		expect(extractFence('~~')).toBeUndefined()
	})

	it('rejects a non-fence line', () => {
		expect(extractFence('plain')).toBeUndefined()
	})

	it('opens a fence whose info string holds a line separator', () => {
		expect(extractFence('```js a\u2028b')).toEqual({
			marker: '```',
			lang: 'js',
			meta: 'a\u2028b',
		})
		expect(extractFence('```js\u2028b')).toEqual({ marker: '```', lang: 'js\u2028b' })
		expect(extractFence('~~~js\u2029b')).toEqual({ marker: '~~~', lang: 'js\u2029b' })
	})

	it('refuses a string that holds a line end', () => {
		expect(extractFence('```js\nb')).toBeUndefined()
		expect(extractFence('```js\rb')).toBeUndefined()
	})

	it.each([...SPACE_LOADS, ...MARKER_LOADS])(
		'reads a run of $name after the marker at a cost that grows with its length',
		({ build }) => {
			expect(measureCostRatio((length) => `~~~${build(length)}`, extractFence)).toBeLessThan(
				COST_RATIO_LIMIT,
			)
		},
	)

	it.each(MARKER_LOADS)(
		'reads a marker run of $name at a cost that grows with its length',
		({ build }) => {
			expect(measureCostRatio(build, extractFence)).toBeLessThan(COST_RATIO_LIMIT)
		},
	)
})

describe('extractListItem', () => {
	it('extracts every bullet marker', () => {
		expect(extractListItem('- hello')).toMatchObject({
			ordered: false,
			start: 1,
			content: 'hello',
			indent: 0,
		})
		expect(extractListItem('* hello')).toMatchObject({ ordered: false, content: 'hello' })
		expect(extractListItem('+ hello')).toMatchObject({ ordered: false, content: 'hello' })
	})

	it('extracts an ordered item with N. and N)', () => {
		expect(extractListItem('3. third')).toMatchObject({ ordered: true, start: 3, content: 'third' })
		expect(extractListItem('1) one')).toMatchObject({ ordered: true, start: 1, content: 'one' })
	})

	it('parses ordered-item start values at the boundaries', () => {
		expect(extractListItem('1. x')?.start).toBe(1)
		expect(extractListItem('7. x')?.start).toBe(7)
		expect(extractListItem('999999999. x')?.start).toBe(999999999)
	})

	it('measures indent and marker width for a bullet', () => {
		const item = extractListItem('  - x')
		expect(item?.indent).toBe(2)
		expect(item?.marker).toBe(4)
	})

	it('measures indent and marker width for an ordered item', () => {
		const item = extractListItem('   1. x')
		expect(item?.indent).toBe(3)
		expect(item?.marker).toBe(6)
	})

	it('rejects a non-item line and a bullet with no following space', () => {
		expect(extractListItem('plain')).toBeUndefined()
		expect(extractListItem('-no-space')).toBeUndefined()
	})

	it('rejects an ordinal over 9 digits (outside \\d{1,9})', () => {
		expect(extractListItem('1234567890. x')).toBeUndefined()
	})

	it('keeps a line separator as item text', () => {
		expect(extractListItem('- a\u2028b')?.content).toBe('a\u2028b')
		expect(extractListItem('1. a\u2029b')?.content).toBe('a\u2029b')
	})

	it('refuses a string that holds a line end', () => {
		expect(extractListItem('- a\nb')).toBeUndefined()
		expect(extractListItem('- a\rb')).toBeUndefined()
	})

	it.each(SPACE_LOADS)(
		'reads a run of $name after the marker at a cost that grows with its length',
		({ build }) => {
			expect(measureCostRatio((length) => `- ${build(length)}`, extractListItem)).toBeLessThan(
				COST_RATIO_LIMIT,
			)
		},
	)
})

describe('stripQuote', () => {
	it('de-quotes a blockquote line, with or without the following space', () => {
		expect(stripQuote({ text: '> hi', segments: [{ offset: 0, start: 0, end: 4 }] })).toEqual({
			text: 'hi',
			segments: [{ offset: 0, start: 2, end: 4 }],
		})
		expect(stripQuote({ text: '>hi', segments: [{ offset: 0, start: 5, end: 8 }] })).toEqual({
			text: 'hi',
			segments: [{ offset: 0, start: 6, end: 8 }],
		})
	})

	it('strips up to 3 leading spaces before the marker', () => {
		expect(stripQuote({ text: '   > hi', segments: [{ offset: 0, start: 10, end: 17 }] })).toEqual({
			text: 'hi',
			segments: [{ offset: 0, start: 15, end: 17 }],
		})
	})

	it('maps the empty content of a bare marker to the position after it', () => {
		expect(stripQuote({ text: '>', segments: [{ offset: 0, start: 10, end: 11 }] })).toEqual({
			text: '',
			segments: [{ offset: 0, start: 11, end: 11 }],
		})
	})
})

describe('splitTableRow / delimiterToAlignments', () => {
	it('splits cells and drops outer pipes (inner cell whitespace preserved)', () => {
		expect(splitTableRow('| a | b | c |')).toEqual([' a ', ' b ', ' c '])
		expect(splitTableRow('a | b')).toEqual(['a ', ' b'])
	})

	it('reads escaped backtick runs at a cost that grows with the length', () => {
		expect(
			measureCostRatio((length) => '\\``'.repeat(Math.ceil(length / 3)), splitTableRow),
		).toBeLessThan(COST_RATIO_LIMIT)
	})

	it('treats an escaped pipe as a literal, not a separator', () => {
		expect(splitTableRow('a \\| b | c')).toEqual(['a | b ', ' c'])
	})

	it('preserves empty cells', () => {
		expect(splitTableRow('| a || c |')).toEqual([' a ', '', ' c '])
	})

	it('splits a row with no outer pipes and no separators', () => {
		expect(splitTableRow('single')).toEqual(['single'])
	})

	it('derives per-column alignment (left / right / center / absence)', () => {
		expect(delimiterToAlignments('| :- | :-: | -: | - |')).toEqual([
			'left',
			'center',
			'right',
			null,
		])
	})
})

describe('splitTableSources', () => {
	it('keeps an escaped pipe cell mapped to its complete source spelling', () => {
		const source = splitLines('| a\\|b |')[0]
		if (source === undefined) throw new Error('expected a table source')
		const cell = trimSource(splitTableSources(source)[0] ?? { text: '', segments: [] })
		expect(cell.text).toBe('a|b')
		expect(projectMarkdownSpan(cell, 0, cell.text.length)).toEqual({ start: 2, end: 6 })
	})
})

describe('splitBarePipeSources', () => {
	it('splits on every unescaped pipe outside code spans without stripping outer pipes and keeps UTF-16 provenance', () => {
		const raw = ' |  | Cycle | '
		const source = splitLines(raw)[0]
		if (source === undefined) throw new Error('expected a bare pipe source')
		const cells = splitBarePipeSources(source)
		expect(cells).toHaveLength(4)
		expect(cells.map((cell) => trimSource(cell).text)).toEqual(['', '', 'Cycle', ''])
		const labelCell = trimSource(cells[2] ?? { text: '', segments: [] })
		expect(projectMarkdownSpan(labelCell, 0, labelCell.text.length)).toEqual({ start: 6, end: 11 })

		const escaped = ' a\\|b | `c|d` '
		const escapedSource = splitLines(escaped)[0]
		if (escapedSource === undefined) throw new Error('expected escaped pipe source')
		const escapedCells = splitBarePipeSources(escapedSource)
		expect(escapedCells.map((cell) => trimSource(cell).text)).toEqual(['a|b', '`c|d`'])
		const first = trimSource(escapedCells[0] ?? { text: '', segments: [] })
		expect(projectMarkdownSpan(first, 0, first.text.length)).toEqual({ start: 1, end: 5 })

		expect(matchesOuterPipeRow(source)).toBe(false)
		const uniform = splitLines('| Metric | Value |')[0]
		if (uniform === undefined) throw new Error('expected uniform pipe row')
		expect(matchesOuterPipeRow(uniform)).toBe(true)
	})

	it.each([
		['<b c="`"> | \\`\\`', ['<b c="`"> ', ' \\`\\`']],
		['<b c="\\|\\*`"> | `', ['<b c="|\\*`"> ', ' `']],
		['<b c="d|e`"> | f', ['<b c="d', 'e`"> ', ' f']],
		['\\<b c="`"> | `', ['\\<b c="`"> | `']],
		['`<b c="`"> | `', ['`<b c="`"> ', ' `']],
	])('steps over a raw tag of %j that holds no unescaped pipe', (row, cells) => {
		const texts = splitBarePipeSources({ text: row, segments: [] }).map((cell) => cell.text)
		expect(texts).toEqual(cells)
	})

	it.each(['<!-- ', '<!-- |', '<b c="`" d="|', '<b> \\| '])(
		'splits repeated %j at a cost that grows with the length',
		(part) => {
			expect(
				measureCostRatio(
					(length) => part.repeat(Math.ceil(length / part.length)) + '|-->',
					(text) => splitBarePipeSources({ text, segments: [] }),
				),
			).toBeLessThan(COST_RATIO_LIMIT)
		},
	)
})

describe('startsBlock', () => {
	it('recognizes a heading line', () => {
		expect(startsBlock(['# Heading'], 0)).toBe(true)
	})

	it('recognizes a fence line', () => {
		expect(startsBlock(['```ts'], 0)).toBe(true)
	})

	it('recognizes a thematic break', () => {
		expect(startsBlock(['---'], 0)).toBe(true)
	})

	it('recognizes a blockquote line', () => {
		expect(startsBlock(['> quote'], 0)).toBe(true)
	})

	it('recognizes a list item line', () => {
		expect(startsBlock(['- item'], 0)).toBe(true)
	})

	it('recognizes a table start (header + delimiter row)', () => {
		expect(startsBlock(['a | b', '- | -'], 0)).toBe(true)
	})

	it('recognizes every HTML block start except a complete tag', () => {
		for (const line of ['<pre>', '<!--', '<?', '<!a', '<![CDATA[', '</div'])
			expect([line, startsBlock([line], 0)]).toEqual([line, true])
		expect(startsBlock(['<b>'], 0)).toBe(false)
	})

	it('rejects a plain paragraph line', () => {
		expect(startsBlock(['plain paragraph'], 0)).toBe(false)
		expect(startsBlock(['just some text | not a table'], 0)).toBe(false)
	})
})

describe('unescapeText', () => {
	it('reduces escapable punctuation to its literal', () => {
		expect(unescapeText('a\\*b')).toBe('a*b')
		expect(unescapeText('a\\.b')).toBe('a.b')
	})

	it('leaves a non-escapable backslash sequence untouched', () => {
		expect(unescapeText('a\\zb')).toBe('a\\zb')
	})

	it('preserves a trailing lone backslash', () => {
		expect(unescapeText('a\\')).toBe('a\\')
	})

	it('resolves escapes and character references in one pass', () => {
		expect(unescapeText('\\&amp;')).toBe('&amp;')
		expect(unescapeText('&amp;')).toBe('&')
		expect(unescapeText('&amp;amp;')).toBe('&amp;')
		expect(unescapeText('&#92;*')).toBe('\\*')
		expect(unescapeText('&unknown; & &amp')).toBe('&unknown; & &amp')
	})
})

describe('escapeFenceText', () => {
	it('escapes a backslash, an ampersand, and each line ending', () => {
		expect(escapeFenceText('a\\b & c\nd\re')).toBe('a\\\\b \\& c&#10;d&#13;e')
	})

	it('returns text that needs no escape unchanged', () => {
		expect(escapeFenceText('title="a `b` ~c"')).toBe('title="a `b` ~c"')
	})

	it('writes text that resolves back to itself', () => {
		const text = '\\&amp;&#10;\\\\\n&\r'
		expect(unescapeText(escapeFenceText(text))).toBe(text)
	})
})

describe('coalesceText', () => {
	it('uses the replaced array iterator and retains its singleton identity', () => {
		// Base: cc01cc6:src/core/helpers.ts:771.
		const first: InlineNode = { element: 'text', value: 'a' }
		const nodes: InlineNode[] = [first, { element: 'text', value: 'b' }]
		Object.defineProperty(nodes, Symbol.iterator, { value: () => [first].values() })
		expect(coalesceText(nodes)).toEqual([first])
		expect(coalesceText(nodes)[0]).toBe(first)
	})

	it('reads an early text value before a later array getter', () => {
		// Base: cc01cc6:src/core/helpers.ts:774.
		const first = Object.defineProperty({ element: 'text' as const, value: '' }, 'value', {
			get() {
				throw new RangeError('early value')
			},
		})
		const nodes: InlineNode[] = [first, { element: 'text', value: 'b' }]
		Object.defineProperty(nodes, 2, {
			get() {
				throw new TypeError('late index')
			},
		})
		expect(() => coalesceText(nodes)).toThrow(new RangeError('early value'))
	})

	it('omits a merged span when an interior text part has no span', () => {
		// Base: cc01cc6:src/core/helpers.ts:774.
		const first: InlineNode = { element: 'text', value: 'a' }
		const last: InlineNode = { element: 'text', value: 'c' }
		const spans = new Map<MarkdownNode, MarkdownSpan>([
			[first, { start: 0, end: 1 }],
			[last, { start: 2, end: 3 }],
		])
		const [merged] = coalesceText([first, { element: 'text', value: 'b' }, last], spans)
		expect(merged).toEqual({ element: 'text', value: 'abc' })
		if (merged === undefined) throw new Error('Missing merged text')
		expect(spans.has(merged)).toBe(false)
		expect(spans.has(first)).toBe(true)
		expect(spans.has(last)).toBe(true)
	})

	it('merges adjacent text nodes', () => {
		expect(
			coalesceText([
				{ element: 'text', value: 'a' },
				{ element: 'text', value: 'b' },
			]),
		).toEqual([{ element: 'text', value: 'ab' }])
	})

	it('leaves adjacent text nodes separate across a non-text node', () => {
		const nodes = coalesceText([
			{ element: 'text', value: 'a' },
			{ element: 'code', value: 'c' },
			{ element: 'text', value: 'b' },
		])
		expect(nodes).toHaveLength(3)
	})

	it('returns an empty array for an empty input', () => {
		expect(coalesceText([])).toEqual([])
	})

	it('maps a joined text node across the whole coalesced source run', () => {
		const left: InlineNode = { element: 'text', value: 'a' }
		const right: InlineNode = { element: 'text', value: 'b' }
		const spans = new Map<MarkdownNode, MarkdownSpan>([
			[left, { start: 2, end: 3 }],
			[right, { start: 6, end: 8 }],
		])
		const merged = coalesceText([left, right], spans)[0]
		if (merged === undefined) throw new Error('expected coalesced text')
		expect(spans.get(merged)).toEqual({ start: 2, end: 8 })
		expect(spans.has(left)).toBe(true)
		expect(spans.has(right)).toBe(true)
	})
})

describe('scanCode', () => {
	it('preserves HEAD answers for unmatched and long backtick runs', () => {
		expect(scanCode('``open`', 0, 7)).toBeUndefined()
		const run = '`'.repeat(4096)
		expect(scanCode(run, 0, run.length)).toBeUndefined()
		const source = run + ' x ' + run
		expect(scanCode(source, 0, source.length)).toEqual({ value: 'x', end: source.length })
	})

	it('reads a backtick span and trims one padding space on each side', () => {
		expect(scanCode('`x`', 0, 3)).toEqual({ value: 'x', end: 3 })
		expect(scanCode('` x `', 0, 5)).toEqual({ value: 'x', end: 5 })
	})

	it('supports multi-backtick runs and a span containing shorter backtick runs', () => {
		expect(scanCode('``a`b``', 0, 7)).toEqual({ value: 'a`b', end: 7 })
	})

	it('closes at no run that the window or the opener cuts', () => {
		expect(scanCode('`a``', 0, 3)).toBeUndefined()
		expect(scanCode('``a`', 0, 1)).toBeUndefined()
	})

	it('returns undefined for an unterminated span', () => {
		expect(scanCode('`open', 0, 5)).toBeUndefined()
	})

	it('preserves padding when the span is not bounded content', () => {
		expect(scanCode('` `', 0, 3)).toEqual({ value: ' ', end: 3 })
	})
})

describe('scanLink', () => {
	it('reads [text](href) and returns the node + end', () => {
		const link = scanLink('[a](b)', 0, 6)
		expect(link?.node.href).toBe('b')
		expect(link?.end).toBe(6)
	})

	it('parses nested brackets in the link text', () => {
		const link = scanLink('[a [b] c](x)', 0, 12)
		expect(link?.node.href).toBe('x')
		expect(link?.end).toBe(12)
	})

	it('unescapes escaped brackets and parens inside the link', () => {
		const link = scanLink('[a\\]b](c\\)d)', 0, 13)
		expect(link?.node.href).toBe('c)d')
	})

	it('returns undefined when there is no matching ) or (', () => {
		expect(scanLink('[a]', 0, 3)).toBeUndefined()
		expect(scanLink('[a](b', 0, 5)).toBeUndefined()
	})

	it('unescapes the href', () => {
		const link = scanLink('[a](b\\*c)', 0, 9)
		expect(link?.node.href).toBe('b*c')
	})
})

describe('locateLink', () => {
	it('locates the label close and the consumed syntax end', () => {
		expect(locateLink('[a [b]](c)', 0, 10)).toEqual({ href: 'c', close: 6, end: 10 })
		expect(locateLink('[a](c "t")', 0, 10)).toEqual({ href: 'c', title: 't', close: 2, end: 10 })
	})

	it('locates nothing at an autolink or an image', () => {
		expect(locateLink('<https://a.example>', 0, 19)).toBeUndefined()
		expect(scanLink('<https://a.example>', 0, 19)).toBeUndefined()
		expect(locateLink('![a](c)', 0, 7)).toBeUndefined()
	})
})

describe('scanLinkDestination', () => {
	it('reads both forms and resolves their escapes and character references', () => {
		expect(scanLinkDestination('<a (b) c>x', 0, 10)).toEqual({ value: 'a (b) c', end: 9 })
		expect(scanLinkDestination('<>', 0, 2)).toEqual({ value: '', end: 2 })
		expect(scanLinkDestination('<a\\>&amp;\\q>', 0, 12)).toEqual({ value: 'a>&\\q', end: 12 })
		expect(scanLinkDestination('a_(b)\\)&amp;\\&amp; x', 0, 20)).toEqual({
			value: 'a_(b))&&amp;',
			end: 18,
		})
		expect(scanLinkDestination('a\\bc', 0, 4)).toEqual({ value: 'a\\bc', end: 4 })
	})

	it('ends a bare address at a space, a control character, or an unbalanced parenthesis', () => {
		for (const end of [' ', '\t', '\n', '\r', '\u0001', '\u000b', '\u007f', ')'])
			expect(scanLinkDestination(`ab${end}c`, 0, 4)).toEqual({ value: 'ab', end: 2 })
		expect(scanLinkDestination('abc', 0, 2)).toEqual({ value: 'ab', end: 2 })
		expect(scanLinkDestination(')', 0, 1)).toBeUndefined()
		expect(scanLinkDestination('a(b', 0, 3)).toBeUndefined()
	})

	it('refuses parentheses that nest past the limit', () => {
		const inner = LINK_PARENTHESES_LIMIT
		const admitted = `${'('.repeat(inner)}a${')'.repeat(inner)}`
		expect(scanLinkDestination(admitted, 0, admitted.length)?.end).toBe(admitted.length)
		const refused = `(${admitted})`
		expect(scanLinkDestination(refused, 0, refused.length)).toBeUndefined()
	})

	it('refuses an angle address that holds a line break or an unescaped angle bracket', () => {
		for (const text of ['<a\nb>', '<a\rb>', '<a\\\nb>', '<a<b>', '<a\\>', '<a'])
			expect(scanLinkDestination(text, 0, text.length)).toBeUndefined()
	})

	it('keeps white space other than the ASCII space', () => {
		expect(scanLinkDestination('a\u00a0b\u3000 c', 0, 6)).toEqual({
			value: 'a\u00a0b\u3000',
			end: 4,
		})
	})
})

describe('scanLinkTitle', () => {
	it('reads the three forms with their escapes', () => {
		expect(scanLinkTitle(`"a 'b' (c) \\" &quot;"x`, 0, 22)).toEqual({
			value: `a 'b' (c) " "`,
			end: 21,
		})
		expect(scanLinkTitle(`'a "b" \\''`, 0, 10)).toEqual({ value: `a "b" '`, end: 10 })
		expect(scanLinkTitle('(a \\(b\\) "c")', 0, 13)).toEqual({ value: 'a (b) "c"', end: 13 })
		expect(scanLinkTitle('""', 0, 2)).toEqual({ value: '', end: 2 })
	})

	it('refuses an open title, a bare parenthesis, and another opener', () => {
		for (const text of ['"a', '\'a"', '(a (b)', '(a', '"a\\"', 'a"'])
			expect(scanLinkTitle(text, 0, text.length)).toBeUndefined()
		expect(scanLinkTitle('"ab"', 0, 3)).toBeUndefined()
	})

	it('spans lines and refuses a blank line', () => {
		expect(scanLinkTitle('"a\nb"', 0, 5)).toEqual({ value: 'a\nb', end: 5 })
		expect(scanLinkTitle('"a\r\nb"', 0, 6)).toEqual({ value: 'a\r\nb', end: 6 })
		for (const text of ['"a\n\nb"', '"a\n \t\nb"', '"a\r\n\r\nb"', '"\\\n\n"'])
			expect(scanLinkTitle(text, 0, text.length)).toBeUndefined()
	})
})

describe('scanLinkResource', () => {
	it('reads an address and a title inside the parentheses', () => {
		expect(scanLinkResource('()', 0, 2)).toEqual({ href: '', end: 2 })
		expect(scanLinkResource('(<>)', 0, 4)).toEqual({ href: '', end: 4 })
		expect(scanLinkResource('( a "t" )x', 0, 10)).toEqual({ href: 'a', title: 't', end: 9 })
		expect(scanLinkResource('(a "")', 0, 6)).toEqual({ href: 'a', end: 6 })
		expect(scanLinkResource('("t")', 0, 5)).toEqual({ href: '"t"', end: 5 })
	})

	it('refuses a title with no white space before it', () => {
		expect(scanLinkResource('(<a>"t")', 0, 8)).toBeUndefined()
		expect(scanLinkResource('(<a>\u00a0"t")', 0, 9)).toBeUndefined()
	})

	it('accepts one line break at each separator and refuses a second', () => {
		expect(scanLinkResource('( \n a\n"t" \n)', 0, 12)).toEqual({ href: 'a', title: 't', end: 12 })
		for (const text of ['(\n\na)', '(a\n\n)', '(a "t"\n\n)'])
			expect(scanLinkResource(text, 0, text.length)).toBeUndefined()
	})

	it('refuses an open or other start and text after the title', () => {
		for (const text of ['(a', '(a "t"', '(a "t" b)', '(a b)', '[a)', '( '])
			expect(scanLinkResource(text, 0, text.length)).toBeUndefined()
	})
})

describe('scanLinkLabel', () => {
	it('reads the text between the brackets as written', () => {
		expect(scanLinkLabel('[a \\] &amp;\nb]c', 0, 15)).toEqual({ value: 'a \\] &amp;\nb', end: 14 })
	})

	it('refuses a bracket, a label of white space only, and an open label', () => {
		for (const text of ['[a[b]', '[a [b] c]', '[]', '[ \t\n]', '[a', '[a\\]', 'a]'])
			expect(scanLinkLabel(text, 0, text.length)).toBeUndefined()
		expect(scanLinkLabel('[\u00a0]', 0, 3)).toEqual({ value: '\u00a0', end: 3 })
	})

	it('refuses a label longer than the limit in characters', () => {
		for (const unit of ['a', '\u{1f6a2}']) {
			const admitted = `[${unit.repeat(LINK_LABEL_LIMIT)}]`
			expect(scanLinkLabel(admitted, 0, admitted.length)?.end).toBe(admitted.length)
			const refused = `[${unit.repeat(LINK_LABEL_LIMIT + 1)}]`
			expect(scanLinkLabel(refused, 0, refused.length)).toBeUndefined()
		}
	})
})

describe('normalizeLinkLabel', () => {
	it('folds case and collapses only spaces, tabs, and line breaks', () => {
		expect(normalizeLinkLabel(' Harbor \t\n Light ')).toBe('harbor light')
		expect(normalizeLinkLabel('ẞ')).toBe(normalizeLinkLabel('SS'))
		expect(normalizeLinkLabel('a\u00a0 b')).toBe('a\u00a0 b')
	})

	it('keeps a dotless i apart from an i', () => {
		expect(normalizeLinkLabel('A\u0131B')).toBe('a\u0131b')
		expect(normalizeLinkLabel('\u0131')).not.toBe(normalizeLinkLabel('i'))
	})
})

describe('scanLinkDefinition', () => {
	it('reads an address and a title on later lines', () => {
		expect(scanLinkDefinition('[A b]:\n <c d>\n  "T\n1" \nx', 0)).toEqual({
			label: 'A b',
			href: 'c d',
			title: 'T\n1',
			end: 23,
		})
		expect(scanLinkDefinition('x[a]: b&amp;c', 1)).toEqual({ label: 'a', href: 'b&c', end: 13 })
		expect(scanLinkDefinition('[a]: b\r\nx', 0)).toEqual({ label: 'a', href: 'b', end: 8 })
	})

	it('drops a title that text follows on its own line', () => {
		expect(scanLinkDefinition('[a]: b\n"T" ok', 0)).toEqual({ label: 'a', href: 'b', end: 7 })
		expect(scanLinkDefinition('[a]: b\n"T', 0)).toEqual({ label: 'a', href: 'b', end: 7 })
	})

	it('refuses text after a title on the line of the address', () => {
		for (const text of [
			'[a]: b "T" ok',
			'[a]: b c',
			'[a]: <b>"T"',
			'[a]:',
			'[a]:\n\nb',
			'[a] : b',
			'[]: b',
			' [a]: b',
			'a',
		])
			expect(scanLinkDefinition(text, 0)).toBeUndefined()
	})

	it('reads an empty address and drops an empty title', () => {
		expect(scanLinkDefinition('[a]: <>', 0)).toEqual({ label: 'a', href: '', end: 7 })
		expect(scanLinkDefinition('[a]: b ""', 0)).toEqual({ label: 'a', href: 'b', end: 9 })
	})
})

describe('deferInline and drainInlines', () => {
	it('fills the deferred content after every definition is known', () => {
		const tasks = new Map<InlineNode[], MarkdownSource>()
		const children = deferInline({ text: 'a [x]', segments: [] }, tasks)
		expect(children).toEqual([])
		drainInlines(tasks, new Map([['x', { href: '/x' }]]))
		expect(children).toEqual([
			{ element: 'text', value: 'a ' },
			{ element: 'link', href: '/x', children: [{ element: 'text', value: 'x' }] },
		])
	})
})

describe('bare address scanners', () => {
	it('matches a scheme or www. only after a character that lets an address start', () => {
		for (const before of ['', ' ', '\t', '\n', '\v', '\f', '\r', '*', '_', '~', '('])
			expect(matchesAddressStart(`${before}www.a`, before.length)).toBe(true)
		for (const before of ['a', '"', '[', '.', '/', '\u00a0'])
			expect(matchesAddressStart(`${before}www.a`, 1)).toBe(false)
		expect(matchesAddressStart('Www.a', 0)).toBe(false)
		expect(matchesAddressStart('HttpS://', 0)).toBe(true)
	})

	it('finds the first white space or angle bracket, or the window end', () => {
		expect(findAddressEnd('a.b c', 0, 5)).toBe(3)
		expect(findAddressEnd('a.b<c', 0, 5)).toBe(3)
		expect(findAddressEnd('a.b\u00a0c', 0, 4)).toBe(4)
	})

	it('finds the end of a run of domain characters and periods', () => {
		expect(findDomainEnd('www.a_b-c.ö/d', 0)).toBe(11)
		expect(findDomainEnd('/a', 0)).toBe(0)
	})

	it('locates an address inside its window and refuses a cut domain', () => {
		expect(locateAddress('see www.a.example/b, c', 4, 22)).toEqual({
			href: 'http://www.a.example/b',
			close: 19,
			end: 19,
		})
		expect(locateAddress('http://a.example', 0, 10)?.end).toBe(10)
		expect(locateAddress('http://a.example', 0, 9)).toBeUndefined()
		expect(locateAddress('http://a.example', 0, 3)).toBeUndefined()
		expect(locateAddress('a.example', 0, 9)).toBeUndefined()
	})

	it('locates a mailbox by its at sign and refuses one without a local part', () => {
		const bounds = { href: 'mailto:b@c.example', close: 13, end: 13 }
		expect(locateMailbox('a_ b@c.example', 4, 0, 14)).toEqual({ ...bounds, close: 14, end: 14 })
		expect(locateMailbox('a_b@c.example', 3, 2, 13)).toEqual(bounds)
		expect(locateMailbox('@c.example', 0, 0, 10)).toBeUndefined()
		expect(locateMailbox('a@c.example', 0, 0, 11)).toBeUndefined()
		expect(locateMailbox('a@c.example', 1, 0, 4)).toBeUndefined()
	})

	it('refuses a mailbox whose last label starts with a digit', () => {
		expect(locateMailbox('a@8.4.6', 1, 0, 7)).toBeUndefined()
		expect(locateMailbox('a@b.6 c', 1, 0, 7)).toBeUndefined()
		expect(locateMailbox('a@8.4b', 1, 0, 6)).toBeUndefined()
		expect(locateMailbox('a@8.b4', 1, 0, 6)?.href).toBe('mailto:a@8.b4')
	})

	it.each([
		'Use @orkestrel/html@0.0.30 for vite@8.4.6.',
		'Use vite@8.4.6',
		'Use vite@1.0.0-beta, x@1.2.3rc. *x@1.2.3rc*',
		'x@1.0.0-beta',
		'**vite@8.4.6** ~~x@0.0.30~~',
		'a@1.2*b*',
		'a@1.2`b`',
		'# a@1.2',
		'- a@1.2',
		'| a@1.2 |\n| --- |\n| a@1.2 |',
	])('writes %j with no backslash', (source) => {
		expect(renderMarkdown(parseMarkdown(source))).toBe(source)
	})

	it.each([
		['<em>a@1.2<em>x (b)</em></em>', '*a\\@1.&#50;_x (b)_*'],
		['<em>x <em>a@1.2</em>.b</em>', '*x _a\\@1.2_.b*'],
		['a@b.c.6<del>`</del>', 'a\\@b.c.&#54;~~\\`~~'],
		['<em>a@1.2b<em>.x (b)</em></em>', '*a\\@1.2&#98;_.x (b)_*'],
		['a@depot.a1 b', 'a\\@depot.a1 b'],
		['a@b.example', 'a\\@b.example'],
		['<em>x <em>a@7</em>.b</em>', '*x _a\\@7_.b*'],
		['<em>https://a<em>.b</em></em>', '*https\\://&#97;_.b_*'],
	])('keeps %j free of links with a backslash', (source, written) => {
		const document = projectHTML(source)
		expect(renderMarkdown(document)).toBe(written)
		const nodes = [...walkMarkdownNodes(parseMarkdown(written))]
		expect(nodes.filter((node) => node.element === 'link')).toEqual([])
	})

	it('collects the held candidates that no construct holds or meets', () => {
		const text = '[ www.a.b `www.c.d` www.e.f/`g` h@i.j'
		const bounds = collectInlineBounds(text, 0, text.length)
		const candidates = [2, 11, 20, 33].map((index) => ({ index, from: 0 }))
		const found = collectHeldAddresses(text, candidates, bounds, text.length)
		expect(Array.from(found.keys())).toEqual([2, 32])
		expect(bounds.addresses).toEqual(found)
	})
})

describe('locateAutolink', () => {
	it('locates an absolute URI and keeps its text verbatim', () => {
		expect(locateAutolink('<https://a.example/\\[&amp;>x', 0, 28)).toEqual({
			href: 'https://a.example/\\[&amp;',
			close: 26,
			end: 27,
		})
		expect(locateAutolink('<ab:>', 0, 5)).toEqual({ href: 'ab:', close: 4, end: 5 })
	})

	it('locates an email address', () => {
		expect(locateAutolink('<a.b@c-d.example>', 0, 17)).toEqual({
			href: 'mailto:a.b@c-d.example',
			close: 16,
			end: 17,
		})
	})

	it('refuses white space, a control character, an angle bracket, and a scheme of a wrong length', () => {
		const long = 'a'.repeat(33)
		for (const text of [
			'<https://a b>',
			'<https://a\tb>',
			'<https://a\u007fb>',
			'<https://a<b>',
			'<https://a',
			'<a:b>',
			`<${long}:b>`,
			'<a@-b.example>',
			'<a\\+@b.example>',
			'<>',
			'https://a>',
		])
			expect(locateAutolink(text, 0, text.length)).toBeUndefined()
		expect(locateAutolink('<https://a>', 0, 10)).toBeUndefined()
	})
})

describe('locateHTMLTag', () => {
	it.each([
		'<a>',
		'<b2/>',
		'<a-b />',
		'<a b=c _d:.-="x>" e=\'"\' f>',
		'<a\nb = \n"c"\n/>',
		'</a>',
		'</a \n>',
		'<!-->',
		'<!--->',
		'<!-- a -- > -->',
		'<?a >?>',
		'<!DOCTYPE html>',
		'<![CDATA[a]]b>]]>',
	])('locates the end of %j', (tag) => {
		expect(locateHTMLTag(`x${tag}y>`, 1, tag.length + 3)).toBe(tag.length + 1)
		expect(locateHTMLTag(tag, 0, tag.length - 1)).toBeUndefined()
	})

	it.each([
		'<1a>',
		'< a>',
		'<a b="c"d>',
		'<a b=>',
		'<a b=c"d>',
		'<a "b">',
		'<a\n\nb>',
		'<a / >',
		'<a\u00a0b>',
		'</a b>',
		'<!-- a',
		'<?a>',
		'<!1>',
		'<![CDATA[a]>',
		'<',
	])('locates nothing at %j', (text) => {
		expect(locateHTMLTag(text, 0, text.length)).toBeUndefined()
	})

	it('records a missing terminator and reads no text for one that is recorded', () => {
		const missing = new Set<string>()
		expect(locateHTMLTag('<!-- a', 0, 6, missing)).toBeUndefined()
		expect([...missing]).toEqual(['-->'])
		expect(locateHTMLTag('<!-- a -->', 0, 10, missing)).toBeUndefined()
	})
})

describe('extractHTMLCondition', () => {
	it.each([
		['<pre>', 'literal'],
		['<SCRIPT src="a">b', 'literal'],
		['<style', 'literal'],
		['<textarea\tb', 'literal'],
		['<!--', 'comment'],
		['<!-->a', 'comment'],
		['<?a', 'instruction'],
		['<!a', 'declaration'],
		['<!DOCTYPE html>', 'declaration'],
		['<![CDATA[', 'cdata'],
		['<div', 'block'],
		['</DIV>a', 'block'],
		['<hr/>a', 'block'],
		['<h1 a', 'block'],
		['   <td\t', 'block'],
		['<b>', 'complete'],
		['</b >\t ', 'complete'],
		['<a-b c="d>" e/>', 'complete'],
		['<div-a>', 'complete'],
		['</pre>', 'complete'],
	])('returns the condition %j starts', (line, condition) => {
		expect(extractHTMLCondition(line)).toBe(condition)
	})

	it.each([
		'',
		'a <div>',
		'    <div>',
		'\t<div>',
		'<',
		'< div>',
		'<div-a',
		'<div/',
		'<div_>',
		'<divs',
		'<pre/>',
		'<pre-a',
		'<pre_>',
		'<b> a',
		'<b',
		'<b c=>',
		'</b c>',
		'<!1>',
		'<![cdata[a]]>',
		'<https://a.example>',
		'\\<div>',
	])('returns nothing for %j', (line) => {
		expect(extractHTMLCondition(line)).toBeUndefined()
	})

	it('reads every listed name in any letter case', () => {
		const names =
			'address article aside base basefont blockquote body caption center col colgroup dd details dialog dir div dl dt fieldset figcaption figure footer form frame frameset h1 h2 h3 h4 h5 h6 head header hr html iframe legend li link main menu menuitem nav noframes ol optgroup option p param search section summary table tbody td tfoot th thead title tr track ul'
		expect(HTML_BLOCK_NAMES).toEqual(names.split(' '))
		for (const name of names.split(' '))
			for (const line of [`<${name}`, `</${name.toUpperCase()}/>`])
				expect([line, extractHTMLCondition(line)]).toEqual([line, 'block'])
		for (const name of HTML_LITERAL_NAMES)
			expect([name, extractHTMLCondition(`<${name.toUpperCase()} `)]).toEqual([name, 'literal'])
	})
})

describe('matchesHTMLClose', () => {
	it.each([
		['literal', 'a</PRE>b', '</pre >'],
		['literal', '</script>', '</b>'],
		['literal', '</style>', '<style>'],
		['literal', '</textarea>', ''],
		['comment', 'a-->b', '-- >'],
		['instruction', 'a?>b', '>'],
		['declaration', 'a>b', 'a'],
		['cdata', 'a]]>b', ']>'],
		['block', ' \t', '</div>'],
		['block', '', '\u00a0'],
		['complete', '', '</b>'],
	] as const)('ends the condition %s at %j and not at %j', (condition, end, line) => {
		expect(matchesHTMLClose(end, condition)).toBe(true)
		expect(matchesHTMLClose(line, condition)).toBe(false)
	})
})

describe('collectBacktickRuns', () => {
	it('maps each run length to the start of its last whole run in the window', () => {
		expect([...collectBacktickRuns('`a``b`c```', 0, 10)]).toEqual([
			[1, 5],
			[2, 2],
			[3, 7],
		])
		expect([...collectBacktickRuns('```a``', 1, 5)]).toEqual([])
	})
})

describe('collectInlineBounds', () => {
	it('ends no label inside an image title, an autolink, a code span, or a raw tag', () => {
		for (const [text, starts] of [
			['[![a](i "]")](u)', [1, 0]],
			['[a <https://b/]> c](u)', [3]],
			['[a `]` c](u)', [0]],
			['[a <b c="]"> d](u)', [0]],
		] as const)
			expect([...collectInlineBounds(text, 0, text.length).links.keys()]).toEqual(starts)
	})

	it('records code spans and raw tags by their start', () => {
		const text = '`a` <b> \\`c` \\<d>'
		const bounds = collectInlineBounds(text, 0, text.length)
		expect([...bounds.codes]).toEqual([[0, { value: 'a', end: 3 }]])
		expect([...bounds.tags]).toEqual([[4, 7]])
	})

	it('makes no link of a label that holds a link', () => {
		const text = '[a [b](c) d](e) [f](g)'
		expect([...collectInlineBounds(text, 0, text.length).links.keys()]).toEqual([3, 16])
	})

	it('keeps an image whose text holds a link and refuses the link around it', () => {
		const text = '[![a [b](c)](d)](e)'
		expect([...collectInlineBounds(text, 0, text.length).links.keys()]).toEqual([5, 1])
	})

	it('resolves the full, collapsed, and shortcut forms and falls back from none of them', () => {
		const definitions = new Map([['b', { href: '/b', title: 'B' }]])
		const text = '[a][b] [B][] [b] ![b] [b](/x y) [b][a] [b] [ ][b]'
		const links = collectInlineBounds(text, 0, text.length, definitions).links
		expect([...links].map(([start, link]) => [start, text.slice(start, link.end)])).toEqual([
			[0, '[a][b]'],
			[7, '[B][]'],
			[13, '[b]'],
			[17, '![b]'],
			[22, '[b]'],
			[39, '[b]'],
			[43, '[ ][b]'],
		])
		expect(links.get(0)).toEqual({ href: '/b', title: 'B', close: 2, end: 6 })
	})
})

describe('collectInlineBounds — cost', () => {
	it.each(['[', '[a](', '[a](<', '[a](b "', '<!-- ', '<a b="', '[[a](b)', '\\``', '[a][b'])(
		'reads repeated %j at a cost that grows with the length',
		(part) => {
			const definitions = new Map([['a', { href: '/a' }]])
			expect(
				measureCostRatio(
					(length) => part.repeat(Math.ceil(length / part.length)),
					(text) => collectInlineBounds(text, 0, text.length, definitions),
				),
			).toBeLessThan(COST_RATIO_LIMIT)
		},
	)

	it('reads repeated definitions at a cost that grows with the length', () => {
		expect(
			measureCostRatio((length) => '[a]: /b "c"\n'.repeat(Math.ceil(length / 12)), parseMarkdown),
		).toBeLessThan(COST_RATIO_LIMIT)
	})

	it.each(['*a ', '*a _b ', '**a* ', 'a* '])(
		'scans a repeated %j at a cost that grows with the length',
		(part) => {
			expect(
				measureCostRatio(
					(length) => part.repeat(Math.ceil(length / part.length)),
					(text) => scanInline(text, 0, text.length),
				),
			).toBeLessThan(COST_RATIO_LIMIT)
		},
	)
})

describe('scanMarkdownInline — bounds', () => {
	it('computes the bounds of its window when it receives none', () => {
		const source: MarkdownSource = { text: 'a `x`', segments: [] }
		expect(scanMarkdownInline(source, 2, 5, undefined, 0)).toEqual({
			node: { element: 'code', value: 'x' },
			end: 5,
		})
		expect(collectEmphasisBounds('*a [b*](c)*', 0, 11).get(0)?.close).toBe(10)
		expect(collectEmphasisBounds('*a <b c="*">*', 0, 13).get(0)?.close).toBe(12)
	})

	it('pairs tilde runs of one length and leaves a run of three', () => {
		expect(collectEmphasisBounds('~a ~~b~~ c~', 0, 11)).toEqual(
			new Map([
				[0, { strong: false, open: 1, close: 10, end: 11 }],
				[3, { strong: true, open: 5, close: 6, end: 8 }],
			]),
		)
		expect(collectEmphasisBounds('~~~a~~~', 0, 7).size).toBe(0)
		expect(locateEmphasis('~a~', 0, 3)).toBeUndefined()
	})

	it('reads a run that ends in two spaces before a line break as a hard break', () => {
		const rows = ['  \nb', '\t  \nb', '  \t\nb', ' \nb', '  b'].map(
			(text) => scanMarkdownInline({ text, segments: [] }, 0, text.length, undefined, 0)?.end,
		)
		expect(rows).toEqual([3, 4, undefined, undefined, undefined])
	})

	it('pairs emphasis from the bounds it receives', () => {
		const text = '*a [b*][r]*'
		const bounds = collectInlineBounds(text, 0, 11, new Map([['r', { href: '/r' }]]))
		const source: MarkdownSource = { text, segments: [] }
		expect(scanMarkdownInline(source, 0, 11, undefined, 0, undefined, bounds)?.end).toBe(11)
	})
})

describe('task item helpers', () => {
	const paragraph: BlockNode = {
		element: 'paragraph',
		children: [{ element: 'text', value: 'a' }],
	}

	it('extracts a marker and the start of its content', () => {
		expect(extractTaskMarker('[ ]\n a')).toEqual({ checked: false, end: 5 })
		expect(extractTaskMarker('[X] a')).toEqual({ checked: true, end: 4 })
		expect(extractTaskMarker('[x] \u00a0a')).toEqual({ checked: true, end: 4 })
		for (const text of ['[x]', '[x] ', '[x]a', ' [x] a', '[\n] a', '[x]\u00a0a'])
			expect(extractTaskMarker(text)).toBeUndefined()
	})

	it('determines a task item by its state and its first block', () => {
		expect(matchesTaskItem({ element: 'entry', checked: false, children: [paragraph] })).toBe(true)
		expect(matchesTaskItem({ element: 'entry', children: [paragraph] })).toBe(false)
		expect(matchesTaskItem({ element: 'entry', checked: true, children: [] })).toBe(false)
		expect(
			matchesTaskItem({
				element: 'entry',
				checked: true,
				children: [{ element: 'rule' }, paragraph],
			}),
		).toBe(false)
		expect(
			matchesTaskItem({
				element: 'entry',
				checked: true,
				children: [{ element: 'paragraph', children: [] }],
			}),
		).toBe(false)
	})

	it.each([
		['<input type=checkbox> a', false],
		[' <!-- b --><input type=CHECKBOX checked> a', true],
		['<p><input type=checkbox checked> a</p><p>b</p>', true],
		['<label><input type=checkbox checked></label><p>a</p>', true],
		['<input type=checkbox checked><p>a</p>', true],
		['<p><input type=checkbox checked></p><p>a</p>', undefined],
		['a <input type=checkbox checked>', undefined],
		['<b><input type=checkbox checked></b> a', undefined],
		['<input type=radio checked> a', undefined],
		['<input checked> a', undefined],
		['', undefined],
		['<br><input type=checkbox checked>a', true],
	])('extracts the state of the box of %j', (source, checked) => {
		const items = [...walkMarkdownNodes(projectHTML(`<ul><li>${source}</li></ul>`))]
		expect(
			items.map((node) => Reflect.get(node, 'checked')).find((held) => held !== undefined),
		).toBe(checked)
	})

	it('extracts the checkbox of the first block and the blocks without it', () => {
		const box = '<input type="checkbox" checked disabled>'
		const rule: BlockNode = { element: 'rule' }
		expect(extractCheckbox([{ element: 'html', value: box }, rule])).toEqual([true, [rule]])
		expect(
			extractCheckbox([
				{ element: 'paragraph', children: [{ element: 'tag', value: box }, buildText(' a')] },
			]),
		).toEqual([true, [{ element: 'paragraph', children: [buildText('a')] }]])
		expect(extractCheckbox([rule, { element: 'html', value: box }])).toBeUndefined()
		expect(extractCheckbox([{ element: 'html', value: '<br>' }])).toBeUndefined()
		expect(extractCheckbox([])).toBeUndefined()
	})

	it('writes no box and no marker for an item that opens with no paragraph', () => {
		const list: BlockNode = {
			element: 'list',
			ordered: false,
			start: 1,
			items: [{ element: 'entry', checked: true, children: [{ element: 'rule' }] }],
		}
		expect(renderMarkdown(list)).toBe('- ___')
		expect(JSON.stringify(markdownToHTML(list))).not.toContain('input')
	})

	it('keeps the state of an item whose content a rewrite changes', () => {
		const [document] = rewriteMarkdownDocument(parseMarkdown('- [x] a\n- b'), (node) =>
			node.element === 'text' ? { ...node, value: `${node.value}c` } : node,
		)
		expect(renderMarkdown(document)).toBe('- [x] ac\n- bc')
	})
})

describe('matchesMarkerEdge', () => {
	const text: InlineNode = { element: 'text', value: 'late.' }
	const code: InlineNode = { element: 'code', value: 'late' }

	it('reads the end or the start of a struck run', () => {
		expect(matchesMarkerEdge({ element: 'strike', children: [text] }, true)).toBe(true)
		expect(matchesMarkerEdge({ element: 'strike', children: [text] }, false)).toBe(false)
		expect(matchesMarkerEdge({ element: 'strike', children: [code, text] }, false)).toBe(true)
	})

	it('reads the end or the start of an emphasis', () => {
		const strike: InlineNode = { element: 'strike', children: [text] }
		const link: InlineNode = { element: 'link', href: '/x', children: [text] }
		const inner: InlineNode = { element: 'emphasis', strong: true, children: [text, link] }
		const outer: InlineNode = { element: 'emphasis', strong: false, children: [strike, inner] }
		expect(matchesMarkerEdge(outer, false)).toBe(true)
		expect(matchesMarkerEdge(outer, true)).toBe(true)
		expect(matchesMarkerEdge(inner, false)).toBe(false)
		const letter: InlineNode = { element: 'text', value: 'a' }
		const run: InlineNode = { element: 'emphasis', strong: true, children: [letter] }
		expect(matchesMarkerEdge(run, false)).toBe(false)
		expect(matchesMarkerEdge({ ...run, children: [letter, code] }, false)).toBe(true)
	})

	it('refuses another node, an empty run, and a missing node', () => {
		expect(matchesMarkerEdge(code, true)).toBe(false)
		expect(matchesMarkerEdge({ element: 'strike', children: [] }, true)).toBe(false)
		expect(matchesMarkerEdge({ element: 'emphasis', strong: true, children: [] }, true)).toBe(false)
		expect(matchesMarkerEdge(undefined, true)).toBe(false)
	})
})

describe('scanEmphasis', () => {
	it('reads single * / _ as non-strong emphasis', () => {
		const em = scanEmphasis('*x*', 0, 3)
		expect(em?.node.strong).toBe(false)
		expect(em?.end).toBe(3)
		const under = scanEmphasis('_x_', 0, 3)
		expect(under?.node.strong).toBe(false)
	})

	it('reads doubled markers as strong emphasis', () => {
		const strong = scanEmphasis('**x**', 0, 5)
		expect(strong?.node.strong).toBe(true)
		expect(strong?.end).toBe(5)
	})

	it('rejects a space-flanked opener', () => {
		expect(scanEmphasis('* x*', 0, 4)).toBeUndefined()
	})

	it('returns undefined for an unterminated marker', () => {
		expect(scanEmphasis('*open', 0, 5)).toBeUndefined()
	})

	it('skips over a code span while scanning for the closer', () => {
		const em = scanEmphasis('*a`*`b*', 0, 7)
		expect(em?.node).toBeDefined()
	})
})

describe('locateEmphasis', () => {
	it('locates the content and consumed syntax boundaries', () => {
		expect(locateEmphasis('**text**', 0, 8)).toEqual({
			strong: true,
			open: 2,
			close: 6,
			end: 8,
		})
	})
})

describe('scanInline', () => {
	it('emits literal text for an unmatched construct', () => {
		expect(scanInline('a*b', 0, 3)).toEqual([{ element: 'text', value: 'a*b' }])
	})

	it('flushes the pending text run when a real construct interrupts it', () => {
		expect(scanInline('a`c`', 0, 4)).toEqual([
			{ element: 'text', value: 'a' },
			{ element: 'code', value: 'c' },
		])
	})

	it('parses basic emphasis and strong constructs', () => {
		expect(scanInline('*a*', 0, 3)).toEqual([
			{ element: 'emphasis', strong: false, children: [{ element: 'text', value: 'a' }] },
		])
		expect(scanInline('**a**', 0, 5)).toEqual([
			{ element: 'emphasis', strong: true, children: [{ element: 'text', value: 'a' }] },
		])
	})

	it('parses a link into a link node', () => {
		expect(scanInline('[a](b)', 0, 6)).toEqual([
			{ element: 'link', href: 'b', children: [{ element: 'text', value: 'a' }] },
		])
	})

	it('resolves escapable backslash sequences within plain text runs', () => {
		expect(scanInline('a\\*b', 0, 4)).toEqual([{ element: 'text', value: 'a*b' }])
	})

	it('returns a single literal text node covering the window at depth >= MAX_DEPTH without scanning markup', () => {
		const source = '*a*'
		expect(scanInline(source, 0, 3, MAX_DEPTH)).toEqual([{ element: 'text', value: '*a*' }])
		expect(scanInline(source, 0, 3, MAX_DEPTH + 5)).toEqual([{ element: 'text', value: '*a*' }])
	})

	it('returns no nodes for an empty window at depth >= MAX_DEPTH', () => {
		expect(scanInline('abc', 1, 1, MAX_DEPTH)).toEqual([])
	})

	it('scans a pathologically deep nested-emphasis/link source without throwing', () => {
		const source = buildDeepEmphasisInput(10000)
		expect(() => scanInline(source, 0, source.length)).not.toThrow()
	})
})

describe('scanInlineSource', () => {
	it('records nested inline nodes against offset-bearing fragments', () => {
		const source = splitLines('before **bold** after')[0]
		if (source === undefined) throw new Error('expected inline source')
		const spans = new Map<MarkdownNode, MarkdownSpan>()
		const nodes = scanInlineSource(source, 7, 15, spans)
		const emphasis = assertEmphasisNode(nodes[0])
		const child = emphasis.children[0]
		if (child === undefined) throw new Error('expected emphasis text')
		expect(spans.get(emphasis)).toEqual({ start: 7, end: 15 })
		expect(spans.get(child)).toEqual({ start: 9, end: 13 })
	})
})

// The inline phase's offset-bearing entry point. `scanInlineSource` runs the same scan
// `parseInline` composes and records each emitted node into a caller-owned recorder, so a
// caller writing its own block phase over `splitLines` output keeps original coordinates.
describe('scanInlineSource — coordinates inside one line', () => {
	it('records each emitted node against the original coordinates of the scanned line', () => {
		const [line] = splitLines('> a *b*')
		const spans = new Map<MarkdownNode, MarkdownSpan>()
		const nodes = line === undefined ? [] : scanInlineSource(line, 2, line.text.length, spans, 0)
		const [text, emphasis] = nodes
		expect(text === undefined ? undefined : spans.get(text)).toEqual({ start: 2, end: 4 })
		expect(emphasis === undefined ? undefined : spans.get(emphasis)).toEqual({ start: 4, end: 7 })
	})
})

describe('collectTable', () => {
	it('collects a table slice, returning the node and the index after it', () => {
		const lines = splitLines('| a | b |\n| - | - |\n| 1 | 2 |\nafter')
		const { node, next } = collectTable(lines, 0)
		expect(node.element).toBe('table')
		expect(node.header.map(inlineText)).toEqual(['a', 'b'])
		expect(next).toBe(3)
	})

	it('collects a header-only table with no body rows', () => {
		const lines = splitLines('| a |\n| - |')
		const { node, next } = collectTable(lines, 0)
		expect(node.rows).toEqual([])
		expect(next).toBe(2)
	})

	it('pads a short delimiter row with null when called directly', () => {
		const lines = splitLines('| a | b |\n| :- |')
		const { node } = collectTable(lines, 0)
		expect(node.align).toEqual(['left', null])
	})

	it('queues only the cells that hold text', () => {
		const lines = splitLines(`${'|a'.repeat(64)}|\n${'|-'.repeat(64)}|\n|b| |\n${'|\n'.repeat(64)}`)
		const tasks = new Map<InlineNode[], MarkdownSource>()
		const { node } = collectTable(lines, 0, undefined, undefined, tasks)
		expect(node.rows).toHaveLength(65)
		expect(node.rows.every((row) => row.length === 64)).toBe(true)
		expect(tasks.size).toBe(65)
	})
})

describe('collectList', () => {
	it('collects a list slice, returning the node and the index after it', () => {
		const lines = splitLines('- one\n- two\nafter')
		const { node, next } = collectList(lines, 0, 0)
		expect(node.element).toBe('list')
		expect(node.items).toHaveLength(2)
		expect(next).toBe(3)
	})

	it('collects an ordered list slice starting mid-array', () => {
		const lines = splitLines('plain\n3. three\n4. four')
		const { node, next } = collectList(lines, 1, 0)
		expect(node.ordered).toBe(true)
		expect(node.start).toBe(3)
		expect(next).toBe(3)
	})

	it('preserves mixed markers and residual source when a mid-array chain reaches the cap', () => {
		const lines = splitLines('plain\n- \n  3. \n     - leaf')
		const { node, next } = collectList(lines, 1, MAX_DEPTH - 2)

		expect(next).toBe(lines.length)
		expect(node).toEqual({
			element: 'list',
			ordered: false,
			start: 1,
			items: [
				{
					element: 'entry',
					children: [
						{
							element: 'list',
							ordered: true,
							start: 3,
							items: [
								{
									element: 'entry',
									children: [
										{
											element: 'paragraph',
											children: [{ element: 'text', value: '\n- leaf' }],
										},
									],
								},
							],
						},
					],
				},
			],
		})
	})

	it('keeps every residual character of a tab-indented list chain past the cap', () => {
		const { node } = collectList(splitLines('- \n  - \n\t- \n\t  - leaf'), 0, MAX_DEPTH - 2)
		const [leaf, depth] = readListChain(node)
		expect(depth).toBe(2)
		expect(leaf).toEqual({
			element: 'paragraph',
			children: [{ element: 'text', value: '\n- \n  - leaf' }],
		})
	})

	it('records the span of each list and item of a capped chain from its own marker', () => {
		const source = '- \n  - \n    - leaf'
		const spans = new Map<MarkdownNode, MarkdownSpan>()
		const { node } = collectList(splitLines(source), 0, MAX_DEPTH - 2, spans)
		const inner = assertListNode(node.items[0]?.children[0])
		const regions = [node, node.items[0], inner, inner.items[0]].map((item) =>
			item === undefined ? undefined : spans.get(item),
		)
		expect(regions).toEqual([
			{ start: 0, end: source.length },
			{ start: 0, end: source.length },
			{ start: 5, end: source.length },
			{ start: 5, end: source.length },
		])
	})
})

describe('markdownToHTML', () => {
	it('projects raw text and destinations without escaping or sanitizing', () => {
		expect(
			markdownToHTML({
				element: 'link',
				href: 'javascript:alert(1)&x="<',
				children: [{ element: 'text', value: `literal & < > " '` }],
			}),
		).toEqual({
			category: 'document',
			children: [
				{
					category: 'element',
					name: 'a',
					attributes: [{ name: 'href', value: 'javascript:alert(1)&x="<' }],
					children: [{ category: 'text', value: `literal & < > " '` }],
				},
			],
		})
	})

	it('wraps a bare text node in an HTML document', () => {
		expect(markdownToHTML({ element: 'text', value: 'bare' })).toEqual({
			category: 'document',
			children: [{ category: 'text', value: 'bare' }],
		})
	})

	it.each([
		{ name: 'a quote past the cap', levels: 70, block: 'Harbor *lights*', text: 'Harbor lights' },
		{ name: 'a code block at the cap', levels: 63, block: '```\na * b\n```', text: 'a * b' },
		{
			name: 'a table at the cap',
			levels: 62,
			block: '| a | b |\n| - | - |\n| 1 | 2 |',
			text: 'ab12',
		},
	])('keeps the words of $name', ({ levels, block, text }) => {
		const html = renderHTML(markdownToHTML(buildQuoteChain(firstBlock(block), levels)))
		const depth = Math.min(levels, MAX_DEPTH - 1)
		expect(html).toBe(`${'<blockquote>'.repeat(depth)}${text}${'</blockquote>'.repeat(depth)}`)
	})

	it('projects nothing for a wordless node at the cap', () => {
		const html = renderHTML(markdownToHTML(buildQuoteChain({ element: 'rule' }, MAX_DEPTH)))
		const depth = MAX_DEPTH - 1
		expect(html).toBe('<blockquote>'.repeat(depth) + '</blockquote>'.repeat(depth))
	})
})

describe('renderMarkdown — canonical forms', () => {
	it('preserves following links across wide inline siblings', () => {
		// Base: cc01cc6:src/core/helpers.ts:1890.
		const children = Array.from({ length: 10_000 }).flatMap((): InlineNode[] => [
			{ element: 'text', value: '!' },
			{ element: 'link', href: '/x', children: [{ element: 'text', value: 'x' }] },
		])
		expect(renderMarkdown({ element: 'paragraph', children })).toBe('\\![x](/x)'.repeat(10_000))
	})

	it('normalizes underscore emphasis to asterisks', () => {
		expect(renderMarkdown(parseMarkdown('_em_'))).toBe('*em*')
		expect(renderMarkdown(parseMarkdown('__strong__'))).toBe('**strong**')
	})

	it('renders list markers as - and N.', () => {
		expect(renderMarkdown(parseMarkdown('- a\n- b'))).toBe('- a\n- b')
		expect(renderMarkdown(parseMarkdown('2. a\n3. b'))).toBe('2. a\n3. b')
	})

	it('renders a thematic break as ---', () => {
		expect(renderMarkdown(parseMarkdown('***'))).toBe('---')
	})

	it('renders a fenced code block with a backtick fence', () => {
		expect(renderMarkdown(parseMarkdown('```ts\nconst x = 1\n```'))).toBe('```ts\nconst x = 1\n```')
	})

	it('renders an ATX heading with # repeated per level', () => {
		expect(renderMarkdown(parseMarkdown('### Title'))).toBe('### Title')
	})

	it('renders a blockquote with > -prefixed lines', () => {
		expect(renderMarkdown(parseMarkdown('> hi'))).toBe('> hi')
	})

	it('renders a table alignment row with :---/---:/:---: delimiters', () => {
		const markdown = renderMarkdown(
			parseMarkdown('| l | c | r |\n| :- | :-: | -: |\n| 1 | 2 | 3 |'),
		)
		expect(markdown).toContain('| :--- | :---: | ---: |')
	})

	it('renders a link as [text](href) with the raw href', () => {
		expect(renderMarkdown(parseMarkdown('[a](https://x.dev)'))).toBe('[a](https://x.dev)')
	})

	it('renders an image as ![alt](src)', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{
							element: 'image',
							src: 'x.png',
							children: [{ element: 'text', value: 'alt' }],
						},
					],
				},
			],
		}
		expect(renderMarkdown(document)).toBe('![alt](x.png)')
	})

	it('renders a hard break as exactly two spaces followed by a newline', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{ element: 'text', value: 'first' },
						{ element: 'break' },
						{ element: 'text', value: 'second' },
					],
				},
			],
		}
		expect(renderMarkdown(document)).toBe('first  \nsecond')
	})

	it('escapes image destinations exactly like link destinations', () => {
		const link: MarkdownDocument = {
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{
							element: 'link',
							href: 'a\\b(c)',
							children: [{ element: 'text', value: 'alt' }],
						},
					],
				},
			],
		}
		const image: MarkdownDocument = {
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{
							element: 'image',
							src: 'a\\b(c)',
							children: [{ element: 'text', value: 'alt' }],
						},
					],
				},
			],
		}
		expect(renderMarkdown(image)).toBe(`!${renderMarkdown(link)}`)
	})

	it('backslash-escapes text specials that would otherwise re-parse as markup', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: '*[x]*' }] }],
		}
		const rendered = renderMarkdown(document)
		expect(rendered).toBe('\\*\\[x\\]\\*')
		expect(parseMarkdown(rendered)).toEqual(document)
	})
})

describe('renderLinkResource', () => {
	it('writes an address bare or in angle brackets', () => {
		expect(renderLinkResource({ href: '/a_(b)\\`c' })).toBe('/a_\\(b\\)\\\\\\`c')
		expect(renderLinkResource({ href: 'a <b>\\`\n' })).toBe('<a \\<b\\>\\\\\\`&#10;>')
		expect(renderLinkResource({ href: '<a>' })).toBe('<\\<a\\>>')
		expect(renderLinkResource({ href: 'a?b&lt;&c' })).toBe('a?b\\&lt;&c')
		expect(renderLinkResource({ href: '' })).toBe('')
	})

	it('writes a title in double quotes', () => {
		expect(renderLinkResource({ href: 'a', title: '"b" \\ ` &lt; \'(\n\r' })).toBe(
			'a "\\"b\\" \\\\ \\` \\&lt; \'(&#10;&#13;"',
		)
		expect(renderLinkResource({ href: '', title: 'b' })).toBe('<> "b"')
	})
})

describe('renderMarkdown — links and definitions', () => {
	it.each([...LINK_CASES, ...PLAIN_CASES])('round-trips $input', ({ input }) => {
		const document = parseMarkdown(input)
		expect(parseMarkdown(renderMarkdown(document))).toEqual(document)
	})

	it('round-trips a title that holds quotes, a backslash, a reference, and a line break', () => {
		const resource = { href: 'a b', title: '"a" \'b\' (c) \\ ` &lt; <d> \n\n e' }
		const children = [{ element: 'text', value: 'x' }] as const
		const document: MarkdownDocument = {
			element: 'document',
			children: [
				{ element: 'definition', label: 'y', ...resource },
				{
					element: 'paragraph',
					children: [
						{ element: 'link', ...resource, children },
						{ element: 'text', value: ' ' },
						{ element: 'image', src: resource.href, title: resource.title, children },
					],
				},
			],
		}
		expect(parseMarkdown(renderMarkdown(document))).toEqual(document)
	})

	it('writes a definition back to a line that parses to the same node', () => {
		const document = parseMarkdown('[a \\] b]:\n<c d>\n"e"\n[f]: <>')
		expect(renderMarkdown(document)).toBe('[a \\] b]: <c d> "e"\n\n[f]: <>')
		expect(parseMarkdown(renderMarkdown(document))).toEqual(document)
		expect(flattenText(document)).toBe('')
	})

	it('folds and rewrites a definition and keeps the title of a rebuilt link', () => {
		const document = parseMarkdown('[a]: /b\n\n[c](/d "e")')
		expect(foldMarkdownTree(document, countHandlers)).toBe(5)
		const [rewritten] = rewriteMarkdownDocument(document, (node) =>
			node.element === 'definition' ? { ...node, href: '/c' } : rewrite(node),
		)
		expect(renderMarkdown(rewritten)).toBe('[a]: /c\n\n[X](/d "e")')
	})

	it('keeps a backtick in a title apart from a code span in the next cell', () => {
		const document = parseMarkdown('| a | b |\n| - | - |\n| [m](/n "x \\` y") | `c` |')
		expect(document.children[0]).toMatchObject({
			rows: [[[{ element: 'link', title: 'x ` y' }], [{ element: 'code', value: 'c' }]]],
		})
		expect(parseMarkdown(renderMarkdown(document))).toEqual(document)
	})

	it.each([
		`${'> '.repeat(MAX_DEPTH - 1)}[x]: /b "c"`,
		'\\<![CDATA[x](y)](z) `]]>`',
		'1\\.',
		'1\\)\tb',
		'\\-\tb',
		'\\+\tb',
		'\\+\nb',
		'1\\.\nb',
		`${'- '.repeat(MAX_DEPTH / 2)}[x]: /b "c"`,
		`${'> '.repeat(MAX_DEPTH - 2)}- [x]: /b`,
		'\\-- -',
		'\\--\t-',
		'a \\| b\n-|-',
		'a \\| b\n:-|-',
		'a \\| b\n\\|-|-',
		'a \\| b  \n- | -',
		'| a |\n| - |\n| \\|- |',
		'| a |\n| - |\n| *b*\\|-|',
	])('reads back %j to the same tree', (input) => {
		const document = parseMarkdown(input)
		expect(parseMarkdown(renderMarkdown(document))).toEqual(document)
	})

	it('writes the words of a capped node before each definition it holds', () => {
		const entry: BlockNode = {
			element: 'list',
			ordered: false,
			start: 1,
			items: [
				{
					element: 'entry',
					children: [
						{ element: 'definition', label: 'x', href: '/b' },
						{ element: 'paragraph', children: [{ element: 'text', value: '*c*' }] },
						{ element: 'definition', label: 'y', href: '/d', title: 'e' },
					],
				},
			],
		}
		const document: MarkdownDocument = {
			element: 'document',
			children: [buildListChain(entry, MAX_DEPTH / 2 - 1)],
		}
		expect(renderMarkdown(document)).toBe(
			`${'- * '.repeat(MAX_DEPTH / 4)}\\*c\\*\n\n${' '.repeat(MAX_DEPTH)}[x]: /b\n\n${' '.repeat(MAX_DEPTH)}[y]: /d "e"`,
		)
	})

	it('escapes an angle bracket that ends the words of a capped node', () => {
		const document = parseMarkdown(`${'> '.repeat(MAX_DEPTH - 2)}\\<*https://a.example*>`)
		expect(flattenText(parseMarkdown(renderMarkdown(document)))).toBe(flattenText(document))
	})

	it('escapes the first character of a table delimiter line', () => {
		expect(escapeMarkdownText('a | b\n:-|-', false)).toBe('a | b\n\\:-|-')
		expect(escapeMarkdownText('|-|', false)).toBe('\\|-|')
		expect(escapeMarkdownText(':', false)).toBe(':')
	})

	it('writes a definition that stands at the depth cap', () => {
		const rendered = renderMarkdown(parseMarkdown(`${'> '.repeat(MAX_DEPTH - 1)}[x]: /b "c"`))
		expect(rendered).toBe(`${'> '.repeat(MAX_DEPTH - 1)}[x]: /b "c"`)
	})

	it('escapes an angle bracket and a character reference in text', () => {
		expect(escapeMarkdownText('<b> a < b <', false)).toBe('\\<b> a < b <')
		expect(escapeMarkdownText('&lt; & &unknown &#35;', false)).toBe('\\&lt; & &unknown \\&#35;')
		for (const value of ['<https://a.example>', '<b c="*">', '&amp;', '<!-- a'])
			expect(parseMarkdown(escapeMarkdownText(value, false)).children).toEqual([
				{ element: 'paragraph', children: [{ element: 'text', value }] },
			])
	})
})

describe('renderMarkdown — round-trip (parse ∘ render = identity)', () => {
	const composite = [
		'# Title',
		'',
		'An intro with **bold**, _italic_, `code`, and a [link](./guide.md).',
		'prose with \\![not an image](x) stays text',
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

	it('round-trips a rich combined document (parse(render(doc)) deep-equals doc)', () => {
		const document = parseMarkdown(composite)
		expect(parseMarkdown(renderMarkdown(document))).toEqual(document)
	})

	it.for(MARKDOWN_FIXPOINT_CORPUS)(
		'alternates emphasis markers by nesting parity for $name',
		(entry) => {
			const document = parseMarkdown(entry.source)
			const rendered = renderMarkdown(document)

			expect(rendered).toBe(entry.rendered)
			expect(parseMarkdown(rendered)).toEqual(document)
		},
	)

	it('round-trips the **b *c***-shaped tail nesting without delimiter collision', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{
							element: 'emphasis',
							strong: true,
							children: [
								{ element: 'text', value: 'b ' },
								{
									element: 'emphasis',
									strong: false,
									children: [{ element: 'text', value: 'c' }],
								},
							],
						},
					],
				},
			],
		}
		const rendered = renderMarkdown(document)

		expect(rendered).toBe('**b _c_**')
		expect(parseMarkdown(rendered)).toEqual(document)
	})

	it('round-trips the exact triple-nested HTML emphasis projection', () => {
		const projected = projectHTML('<em>x <em>a <strong>c</strong> b</em> y</em>')
		const rendered = renderMarkdown(projected)

		expect(rendered).toBe('*x _a **c** b_ y*')
		expect(parseMarkdown(rendered)).toEqual(projected)
	})

	it.each([
		['~a~', '~~a~~'],
		['~~a ~b~ c~~', '~~a ~b~ c~~'],
		['*a ~b _c_~*', '*a ~~b _c_~~*'],
		['a \\~b\\~ 5~', 'a \\~b\\~ 5\\~'],
		['[a ~~b~~](/c)', '[a ~~b~~](/c)'],
		['b**c@d.example**', '&#98;**[c@d.example](mailto:c@d.example)**'],
		['see www\\.a.example', 'see www\\.a.example'],
		['a\\@b.example 5@6 http\\://a.example', 'a\\@b.example 5@6 http\\://a.example'],
		['[www.a.example](/c)', '[www.a.example](/c)'],
		['www.a.example/b_c', '[www.a.example/b\\_c](http://www.a.example/b_c)'],
		['"www.a.example" @a/b.c', '"www.a.example" @a/b.c'],
	])('writes %j as %j and reads an equal tree back', (source, rendered) => {
		expect(renderMarkdown(parseMarkdown(source))).toBe(rendered)
		expect(parseMarkdown(rendered)).toEqual(parseMarkdown(source))
	})

	it('escapes line-start dash and tilde runs that would become block syntax', () => {
		const dash = parseMarkdown('\\---')
		const tilde: MarkdownDocument = {
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: '~~~' }] }],
		}
		const stars: MarkdownDocument = {
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: '***' }] }],
		}

		expect(renderMarkdown(dash)).toBe('\\---')
		expect(parseMarkdown(renderMarkdown(dash))).toEqual(dash)
		expect(renderMarkdown(tilde)).toBe('\\~\\~\\~')
		expect(parseMarkdown(renderMarkdown(tilde))).toEqual(tilde)
		expect(renderMarkdown(stars)).toBe('\\*\\*\\*')
		expect(parseMarkdown(renderMarkdown(stars))).toEqual(stars)
	})

	it('keeps a table-first list item unambiguous', () => {
		const source = '- \n  | h |\n  | --- |\n  | x |'
		const document = parseMarkdown(source)
		const rendered = renderMarkdown(document)

		expect(rendered).toBe(source)
		expect(parseMarkdown(rendered)).toEqual(document)
	})

	it('round-trips awkward text carrying literal markup characters (* _ ` [ x ])', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [
				{ element: 'paragraph', children: [{ element: 'text', value: 'a * b _ c ` d [ e ] f' }] },
			],
		}
		expect(parseMarkdown(renderMarkdown(document))).toEqual(document)
	})

	it('round-trips images, hard breaks, and prose containing literal ![not an image]', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{ element: 'text', value: 'before ' },
						{
							element: 'image',
							src: 'a\\b(c).png',
							children: [
								{ element: 'text', value: 'an ' },
								{
									element: 'emphasis',
									strong: false,
									children: [{ element: 'text', value: 'important' }],
								},
								{ element: 'text', value: ' image' },
							],
						},
						{ element: 'break' },
						{ element: 'text', value: 'literal ![not an image]' },
					],
				},
			],
		}
		const rendered = renderMarkdown(document)
		expect(rendered).toContain('literal !\\[not an image\\]')
		expect(parseMarkdown(rendered)).toEqual(document)
		expect(renderMarkdown(parseMarkdown(rendered))).toBe(rendered)
	})

	it('escapes the image-adjacent bang in the exact parser-produced counterexample', () => {
		const source = 'prose with \\![not an image](x) stays text'
		const document = parseMarkdown(source)
		const rendered = renderMarkdown(document)
		expect(rendered).toBe(source)
		expect(parseMarkdown(rendered)).toEqual(document)
	})

	it('pins the bang adjacency matrix without unnecessary or double escaping', () => {
		const beforeImage: MarkdownDocument = {
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{ element: 'text', value: '!' },
						{
							element: 'image',
							src: 'x',
							children: [{ element: 'text', value: 'alt' }],
						},
					],
				},
			],
		}
		const atEnd: MarkdownDocument = {
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: '!' }] }],
		}
		const midText: MarkdownDocument = {
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{ element: 'text', value: 'mid!text' },
						{
							element: 'link',
							href: 'x',
							children: [{ element: 'text', value: 'link' }],
						},
					],
				},
			],
		}
		const escaped: MarkdownDocument = {
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{ element: 'text', value: '\\!' },
						{
							element: 'link',
							href: 'x',
							children: [{ element: 'text', value: 'link' }],
						},
					],
				},
			],
		}

		expect(renderMarkdown(beforeImage)).toBe('!![alt](x)')
		expect(parseMarkdown(renderMarkdown(beforeImage))).toEqual(beforeImage)
		expect(renderMarkdown(atEnd)).toBe('!')
		expect(parseMarkdown(renderMarkdown(atEnd))).toEqual(atEnd)
		expect(renderMarkdown(midText)).toBe('mid!text[link](x)')
		expect(parseMarkdown(renderMarkdown(midText))).toEqual(midText)
		expect(renderMarkdown(escaped)).toBe(`${'\\'.repeat(3)}![link](x)`)
		expect(parseMarkdown(renderMarkdown(escaped))).toEqual(escaped)
		expect(renderMarkdown(parseMarkdown(renderMarkdown(escaped)))).toBe(renderMarkdown(escaped))
	})

	it('round-trips a hand-built text-ending-bang directly before a link', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{ element: 'text', value: '!' },
						{
							element: 'link',
							href: 'x',
							children: [{ element: 'text', value: 'link' }],
						},
					],
				},
			],
		}
		const rendered = renderMarkdown(document)
		expect(rendered).toBe('\\![link](x)')
		expect(parseMarkdown(rendered)).toEqual(document)
	})

	it('round-trips a text line that starts with #, >, or 1. as literal text (not markup)', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [
				{ element: 'paragraph', children: [{ element: 'text', value: '# not a heading' }] },
				{ element: 'paragraph', children: [{ element: 'text', value: '> not a quote' }] },
				{ element: 'paragraph', children: [{ element: 'text', value: '1. not a list' }] },
			],
		}
		expect(parseMarkdown(renderMarkdown(document))).toEqual(document)
	})

	it('round-trips a table cell containing a literal pipe', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [
				{
					element: 'table',
					header: [[{ element: 'text', value: 'a|b' }]],
					rows: [[[{ element: 'text', value: 'c|d' }]]],
					align: [null],
				},
			],
		}
		expect(parseMarkdown(renderMarkdown(document))).toEqual(document)
	})

	it('round-trips an absent table alignment through parse, render, and parse', () => {
		const source = '| a |\n| --- |'
		const document = parseMarkdown(source)
		const table = assertTableNode(firstBlock(source))

		expect(table.align).toEqual([null])
		const rendered = renderMarkdown(document)
		expect(rendered).toBe('| a |\n| --- |')
		expect(parseMarkdown(rendered)).toEqual(document)
	})

	it('round-trips inline code containing backticks', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'code', value: 'a`b' }] }],
		}
		expect(parseMarkdown(renderMarkdown(document))).toEqual(document)
	})

	it('round-trips a single-space code span without growing on reparse', () => {
		const document = parseMarkdown('` `')
		expect(document).toEqual({
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'code', value: ' ' }] }],
		})
		const rendered = renderMarkdown(document)
		expect(parseMarkdown(rendered)).toEqual(document)
		expect(renderMarkdown(parseMarkdown(rendered))).toBe(rendered)
	})

	it('round-trips a multi-space code span without growing on reparse', () => {
		const document = parseMarkdown('`   `')
		expect(document).toEqual({
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'code', value: '   ' }] }],
		})
		const rendered = renderMarkdown(document)
		expect(parseMarkdown(rendered)).toEqual(document)
		expect(renderMarkdown(parseMarkdown(rendered))).toBe(rendered)
	})

	it('round-trips a heading whose inline text ends in a `#` run', () => {
		const document = parseMarkdown('# foo \\#')
		const heading = document.children[0]
		expect(heading?.element === 'heading' ? flattenText(heading) : undefined).toBe('foo #')
		const rendered = renderMarkdown(document)
		expect(parseMarkdown(rendered)).toEqual(document)
		expect(renderMarkdown(parseMarkdown(rendered))).toBe(rendered)
	})

	it('round-trips a heading whose inline text is a single `#`', () => {
		const document = parseMarkdown('## \\#')
		const heading = document.children[0]
		expect(heading?.element === 'heading' ? flattenText(heading) : undefined).toBe('#')
		const rendered = renderMarkdown(document)
		expect(parseMarkdown(rendered)).toEqual(document)
		expect(renderMarkdown(parseMarkdown(rendered))).toBe(rendered)
	})

	it('round-trips a heading whose inline text is a `#` run', () => {
		const document = parseMarkdown('## \\##')
		const heading = document.children[0]
		expect(heading?.element === 'heading' ? flattenText(heading) : undefined).toBe('##')
		const rendered = renderMarkdown(document)
		expect(parseMarkdown(rendered)).toEqual(document)
		expect(renderMarkdown(parseMarkdown(rendered))).toBe(rendered)
	})

	it('round-trips a heading with a word followed by a trailing `#` run', () => {
		const document = parseMarkdown('# a \\##')
		const heading = document.children[0]
		expect(heading?.element === 'heading' ? flattenText(heading) : undefined).toBe('a ##')
		const rendered = renderMarkdown(document)
		expect(parseMarkdown(rendered)).toEqual(document)
		expect(renderMarkdown(parseMarkdown(rendered))).toBe(rendered)
	})

	it('round-trips a link href containing an escaped closing paren', () => {
		const document = parseMarkdown('[x](a\\)b)')
		const paragraph = document.children[0]
		const link = paragraph?.element === 'paragraph' ? paragraph.children[0] : undefined
		expect(link?.element === 'link' ? link.href : undefined).toBe('a)b')
		const rendered = renderMarkdown(document)
		expect(parseMarkdown(rendered)).toEqual(document)
		expect(renderMarkdown(parseMarkdown(rendered))).toBe(rendered)
	})

	it('round-trips a link href containing an escaped opening paren', () => {
		const document = parseMarkdown('[x](a\\(b)')
		const paragraph = document.children[0]
		const link = paragraph?.element === 'paragraph' ? paragraph.children[0] : undefined
		expect(link?.element === 'link' ? link.href : undefined).toBe('a(b')
		const rendered = renderMarkdown(document)
		expect(parseMarkdown(rendered)).toEqual(document)
		expect(renderMarkdown(parseMarkdown(rendered))).toBe(rendered)
	})

	it('round-trips a link href containing a literal backslash', () => {
		const document = parseMarkdown('[x](a\\qb)')
		const paragraph = document.children[0]
		const link = paragraph?.element === 'paragraph' ? paragraph.children[0] : undefined
		expect(link?.element === 'link' ? link.href : undefined).toBe('a\\qb')
		const rendered = renderMarkdown(document)
		expect(parseMarkdown(rendered)).toEqual(document)
		expect(renderMarkdown(parseMarkdown(rendered))).toBe(rendered)
	})

	it('round-trips a link and an image address that holds a character reference as text', () => {
		const document = parseMarkdown('[x](a?b&amp;c=\\&lt;) ![y](\\&amp;)\n\n[z]\n\n[z]: \\&amp;d')
		expect(flattenText(document)).toBe('x yz')
		expect(document.children).toMatchObject([
			{ children: [{ href: 'a?b&c=&lt;' }, { value: ' ' }, { src: '&amp;' }] },
			{ children: [{ href: '&amp;d' }] },
			{ label: 'z', href: '&amp;d' },
		])
		const rendered = renderMarkdown(document)
		expect(rendered).toBe('[x](a?b&c=\\&lt;) ![y](\\&amp;)\n\n[z](\\&amp;d)\n\n[z]: \\&amp;d')
		expect(parseMarkdown(rendered)).toEqual(document)
	})

	it.each([
		{ name: 'plain words', lang: 'ts', meta: 'title="a  b" {1,3}' },
		{
			name: 'a backtick, an ampersand, and a backslash',
			lang: 'ts',
			meta: 'a`b & c\\*d &amp; e\\',
		},
		{ name: 'line endings', lang: 'ts', meta: 'a\nb\rc\n' },
		{ name: 'a language of tildes beside a backtick', lang: '~~~', meta: '`' },
		{ name: 'a language that holds a character reference', lang: '&lt;\\', meta: 'x' },
		{ name: 'white space other than a space or a tab', lang: '\u00a0a\u2028\n', meta: '\u2029b' },
	])('round-trips a fence whose info string holds $name', ({ lang, meta }) => {
		const fence: BlockNode = { element: 'fence', lang, meta, code: '```\n~~~~\nx' }
		const document: MarkdownDocument = {
			element: 'document',
			children: [
				fence,
				{ element: 'blockquote', children: [fence] },
				{
					element: 'list',
					ordered: false,
					start: 1,
					items: [{ element: 'entry', children: [fence] }],
				},
			],
		}
		const rendered = renderMarkdown(document)
		expect(parseMarkdown(rendered)).toEqual(document)
		expect(renderMarkdown(parseMarkdown(rendered))).toBe(rendered)
	})

	it('writes a tilde fence only for an info string that holds a backtick', () => {
		expect(renderMarkdown({ element: 'fence', lang: 'ts', meta: 'a b', code: 'x' })).toBe(
			'```ts a b\nx\n```',
		)
		expect(renderMarkdown({ element: 'fence', lang: 'ts', meta: '`', code: '~~~~' })).toBe(
			'~~~~~ts `\n~~~~\n~~~~~',
		)
		expect(renderMarkdown({ element: 'fence', lang: '~', meta: '`', code: 'x' })).toBe(
			'~~~ ~ `\nx\n~~~',
		)
	})

	it('keeps the words of a node at the cap as escaped text', () => {
		const leaf: ParagraphNode = {
			element: 'paragraph',
			children: [
				{ element: 'text', value: '*not emphasis* ' },
				{ element: 'emphasis', strong: false, children: [{ element: 'text', value: 'x' }] },
			],
		}
		expect(renderMarkdown(buildQuoteChain(leaf, 70))).toBe(
			`${'> '.repeat(MAX_DEPTH)}\\*not emphasis\\* x`,
		)
	})

	it('is idempotent (rendering an already-canonical document twice yields the same source)', () => {
		const once = renderMarkdown(parseMarkdown(composite))
		const twice = renderMarkdown(parseMarkdown(once))
		expect(once).toBe(twice)
	})

	it('renders an empty document to the empty string', () => {
		expect(renderMarkdown({ element: 'document', children: [] })).toBe('')
	})

	it('renders a fabricated deep AST without throwing', () => {
		const leaf: ParagraphNode = {
			element: 'paragraph',
			children: [{ element: 'text', value: 'leaf' }],
		}
		const node = Array.from({ length: 200 }).reduce<BlockquoteNode | ParagraphNode>(
			(child) => ({ element: 'blockquote', children: [child] }),
			leaf,
		)
		expect(() => renderMarkdown(node)).not.toThrow()
	})
})

describe('walkMarkdownNodes', () => {
	it('yields the exact DFS pre-order sequence for a known document', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [
				{ element: 'rule' },
				{
					element: 'heading',
					level: 1,
					children: [
						{ element: 'text', value: 'Hi' },
						{ element: 'emphasis', strong: false, children: [{ element: 'text', value: 'x' }] },
					],
				},
			],
		}
		const sequence = [...walkMarkdownNodes(document)].map((node) => node.element)
		expect(sequence).toEqual(['document', 'rule', 'heading', 'text', 'emphasis', 'text'])
	})

	it('is root-inclusive (the first yielded node is the passed-in node itself)', () => {
		const node = firstBlock('hello')
		const [first] = [...walkMarkdownNodes(node)]
		expect(first).toBe(node)
	})

	it('visits table cell inline nodes header-then-rows', () => {
		const table = firstBlock('| a | b |\n| - | - |\n| `c` | d |')
		const sequence = [...walkMarkdownNodes(table)].map((node) => node.element)
		expect(sequence).toEqual(['table', 'text', 'text', 'code', 'text'])
	})

	it('descends through image alternative content and visits hard breaks as leaves', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{
							element: 'image',
							src: 'x.png',
							children: [
								{ element: 'emphasis', strong: false, children: [{ element: 'text', value: 'x' }] },
							],
						},
						{ element: 'break' },
					],
				},
			],
		}
		expect([...walkMarkdownNodes(document)].map((node) => node.element)).toEqual([
			'document',
			'paragraph',
			'image',
			'emphasis',
			'text',
			'break',
		])
	})

	it('walks a depth-capped deep block chain without throwing', () => {
		expect(() => [...walkMarkdownNodes(firstBlock(buildDeepEmphasisInput(100_000)))]).not.toThrow()
	})

	it('yields every node of a chain deeper than the parse cap', () => {
		const chain = buildQuoteChain(firstBlock('leaf'), 10_000)
		const elements = [...walkMarkdownNodes(chain)].map((node) => node.element)
		expect(elements).toHaveLength(10_002)
		expect(elements.slice(-3)).toEqual(['blockquote', 'paragraph', 'text'])
	})

	it('ends on a node that contains itself', () => {
		const quote = buildCyclicQuote('Harbor')
		expect([...walkMarkdownNodes(quote)].map((node) => node.element)).toEqual([
			'blockquote',
			'paragraph',
			'text',
			'blockquote',
		])
	})

	it('yields one node at each place it stands', () => {
		const shared = firstBlock('Harbor')
		const quote: BlockNode = { element: 'blockquote', children: [shared, shared] }
		expect([...walkMarkdownNodes(quote)].filter((node) => node.element === 'text')).toHaveLength(2)
	})
})

describe('foldMarkdownTree', () => {
	it('folds image alternative children and counts hard breaks as leaves', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{
							element: 'image',
							src: 'x.png',
							children: [{ element: 'text', value: 'alt' }],
						},
						{ element: 'break' },
					],
				},
			],
		}
		expect(foldMarkdownTree(document, countHandlers)).toBe(5)
	})

	it('folds children-first (post-order) — a text-collecting fold sees leaves before their parent', () => {
		const order: string[] = []
		const handlers = createOrderHandlers(order)
		const document: MarkdownDocument = {
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'x' }] }],
		}
		foldMarkdownTree(document, handlers)
		expect(order).toEqual(['text', 'paragraph', 'document'])
	})

	it('gives the table handler a flat header-then-rows list of folded cells', () => {
		const cells: string[] = []
		const table: TableNode = {
			element: 'table',
			header: [[{ element: 'text', value: 'h1' }], [{ element: 'text', value: 'h2' }]],
			rows: [[[{ element: 'text', value: 'r1c1' }], [{ element: 'text', value: 'r1c2' }]]],
			align: [null, null],
		}
		const textHandlers = createTextHandlers(cells)
		expect(foldMarkdownTree(table, textHandlers)).toBe('h1,h2,r1c1,r1c2')
		expect(cells).toEqual(['h1', 'h2', 'r1c1', 'r1c2'])
	})

	it('hands every child over past the parse cap', () => {
		const chain = buildQuoteChain(firstBlock('leaf'), 10_000)
		expect(foldMarkdownTree(chain, countHandlers)).toBe(10_002)
		expect(foldMarkdownTree(chain, cellHandlers)).toBe('leaf')
	})

	it('ends on a node that contains itself, which folds there with no children', () => {
		const quote = buildCyclicQuote('Harbor')
		expect(foldMarkdownTree(quote, countHandlers)).toBe(4)
		expect(foldMarkdownTree(quote, cellHandlers)).toBe('Harbor')
	})

	it('folds one node at each place it stands', () => {
		const shared = firstBlock('Harbor')
		const quote: BlockNode = { element: 'blockquote', children: [shared, shared] }
		expect(foldMarkdownTree(quote, cellHandlers)).toBe('HarborHarbor')
	})

	it('matches the walkMarkdownNodes traversal length in a count-fold total', () => {
		const document = parseMarkdown(
			'# Title\n\nAn intro with **bold**, `code`, and ![alt](x.png).  \nNext.\n\n- one\n- two\n\n| a | b |\n| - | - |\n| 1 | 2 |',
		)
		expect(foldMarkdownTree(document, countHandlers)).toBe([...walkMarkdownNodes(document)].length)
	})

	it('keeps every iterative AST engine total while an identity rewrite reuses a wide document', () => {
		const blocks = buildWideBlocks()
		const document: MarkdownDocument = { element: 'document', children: blocks }

		expect(() => renderMarkdownHTML(document)).not.toThrow()
		expect(() => renderMarkdown(document)).not.toThrow()
		const walked = [...walkMarkdownNodes(document)].length
		expect(walked).toBe(blocks.length + 1)
		expect(foldMarkdownTree(document, countHandlers)).toBe(blocks.length + 1)
		const [rewritten] = rewriteMarkdownDocument(document, (node) => node)
		expect(rewritten).toBe(document)
		expect(rewritten.children).toHaveLength(blocks.length)
		expect(flattenText(document)).toBe('')
	})

	it('keeps sparse adopted arrays isolated while rebuilding each changed spine', () => {
		const inlines: InlineNode[] = []
		inlines[1] = { element: 'text', value: 'b' }
		const blocks: BlockNode[] = [
			{ element: 'heading', level: 1, children: [{ element: 'text', value: 'a' }] },
		]
		blocks[2] = { element: 'paragraph', children: inlines }
		const document: MarkdownDocument = { element: 'document', children: blocks }

		expect(renderMarkdownHTML(document)).toBe('<h1>a</h1><p>b</p>')
		expect(renderMarkdown(document)).toBe('# a\n\nb')
		expect([...walkMarkdownNodes(document)].map((node) => node.element)).toEqual([
			'document',
			'heading',
			'text',
			'paragraph',
			'text',
		])
		expect(foldMarkdownTree(document, countHandlers)).toBe(5)
		const [rewritten] = rewriteMarkdownDocument(document, (node) =>
			node.element === 'text' ? { element: 'text', value: node.value.toUpperCase() } : node,
		)
		expect(renderMarkdownHTML(rewritten)).toBe('<h1>A</h1><p>B</p>')
		expect(flattenText(document)).toBe('ab')
	})
})

describe('rewriteMarkdownDocument', () => {
	it('keeps the document identity and records no derivations when the rewrite changes nothing', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'same' }] }],
		}

		const [rewritten, derivations] = rewriteMarkdownDocument(document, (node) => node)

		expect(rewritten).toBe(document)
		expect([...derivations]).toEqual([])
	})

	it('rebuilds and maps only the changed text spine while reusing its sibling subtree', () => {
		const changed: InlineNode = { element: 'text', value: 'change' }
		const paragraph: ParagraphNode = { element: 'paragraph', children: [changed] }
		const sibling: ParagraphNode = {
			element: 'paragraph',
			children: [{ element: 'code', value: 'same' }],
		}
		const document: MarkdownDocument = { element: 'document', children: [paragraph, sibling] }

		const [rewritten, derivations] = rewriteMarkdownDocument(document, (node) =>
			node === changed ? { element: 'text', value: 'changed' } : node,
		)
		const rewrittenParagraph = rewritten.children[0]
		const rewrittenSibling = rewritten.children[1]
		if (rewrittenParagraph?.element !== 'paragraph')
			throw new Error('expected the rewritten paragraph')
		const rewrittenText = rewrittenParagraph.children[0]
		if (rewrittenText === undefined) throw new Error('expected the rewritten text')

		expect(rewritten).not.toBe(document)
		expect(rewrittenParagraph).not.toBe(paragraph)
		expect(rewrittenText).not.toBe(changed)
		expect(rewrittenSibling).toBe(sibling)
		expect(
			rewrittenSibling?.element === 'paragraph' ? rewrittenSibling.children[0] : undefined,
		).toBe(sibling.children[0])
		expect(derivations).toEqual(
			new Map<MarkdownNode, MarkdownNode | undefined>([
				[rewrittenText, changed],
				[rewrittenParagraph, paragraph],
				[rewritten, document],
			]),
		)
		expect(derivations.has(sibling)).toBe(false)
	})

	it('maps a handler replacement to the input node it replaces', () => {
		const source: InlineNode = { element: 'text', value: 'source' }
		const paragraph: ParagraphNode = { element: 'paragraph', children: [source] }
		const document: MarkdownDocument = { element: 'document', children: [paragraph] }
		const replacement: InlineNode = { element: 'code', value: 'replacement' }

		const [rewritten, derivations] = rewriteMarkdownDocument(document, (node) =>
			node === source ? replacement : node,
		)
		const rewrittenParagraph = rewritten.children[0]
		if (rewrittenParagraph?.element !== 'paragraph')
			throw new Error('expected the rewritten paragraph')

		expect(rewrittenParagraph.children[0]).toBe(replacement)
		expect(derivations.get(replacement)).toBe(source)
		expect(derivations.get(rewrittenParagraph)).toBe(paragraph)
		expect(derivations.get(rewritten)).toBe(document)
	})

	it('leaves joined, normalized, and synthesized replacement descendants without derivations', () => {
		const joined = coalesceText([
			{ element: 'text', value: 'joined ' },
			{ element: 'text', value: 'text' },
		])[0]
		const normalized = normalizeInlines(
			[
				{ element: 'text', value: 'normalized' },
				{ element: 'break' },
				{ element: 'text', value: 'text' },
			],
			false,
		)[0]
		if (joined === undefined || normalized === undefined)
			throw new Error('expected joined and normalized text')
		const projection = mergeProjections([
			buildProjection({ blocks: [{ element: 'rule' }] }),
			buildProjection({
				inlines: [joined, { element: 'code', value: 'separator' }, normalized],
			}),
		])
		const synthesized = projection.blocks[1]
		if (synthesized?.element !== 'paragraph') throw new Error('expected a synthesized paragraph')
		const source: BlockquoteNode = {
			element: 'blockquote',
			children: [{ element: 'fence', code: 'source' }],
		}
		const replacement: BlockquoteNode = { element: 'blockquote', children: projection.blocks }
		const document: MarkdownDocument = { element: 'document', children: [source] }

		const [rewritten, derivations] = rewriteMarkdownDocument(document, (node) =>
			node === source ? replacement : node,
		)

		expect(rewritten.children[0]).toBe(replacement)
		expect(derivations.get(replacement)).toBe(source)
		expect(derivations.has(synthesized)).toBe(false)
		expect(derivations.has(joined)).toBe(false)
		expect(derivations.has(normalized)).toBe(false)
	})

	it('keeps a slot-mismatch child by identity and records no derivation for that reuse', () => {
		const child: InlineNode = { element: 'text', value: 'source' }
		const paragraph: ParagraphNode = { element: 'paragraph', children: [child] }
		const document: MarkdownDocument = { element: 'document', children: [paragraph] }

		const [rewritten, derivations] = rewriteMarkdownDocument(document, (node) =>
			node === child ? { element: 'rule' } : node,
		)

		expect(rewritten).toBe(document)
		expect(rewritten.children[0]).toBe(paragraph)
		expect(paragraph.children[0]).toBe(child)
		expect(derivations.has(child)).toBe(false)
		expect([...derivations]).toEqual([])
	})

	it('rewrites bottom-up (children rewritten before the node they belong to)', () => {
		const order: string[] = []
		const document: MarkdownDocument = {
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'x' }] }],
		}
		const [rewritten] = rewriteMarkdownDocument(document, (node) => {
			order.push(node.element)
			return node
		})
		expect(order).toEqual(['text', 'paragraph'])
		expect(rewritten).toBe(document)
	})

	it('never passes the document root to rewrite', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'x' }] }],
		}
		const seen: string[] = []
		const [rewritten] = rewriteMarkdownDocument(document, (node) => {
			seen.push(node.element)
			return node
		})
		expect(seen).not.toContain('document')
		expect(rewritten).toBe(document)
	})

	it('never mutates the input document (copy-on-write)', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'x' }] }],
		}
		const snapshot: unknown = JSON.parse(JSON.stringify(document))
		const [rewritten] = rewriteMarkdownDocument(document, (node) =>
			node.element === 'text' ? { element: 'text', value: node.value.toUpperCase() } : node,
		)
		expect(document).toEqual(snapshot)
		expect(rewritten).not.toBe(document)
	})

	it('reflects a text-value rewrite in the output', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'x' }] }],
		}
		const [rewritten] = rewriteMarkdownDocument(document, (node) =>
			node.element === 'text' ? { element: 'text', value: node.value.toUpperCase() } : node,
		)
		const paragraph = rewritten.children[0]
		expect(paragraph?.element === 'paragraph' ? flattenText(paragraph) : undefined).toBe('X')
	})

	it('rewrites image alternative children and preserves hard-break leaves', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{
							element: 'image',
							src: 'x.png',
							children: [{ element: 'text', value: 'alt' }],
						},
						{ element: 'break' },
					],
				},
			],
		}
		const [rewritten] = rewriteMarkdownDocument(document, (node) =>
			node.element === 'text' ? { element: 'text', value: node.value.toUpperCase() } : node,
		)
		expect(rewritten).toEqual({
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{
							element: 'image',
							src: 'x.png',
							children: [{ element: 'text', value: 'ALT' }],
						},
						{ element: 'break' },
					],
				},
			],
		})
	})

	it('caps descent at MAX_DEPTH — a subtree at the cap passes through unchanged, by reference', () => {
		const leaf: ParagraphNode = {
			element: 'paragraph',
			children: [{ element: 'text', value: 'leaf' }],
		}
		const chain: Array<BlockquoteNode | ParagraphNode> = [leaf]
		for (const level of Array.from({ length: 100 }).keys()) {
			const previous = chain[level]
			if (previous === undefined) throw new Error('expected chain element')
			chain.push({ element: 'blockquote', children: [previous] })
		}
		const top = chain[chain.length - 1]
		if (top === undefined) throw new Error('unreachable — chain always has 101 entries')
		const document: MarkdownDocument = { element: 'document', children: [top] }

		expect(() => rewriteMarkdownDocument(document, rewrite)).not.toThrow()

		const [rewritten] = rewriteMarkdownDocument(document, rewrite)
		const atCap = readCapNode(rewritten.children[0])
		// The node AT the cap (and everything below it) is the SAME reference as the
		// original input — never rebuilt, `rewrite` never invoked on it.
		expect(atCap).toBe(chain[chain.length - 1 - MAX_DEPTH])
	})
})

describe('flattenText', () => {
	it('concatenates text + code + fence content in order', () => {
		const paragraph: ParagraphNode = {
			element: 'paragraph',
			children: [
				{ element: 'text', value: 'a ' },
				{ element: 'code', value: 'b' },
			],
		}
		expect(flattenText(paragraph)).toBe('a b')
		expect(flattenText({ element: 'fence', code: 'c' })).toBe('c')
	})

	it('flattens a heading', () => {
		expect(flattenText(firstBlock('# Hi **there**'))).toBe('Hi there')
	})

	it('flattens a paragraph with mixed inline content', () => {
		expect(flattenText(firstBlock('a **b** `c`'))).toBe('a b c')
	})

	it('flattens image alternative content and contributes nothing for hard breaks', () => {
		expect(flattenText(firstBlock('![alt](x.png)  \nNext.'))).toBe('altNext.')
	})

	it('flattens a table (header cells then row cells)', () => {
		const table = firstBlock('| a | b |\n| - | - |\n| 1 | 2 |')
		expect(flattenText(table)).toBe('ab12')
	})

	it('flattens a deeply nested parsed emphasis and link chain without throwing', () => {
		expect(() => flattenText(firstBlock(buildDeepEmphasisInput(10_000)))).not.toThrow()
	})

	it('flattens text nested past the parse cap', () => {
		expect(flattenText(buildQuoteChain(firstBlock('Harbor `lights`'), 10_000))).toBe(
			'Harbor lights',
		)
		expect(flattenText(parseMarkdown(buildDeepListInput(60, 'leaf')))).toBe('leaf')
	})

	it('ends on a node that contains itself', () => {
		expect(flattenText(buildCyclicQuote('Harbor'))).toBe('Harbor')
	})

	it('keeps the text of one node that stands at two places', () => {
		const shared = firstBlock('Harbor')
		expect(flattenText({ element: 'blockquote', children: [shared, shared] })).toBe('HarborHarbor')
	})
})

// ── HTML → markdown projection ────────────────────────────────────────────────
// `htmlToMarkdown` and the four pure leaves it folds with. The suites below cover
// one row of the element mapping each (with the observed projected AST), the
// adversarial inputs the fold must survive, and the round-trip anchor law
// `parseMarkdown(renderMarkdown(htmlToMarkdown(x)))` deep-equals `htmlToMarkdown(x)`
// over `PROJECTION_CORPUS`.

describe('createProjection', () => {
	it('defaults every absent field from the frozen empty projection', () => {
		expect(Object.isFrozen(EMPTY_PROJECTION)).toBe(true)
		expect(createProjection({ text: 'raw' })).toEqual({
			blocks: [],
			inlines: [],
			text: 'raw',
			cells: [],
			rows: [],
		})
	})

	it('flushes inline content whenever block content is present', () => {
		expect(
			createProjection({
				blocks: [{ element: 'rule' }],
				inlines: [{ element: 'text', value: 'discarded' }],
			}),
		).toEqual({
			blocks: [{ element: 'rule' }],
			inlines: [],
			text: '',
			cells: [],
			rows: [],
		})
	})
})

describe('trimInlines', () => {
	it('trims the leading whitespace of the first text node and the trailing of the last', () => {
		expect(
			trimInlines([
				{ element: 'text', value: '  a' },
				{ element: 'code', value: 'x' },
				{ element: 'text', value: 'b  ' },
			]),
		).toEqual([
			{ element: 'text', value: 'a' },
			{ element: 'code', value: 'x' },
			{ element: 'text', value: 'b' },
		])
	})

	it('drops an edge text node that trims away entirely', () => {
		expect(
			trimInlines([
				{ element: 'text', value: ' ' },
				{ element: 'code', value: 'x' },
				{ element: 'text', value: '\n' },
			]),
		).toEqual([{ element: 'code', value: 'x' }])
	})

	it('leaves a non-text edge node untouched and returns an empty run unchanged', () => {
		expect(trimInlines([{ element: 'break' }])).toEqual([{ element: 'break' }])
		expect(trimInlines([])).toEqual([])
	})
})

describe('normalizeInlines', () => {
	it('drops a leading and a trailing hard break', () => {
		expect(
			normalizeInlines(
				[{ element: 'break' }, { element: 'text', value: 'a' }, { element: 'break' }],
				true,
			),
		).toEqual([{ element: 'text', value: 'a' }])
	})

	it('writes the second break of a run as a raw tag and strips the whitespace touching it', () => {
		expect(
			normalizeInlines(
				[
					{ element: 'text', value: 'a ' },
					{ element: 'break' },
					{ element: 'break' },
					{ element: 'text', value: ' b' },
				],
				true,
			),
		).toEqual([
			{ element: 'text', value: 'a' },
			{ element: 'break' },
			{ element: 'tag', value: '<br>' },
			{ element: 'text', value: 'b' },
		])
	})

	it('writes every break as a raw tag and every line feed as a space where no line can end', () => {
		const emphasis: InlineNode = {
			element: 'emphasis',
			strong: false,
			children: [{ element: 'text', value: 'b\nc' }, { element: 'break' }, buildText('d')],
		}
		expect(normalizeInlines([buildText('a'), { element: 'break' }, emphasis], false)).toEqual([
			buildText('a'),
			{ element: 'tag', value: '<br>' },
			{
				...emphasis,
				children: [buildText('b c'), { element: 'tag', value: '<br>' }, buildText('d')],
			},
		])
	})

	it('coalesces adjacent text and drops empty text nodes', () => {
		expect(
			normalizeInlines(
				[
					{ element: 'text', value: 'a' },
					{ element: 'text', value: '' },
					{ element: 'text', value: 'b' },
				],
				true,
			),
		).toEqual([{ element: 'text', value: 'ab' }])
	})
})

describe('mergeProjections', () => {
	it('preserves wide inline cell and row projection order', () => {
		// Base: cc01cc6:src/core/helpers.ts:2286.
		const projections = Array.from({ length: 20_000 }, (_, index) =>
			createProjection({
				inlines: [{ element: 'link', href: String(index), children: [] }],
				cells: [{ align: undefined, inlines: [{ element: 'text', value: String(index) }] }],
			}),
		)
		const merged = mergeProjections(projections)
		expect(merged.inlines).toEqual(projections.flatMap((projection) => projection.inlines))
		expect(merged.cells).toEqual(projections.flatMap((projection) => projection.cells))
		const rows = projections.map((projection) => createProjection({ rows: [projection.cells] }))
		expect(mergeProjections(rows).rows).toEqual(rows.flatMap((projection) => projection.rows))
	})

	it('keeps a pure-inline run inline and coalesces it', () => {
		const merged = mergeProjections([
			buildProjection({ inlines: [{ element: 'text', value: 'a' }], text: 'a' }),
			buildProjection({ inlines: [{ element: 'text', value: 'b' }], text: 'b' }),
		])
		expect(merged.blocks).toEqual([])
		expect(merged.inlines).toEqual([{ element: 'text', value: 'ab' }])
		expect(merged.text).toBe('ab')
	})

	it('wraps an inline run into a paragraph IN ORDER once any child contributes a block', () => {
		const merged = mergeProjections([
			buildProjection({ blocks: [{ element: 'rule' }] }),
			buildProjection({ inlines: [{ element: 'text', value: 'tail' }] }),
		])
		expect(merged.blocks).toEqual([
			{ element: 'rule' },
			{ element: 'paragraph', children: [{ element: 'text', value: 'tail' }] },
		])
		expect(merged.inlines).toEqual([])
	})

	it('drops a whitespace-only run between two blocks', () => {
		const merged = mergeProjections([
			buildProjection({ blocks: [{ element: 'rule' }] }),
			buildProjection({ inlines: [{ element: 'text', value: '\n  ' }] }),
			buildProjection({ blocks: [{ element: 'rule' }] }),
		])
		expect(merged.blocks).toEqual([{ element: 'rule' }, { element: 'rule' }])
	})

	it('keeps direct cells as one row before later row projections', () => {
		const cell = { align: undefined, inlines: [] }
		const merged = mergeProjections([
			buildProjection({ cells: [cell] }),
			buildProjection({ rows: [[]] }),
		])
		expect(merged.cells).toEqual([])
		expect(merged.rows).toEqual([[cell], []])
	})
})

describe('projectionToBlocks', () => {
	it('wraps a bare inline run into one paragraph', () => {
		expect(
			projectionToBlocks(buildProjection({ inlines: [{ element: 'text', value: ' a ' }] })),
		).toEqual([{ element: 'paragraph', children: [{ element: 'text', value: 'a' }] }])
	})

	it('produces nothing for a blank inline run', () => {
		expect(
			projectionToBlocks(buildProjection({ inlines: [{ element: 'text', value: '  ' }] })),
		).toEqual([])
	})

	it('unwraps a dangling row and a dangling cell into paragraphs', () => {
		const inlines: readonly InlineNode[] = [{ element: 'text', value: 'x' }]
		expect(
			projectionToBlocks(
				buildProjection({
					rows: [[{ align: undefined, inlines }]],
					cells: [{ align: undefined, inlines }],
				}),
			),
		).toEqual([
			{ element: 'paragraph', children: inlines },
			{ element: 'paragraph', children: inlines },
		])
	})
})

describe('projectionToInlines', () => {
	it('returns the inline run of a pure-inline projection', () => {
		expect(
			projectionToInlines(buildProjection({ inlines: [{ element: 'code', value: 'x' }] })),
		).toEqual([{ element: 'code', value: 'x' }])
	})

	it('flattens block content to one text node, joined by spaces', () => {
		expect(
			projectionToInlines(
				buildProjection({
					blocks: [
						{ element: 'paragraph', children: [{ element: 'text', value: 'a' }] },
						{ element: 'paragraph', children: [{ element: 'text', value: 'b' }] },
					],
				}),
			),
		).toEqual([{ element: 'text', value: 'a b' }])
	})

	it('flattens block content that carries no text to nothing', () => {
		expect(projectionToInlines(buildProjection({ blocks: [{ element: 'rule' }] }))).toEqual([])
	})

	it('collapses every whitespace run of the flattened text and drops its edge whitespace', () => {
		expect(
			projectionToInlines(
				buildProjection({
					blocks: [{ element: 'paragraph', children: [{ element: 'text', value: ' a \n\t b ' }] }],
				}),
			),
		).toEqual([{ element: 'text', value: 'a\nb' }])
	})
})

describe('projectHTMLLeaf', () => {
	it('collapses a text leaf whitespace run to its line feed and keeps the raw value', () => {
		const projected = projectHTMLLeaf({ category: 'text', value: 'a\n  b' })
		expect(projected.inlines).toEqual([{ element: 'text', value: 'a\nb' }])
		expect(projected.text).toBe('a\n  b')
		expect(projectHTMLLeaf({ category: 'text', value: 'a \t b\u00a0 \u2003c' }).inlines).toEqual([
			{ element: 'text', value: 'a b\u00a0 \u2003c' },
		])
	})

	it('keeps a whitespace-only text leaf as the one space it stands for', () => {
		// The space between `<b>one</b>` and `<i>two</i>` is a word boundary, not decoration;
		// it is dropped later, only where a block context proves it cannot be written.
		expect(projectHTMLLeaf({ category: 'text', value: '   ' }).inlines).toEqual([
			{ element: 'text', value: ' ' },
		])
		expect(projectHTMLLeaf({ category: 'text', value: '' }).inlines).toEqual([])
	})

	it('projects a comment and a doctype to nothing at all', () => {
		expect(projectHTMLLeaf({ category: 'comment', value: ' note ' })).toEqual({
			blocks: [],
			inlines: [],
			text: '',
			cells: [],
			rows: [],
		})
		expect(projectHTMLLeaf({ category: 'doctype', name: 'html' }).text).toBe('')
	})
})

describe('projectHTMLNode', () => {
	it('merges the children of a document root', () => {
		expect(
			projectHTMLNode({ category: 'document', children: [] }, [
				buildProjection({ blocks: [{ element: 'rule' }] }),
			]).blocks,
		).toEqual([{ element: 'rule' }])
	})

	it('maps an element name to its markdown node', () => {
		expect(
			projectHTMLNode({ category: 'element', name: 'hr', attributes: [], children: [] }, []).blocks,
		).toEqual([{ element: 'rule' }])
	})

	it('unwraps an unknown element to its children projection', () => {
		const child = buildProjection({ inlines: [{ element: 'text', value: 'x' }], text: 'x' })
		expect(
			projectHTMLNode({ category: 'element', name: 'aside', attributes: [], children: [] }, [
				child,
			]),
		).toEqual(child)
	})

	it('collapses every whitespace run of an image alternative text and drops its edge whitespace', () => {
		expect(
			projectHTMLNode(
				{
					category: 'element',
					name: 'img',
					attributes: [
						{ name: 'src', value: 'x.png' },
						{ name: 'alt', value: ' a \n\t b ' },
					],
					children: [],
				},
				[],
			).inlines,
		).toEqual([{ element: 'image', src: 'x.png', children: [{ element: 'text', value: 'a\nb' }] }])
	})

	it('collapses only the white space runs of inline code that hold a line feed', () => {
		expect(
			projectHTMLNode({ category: 'element', name: 'code', attributes: [], children: [] }, [
				buildProjection({ text: 'a  b \r\n\t c\n\nd' }),
			]).inlines,
		).toEqual([{ element: 'code', value: 'a  b c d' }])
	})

	it.each(SPACE_LOADS)(
		'projects inline code that holds a run of $name at a cost that grows with its length',
		({ build }) => {
			expect(
				measureCostRatio(
					(length) => `a${build(length)}`,
					(text) =>
						projectHTMLNode({ category: 'element', name: 'code', attributes: [], children: [] }, [
							buildProjection({ text }),
						]),
				),
			).toBeLessThan(COST_RATIO_LIMIT)
		},
	)

	it('suppresses ix:header, ix:hidden, hidden attributes, and display:none elements', () => {
		const child = buildProjection({
			inlines: [{ element: 'text', value: 'hidden' }],
			text: 'hidden',
		})
		for (const node of [
			{ category: 'element' as const, name: 'ix:header', attributes: [], children: [] },
			{ category: 'element' as const, name: 'ix:hidden', attributes: [], children: [] },
			{
				category: 'element' as const,
				name: 'div',
				attributes: [{ name: 'hidden', value: '' }],
				children: [],
			},
			{
				category: 'element' as const,
				name: 'span',
				attributes: [{ name: 'style', value: 'color: gray; display: none; margin: 0' }],
				children: [],
			},
		]) {
			expect(projectHTMLNode(node, [child])).toEqual(EMPTY_PROJECTION)
		}
		expect(
			htmlToMarkdown(
				parseHTMLDocument(
					'<div><ix:header>meta</ix:header><ix:hidden>999</ix:hidden><p hidden>secret</p><span style="margin:0; display: none">ghost</span><p style="display: block">visible</p></div>',
				),
			),
		).toEqual({
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'visible' }] }],
		})
	})
})

describe('htmlToMarkdown — cells', () => {
	it('gives each cell of nested tables to its handler one time', () => {
		const page = buildTableChain(12)
		const { calls, document } = foldCells(page)
		expect(calls).toHaveLength(12)
		expect(document).toEqual(htmlToMarkdown(page))
	})

	it('writes the cells that a handler of the caller gives', () => {
		const page = parseHTMLDocument(
			'<table><tr><td>a</td></tr><tbody><tr><td>b</td></tr></tbody></table>',
		)
		const { calls, document } = foldCells(page, 'c')
		expect(calls).toHaveLength(2)
		expect(renderMarkdown(document)).toBe('| c |\n| --- |\n| c |')
	})

	it('projects nested tables at a cost that grows with their depth, and not with its power', () => {
		// Two times the depth costs a reader that folds each cell again 64 times as much.
		const short = measureCost(buildTableChain(6), htmlToMarkdown)
		expect(measureCost(buildTableChain(12), htmlToMarkdown) / short).toBeLessThan(COST_RATIO_LIMIT)
	})

	it.each(BLANK_LOADS)('projects $name at a cost that grows with its length', ({ build }) => {
		expect(
			measureCostRatio((length) => parseHTMLDocument(build(length)), htmlToMarkdown),
		).toBeLessThan(COST_RATIO_LIMIT)
	})

	it('pairs the cells of a row through a wrapper, without those of a nested table', () => {
		const [row] = listElements(
			parseHTMLDocument('<tr><td>a</td><b><td>b</td></b><td><table><td>c</td></table></td></tr>'),
		)
		if (row === undefined) throw new Error('expected a row')
		const cell = { align: undefined, inlines: [buildText('x')] }
		const inner = { align: undefined, inlines: [buildText('y')] }
		const children = row.children.map((_, index) =>
			index === 1
				? { ...createProjection({}), slots: [[row, inner] as const] }
				: createProjection({ cells: [cell] }),
		)
		expect(collectTableSlots(row, children).map(([, held]) => held)).toEqual([cell, inner, cell])
		expect(projectHTMLElement(row, children).slots).toBeUndefined()
		expect(projectHTMLNode(row, children).slots).toHaveLength(3)
	})
})

describe('htmlToMarkdown — element mapping', () => {
	it('projects a text node literally, never escaped', () => {
		expect(projectHTML('<p>a*b*c [x]</p>')).toEqual({
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'a*b*c [x]' }] }],
		})
	})

	it('projects h1–h6 to a heading at that level', () => {
		expect(projectHTML('<h3>Hi</h3>')).toEqual({
			element: 'document',
			children: [{ element: 'heading', level: 3, children: [{ element: 'text', value: 'Hi' }] }],
		})
		expect(projectHTML('<h6>x</h6>').children[0]?.element).toBe('heading')
	})

	it('projects p to a paragraph and drops a blank one', () => {
		expect(projectHTML('<p>text</p>')).toEqual({
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'text' }] }],
		})
		expect(projectHTML('<p>  </p>')).toEqual({ element: 'document', children: [] })
	})

	it('projects strong and b to strong emphasis, and empty emphasis to nothing', () => {
		expect(projectHTML('<p><b>bold</b></p>').children[0]).toEqual({
			element: 'paragraph',
			children: [
				{ element: 'emphasis', strong: true, children: [{ element: 'text', value: 'bold' }] },
			],
		})
		expect(projectHTML('<p><strong></strong>x</p>').children[0]).toEqual({
			element: 'paragraph',
			children: [{ element: 'text', value: 'x' }],
		})
	})

	it('projects em and i to ordinary emphasis, keeping the word boundary its padding carried', () => {
		expect(projectHTML('<p><i>soft</i></p>').children[0]).toEqual({
			element: 'paragraph',
			children: [
				{ element: 'emphasis', strong: false, children: [{ element: 'text', value: 'soft' }] },
			],
		})
		expect(projectHTML('<p>a<em> b </em>c</p>').children[0]).toEqual({
			element: 'paragraph',
			children: [
				{ element: 'text', value: 'a ' },
				{ element: 'emphasis', strong: false, children: [{ element: 'text', value: 'b' }] },
				{ element: 'text', value: ' c' },
			],
		})
	})

	it.each(['del', 's', 'strike'])('projects %s to struck text with its padding outside', (name) => {
		expect(projectHTML(`<p>a<${name}> b </${name}>c</p>`).children[0]).toEqual({
			element: 'paragraph',
			children: [
				{ element: 'text', value: 'a ' },
				{ element: 'strike', children: [{ element: 'text', value: 'b' }] },
				{ element: 'text', value: ' c' },
			],
		})
		expect(projectHTML(`<p><${name}> </${name}>x</p>`).children[0]).toEqual({
			element: 'paragraph',
			children: [{ element: 'text', value: 'x' }],
		})
	})

	it('joins a strike directly inside another and keeps one inside emphasis', () => {
		expect(renderMarkdown(projectHTML('<p><del>a<s>b</s> <em>c <s>d</s></em></del></p>'))).toBe(
			'~~ab *c ~d~*~~',
		)
	})

	it('keeps a struck block without the strike', () => {
		expect(renderMarkdown(projectHTML('<del><h2>a</h2><ul><li>b</li></ul></del>'))).toBe(
			'## a\n\n- b',
		)
	})

	it('projects inline code to a code span, collapsing a newline run to one space', () => {
		expect(projectHTML('<p><code>a\n   b</code></p>').children[0]).toEqual({
			element: 'paragraph',
			children: [{ element: 'code', value: 'a b' }],
		})
	})

	it('projects a pre whose first element child is a code element to a verbatim code block', () => {
		expect(projectHTML('<pre><code>  a\n  b\n</code></pre>')).toEqual({
			element: 'document',
			children: [{ element: 'fence', code: '  a\n  b\n' }],
		})
	})

	it('reads the language from the first qualifying language- class token', () => {
		expect(projectHTML('<pre><code class="x language-ts y">a</code></pre>').children[0]).toEqual({
			element: 'fence',
			lang: 'ts',
			code: 'a',
		})
		expect(
			projectHTML('<pre><code class="language- language-js">a</code></pre>').children[0],
		).toEqual({ element: 'fence', lang: 'js', code: 'a' })
		expect(projectHTML('<pre><code class="language-">a</code></pre>').children[0]).toEqual({
			element: 'fence',
			code: 'a',
		})
	})

	it('projects any other pre through renderText', () => {
		expect(projectHTML('<pre>plain  text\n  indented</pre>').children[0]).toEqual({
			element: 'fence',
			code: 'plain  text\n  indented',
		})
	})

	it.each([
		['one line break', '<pre>a<br>b</pre>', 'a\nb'],
		['one empty line', '<pre>a<br><br>b</pre>', 'a\n\nb'],
		['two empty lines', '<pre>a<br><br><br>b</pre>', 'a\n\n\nb'],
		['an empty line in a code element', '<pre><code>a<br><br>b</code></pre>', 'a\n\nb'],
	])('keeps the lines of a pre that holds %s', (_label, html, code) => {
		expect(projectHTML(html).children[0]).toEqual({ element: 'fence', code })
	})

	it('projects a to a link with a sanitized destination', () => {
		expect(projectHTML('<p><a href="/guide">read</a></p>').children[0]).toEqual({
			element: 'paragraph',
			children: [
				{ element: 'link', href: '/guide', children: [{ element: 'text', value: 'read' }] },
			],
		})
	})

	it('keeps the link and empties the destination when the URL is refused', () => {
		expect(projectHTML('<p><a href="javascript:alert(1)">read</a></p>').children[0]).toEqual({
			element: 'paragraph',
			children: [{ element: 'link', href: '', children: [{ element: 'text', value: 'read' }] }],
		})
	})

	it('projects img to an image whose alt becomes a single text child', () => {
		expect(projectHTML('<p><img src="x.png" alt="a shot"></p>').children[0]).toEqual({
			element: 'paragraph',
			children: [
				{ element: 'image', src: 'x.png', children: [{ element: 'text', value: 'a shot' }] },
			],
		})
	})

	it('keeps the image and empties src and alt when both are refused or absent', () => {
		expect(projectHTML('<p><img src="data:text/html,x" alt=""></p>').children[0]).toEqual({
			element: 'paragraph',
			children: [{ element: 'image', src: '', children: [] }],
		})
	})

	it('projects br to a hard break', () => {
		expect(projectHTML('<p>a<br>b</p>').children[0]).toEqual({
			element: 'paragraph',
			children: [
				{ element: 'text', value: 'a' },
				{ element: 'break' },
				{ element: 'text', value: 'b' },
			],
		})
	})

	it('projects hr to a thematic break', () => {
		expect(projectHTML('<hr>')).toEqual({
			element: 'document',
			children: [{ element: 'rule' }],
		})
	})

	it('projects blockquote, wrapping a bare inline run in a paragraph', () => {
		expect(projectHTML('<blockquote>quoted</blockquote>')).toEqual({
			element: 'document',
			children: [
				{
					element: 'blockquote',
					children: [{ element: 'paragraph', children: [{ element: 'text', value: 'quoted' }] }],
				},
			],
		})
	})

	it('projects a list item, wrapping inline-only content in a paragraph', () => {
		expect(projectHTML('<ul><li>a</li></ul>')).toEqual({
			element: 'document',
			children: [
				{
					element: 'list',
					ordered: false,
					start: 1,
					items: [
						{
							element: 'entry',
							children: [{ element: 'paragraph', children: [{ element: 'text', value: 'a' }] }],
						},
					],
				},
			],
		})
	})

	it('projects ol as ordered and parses start base-10, degrading a junk value to 1', () => {
		const ordered = projectHTML('<ol start="3"><li>a</li></ol>').children[0]
		expect(ordered?.element === 'list' ? [ordered.ordered, ordered.start] : []).toEqual([true, 3])
		const junk = projectHTML('<ol start="abc"><li>a</li></ol>').children[0]
		expect(junk?.element === 'list' ? junk.start : undefined).toBe(1)
		const negative = projectHTML('<ol start="-2"><li>a</li></ol>').children[0]
		expect(negative).toEqual({ element: 'html', value: '<ol start="-2">' })
	})

	it('keeps an empty li as an empty item and drops a list with no items', () => {
		const list = projectHTML('<ul><li></li></ul>').children[0]
		expect(list).toEqual({
			element: 'list',
			ordered: false,
			start: 1,
			items: [{ element: 'entry', children: [] }],
		})
		expect(projectHTML('<ul>   </ul>')).toEqual({ element: 'document', children: [] })
	})

	it('unwraps a standalone cell — td or th — to a paragraph', () => {
		expect(projectHTML('<td>x</td>')).toEqual({
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'x' }] }],
		})
		expect(projectHTML('<th>x</th>')).toEqual({
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'x' }] }],
		})
	})

	it('unwraps a standalone row to one paragraph per cell', () => {
		expect(projectHTML('<tr><td>a</td><th>b</th></tr>')).toEqual({
			element: 'document',
			children: [
				{ element: 'paragraph', children: [{ element: 'text', value: 'a' }] },
				{ element: 'paragraph', children: [{ element: 'text', value: 'b' }] },
			],
		})
	})

	it('projects a table, taking the first th-bearing row as the header', () => {
		expect(
			projectHTML(
				'<table><tbody><tr><td>skip</td></tr><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></tbody></table>',
			).children[0],
		).toEqual({
			element: 'table',
			header: [[{ element: 'text', value: 'a' }], [{ element: 'text', value: 'b' }]],
			rows: [
				[[{ element: 'text', value: 'skip' }], []],
				[[{ element: 'text', value: '1' }], [{ element: 'text', value: '2' }]],
			],
			align: [null, null],
		})
	})

	it('pads a short body row and truncates a long one to the header width', () => {
		const table = projectHTML(
			'<table><tr><th>a</th><th>b</th></tr><tr><td>1</td></tr><tr><td>1</td><td>2</td><td>3</td></tr></table>',
		).children[0]
		expect(table?.element === 'table' ? table.rows : []).toEqual([
			[[{ element: 'text', value: '1' }], []],
			[[{ element: 'text', value: '1' }], [{ element: 'text', value: '2' }]],
		])
	})

	it('flattens block content inside a cell to inline text joined by spaces', () => {
		const table = projectHTML('<table><tr><td><p>a</p><p>b</p></td></tr></table>').children[0]
		expect(table?.element === 'table' ? table.header : []).toEqual([
			[{ element: 'text', value: 'a b' }],
		])
	})

	it('degrades a table with no rows, and one with no usable header, to its content', () => {
		expect(projectHTML('<table>plain</table>')).toEqual({
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'plain' }] }],
		})
		expect(projectHTML('<table><tr></tr></table>')).toEqual({ element: 'document', children: [] })
	})

	it('honours an align attribute only when it is exactly one of html TABLE_ALIGNMENTS', () => {
		const aligned = projectHTML(
			'<table><tr><th align=" LEFT ">a</th><th align="middle">b</th><th align="center">c</th></tr></table>',
		).children[0]
		expect(aligned?.element === 'table' ? aligned.align : []).toEqual(['left', null, 'center'])
	})

	it('drops an UNSAFE_ELEMENTS subtree whole, text included', () => {
		expect(projectHTML('<div><script>alert(1)</script><p>kept</p></div>')).toEqual({
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'kept' }] }],
		})
		expect(JSON.stringify(projectHTML('<style>.a{}</style><p>x</p>'))).not.toContain('.a{}')
	})

	it('unwraps an unknown element, keeping two block children two blocks', () => {
		expect(projectHTML('<section><p>a</p><p>b</p></section>')).toEqual({
			element: 'document',
			children: [
				{ element: 'paragraph', children: [{ element: 'text', value: 'a' }] },
				{ element: 'paragraph', children: [{ element: 'text', value: 'b' }] },
			],
		})
		expect(projectHTML('<span>a</span><font>b</font>')).toEqual({
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'ab' }] }],
		})
	})

	it('keeps an unwrapped mixed run in source order', () => {
		expect(projectHTML('<div><p>a</p>tail</div>')).toEqual({
			element: 'document',
			children: [
				{ element: 'paragraph', children: [{ element: 'text', value: 'a' }] },
				{ element: 'paragraph', children: [{ element: 'text', value: 'tail' }] },
			],
		})
		expect(projectHTML('<div>lead<p>a</p></div>')).toEqual({
			element: 'document',
			children: [
				{ element: 'paragraph', children: [{ element: 'text', value: 'lead' }] },
				{ element: 'paragraph', children: [{ element: 'text', value: 'a' }] },
			],
		})
	})

	it('keeps a dangling cell at its exact source position among blocks', () => {
		expect(projectHTML('<div><td>a</td><p>b</p></div>')).toEqual({
			element: 'document',
			children: [
				{ element: 'paragraph', children: [{ element: 'text', value: 'a' }] },
				{ element: 'paragraph', children: [{ element: 'text', value: 'b' }] },
			],
		})
	})

	it('keeps a direct table cell before later tr-derived rows as a body row', () => {
		expect(projectHTML('<table><td>early</td><tr><th>h</th></tr></table>')).toEqual({
			element: 'document',
			children: [
				{
					element: 'table',
					header: [[{ element: 'text', value: 'h' }]],
					rows: [[[{ element: 'text', value: 'early' }]]],
					align: [null],
				},
			],
		})
	})

	it('keeps a direct table cell before every later tr-derived body row', () => {
		expect(
			projectHTML('<table><td>early</td><tr><td>middle</td></tr><tr><th>h</th></tr></table>'),
		).toEqual({
			element: 'document',
			children: [
				{
					element: 'table',
					header: [[{ element: 'text', value: 'h' }]],
					rows: [[[{ element: 'text', value: 'early' }]], [[{ element: 'text', value: 'middle' }]]],
					align: [null],
				},
			],
		})
	})

	it('treats a direct unrowed cell run as one body row', () => {
		expect(projectHTML('<table><td>a</td><th>b</th></table>')).toEqual({
			element: 'document',
			children: [
				{
					element: 'table',
					header: [[], []],
					rows: [[[{ element: 'text', value: 'a' }], [{ element: 'text', value: 'b' }]]],
					align: [null, null],
				},
			],
		})
	})

	it('projects a comment and a doctype to nothing', () => {
		expect(projectHTML('<!DOCTYPE html><!-- note --><p>x</p>')).toEqual({
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'x' }] }],
		})
	})

	it('wraps a top-level bare inline run in a paragraph', () => {
		expect(projectHTML('bare <em>text</em>')).toEqual({
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{ element: 'text', value: 'bare ' },
						{ element: 'emphasis', strong: false, children: [{ element: 'text', value: 'text' }] },
					],
				},
			],
		})
	})

	it('projects nested emphasis as written', () => {
		// Nesting is projected faithfully; choosing markers that survive a re-parse is the
		// serializer's concern, not the projection's.
		expect(projectHTML('<p><em>a <strong>c</strong> b</em></p>').children[0]).toEqual({
			element: 'paragraph',
			children: [
				{
					element: 'emphasis',
					strong: false,
					children: [
						{ element: 'text', value: 'a ' },
						{ element: 'emphasis', strong: true, children: [{ element: 'text', value: 'c' }] },
						{ element: 'text', value: ' b' },
					],
				},
			],
		})
	})

	it('projects text that reads as a block marker as literal text', () => {
		expect(projectHTML('<p>---</p>').children[0]).toEqual({
			element: 'paragraph',
			children: [{ element: 'text', value: '---' }],
		})
		expect(projectHTML('<p># not a heading</p>').children[0]).toEqual({
			element: 'paragraph',
			children: [{ element: 'text', value: '# not a heading' }],
		})
	})

	it('projects a bare HTML node, not only a document', () => {
		const element: ElementNode = {
			category: 'element',
			name: 'h2',
			attributes: [],
			children: [{ category: 'text', value: 'bare' }],
		}
		expect(htmlToMarkdown(element)).toEqual({
			element: 'document',
			children: [{ element: 'heading', level: 2, children: [{ element: 'text', value: 'bare' }] }],
		})
		expect(htmlToMarkdown({ category: 'text', value: 'leaf' })).toEqual({
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'leaf' }] }],
		})
	})
})

describe('htmlToMarkdown — titles', () => {
	it('keeps the title of an HTML link and image', () => {
		const html = '<p><a href="/a" title="b">c</a><img src="/d" title="e" alt="f"></p>'
		expect(htmlToMarkdown(parseHTMLDocument(html)).children).toEqual([
			{
				element: 'paragraph',
				children: [
					{
						element: 'link',
						href: '/a',
						title: 'b',
						children: [{ element: 'text', value: 'c' }],
					},
					{
						element: 'image',
						src: '/d',
						title: 'e',
						children: [{ element: 'text', value: 'f' }],
					},
				],
			},
		])
	})

	it.each([
		{ value: '/my file.png', address: '/my%20file.png' },
		{ value: ' \n/a \t', address: '/a' },
		{ value: '/a\u00a0', address: '/a\u00a0' },
		{ value: ' java\tscript:x', address: '' },
		{ value: 'java script:x', address: 'java%20script:x' },
	])('reads the address $value as $address', ({ value, address }) => {
		const html = `<a href="${value}">t</a><img src="${value}">`
		expect(projectHTML(html).children).toEqual([
			{
				element: 'paragraph',
				children: [
					{ element: 'link', href: address, children: [{ element: 'text', value: 't' }] },
					{ element: 'image', src: address, children: [] },
				],
			},
		])
	})

	it('reads an empty title as absent', () => {
		const document = htmlToMarkdown(parseHTMLDocument('<a href="/a" title="">c</a>'))
		expect(document.children).toEqual([
			{
				element: 'paragraph',
				children: [{ element: 'link', href: '/a', children: [{ element: 'text', value: 'c' }] }],
			},
		])
	})
})

describe('htmlToMarkdown — adversarial input', () => {
	it('is total on a cyclic HTML AST', () => {
		const children: HTMLNode[] = []
		const cyclic: ElementNode = { category: 'element', name: 'div', attributes: [], children }
		children.push(cyclic)
		expect(() => htmlToMarkdown(cyclic)).not.toThrow()
		expect(htmlToMarkdown(cyclic)).toEqual({ element: 'document', children: [] })
	})

	it('is total, and bounded, on nesting past the depth cap', () => {
		const node = buildHTMLChain()
		expect(() => htmlToMarkdown(node)).not.toThrow()
		const projected = htmlToMarkdown(node)
		const depth = countQuoteDepth(projected.children[0])
		// The composed cap is html's, not markdown's: html's fold stops descending first,
		// so 200 levels of source project to a bounded chain (its cap plus the root and the
		// node folded AT the cap) — and the serializer, whose own cap is markdown's, stays
		// total over the result rather than agreeing with it.
		expect(depth).toBeGreaterThan(0)
		expect(depth).toBeLessThanOrEqual(MAX_DEPTH + 2)
		expect(() => parseMarkdown(renderMarkdown(projected))).not.toThrow()
	})

	it('is total on a very wide document', () => {
		const children = buildWideHTML()
		expect(htmlToMarkdown({ category: 'document', children }).children).toHaveLength(20_000)
	})

	it('projects an empty document to an empty document', () => {
		expect(htmlToMarkdown({ category: 'document', children: [] })).toEqual({
			element: 'document',
			children: [],
		})
	})
})

describe('htmlToMarkdown — round-trip anchor law', () => {
	it.for(PROJECTION_CORPUS)('re-parses rendered markdown identically for $name', (entry) => {
		const projected = projectHTML(entry.html)
		expect(parseMarkdown(renderMarkdown(projected))).toEqual(projected)
	})

	it('holds for the whole corpus rendered as one document', () => {
		const projected = projectHTML(PROJECTION_CORPUS.map((entry) => entry.html).join(''))
		expect(parseMarkdown(renderMarkdown(projected))).toEqual(projected)
	})
})

describe('htmlToMarkdown — the grand round trip', () => {
	it('carries nested emphasis, alignment, an image, and a link through the grand round trip', () => {
		const source =
			'# Title\n\n_a **c** b_\n\n| Left | Right |\n| :--- | ---: |\n| ![shot](a.png) | [read](/guide) |'
		const canonical =
			'# Title\n\n*a __c__ b*\n\n| Left | Right |\n| :--- | ---: |\n| ![shot](a.png) | [read](/guide) |'
		const projected = htmlToMarkdown(parseHTMLDocument(renderMarkdownHTML(parseMarkdown(source))))
		expect(projected).toEqual(parseMarkdown(source))
		expect(parseMarkdown(renderMarkdown(projected))).toEqual(projected)
		expect(renderMarkdown(projected)).toBe(canonical)
	})

	it('composes every refusal end to end for a hostile document', () => {
		const hostile =
			'<p><a href="javascript:alert(1)">click</a></p><p><img src="data:text/html,alert(1)" alt="shot"></p><script>alert(2)</script>'
		const projected = htmlToMarkdown(parseHTMLDocument(hostile))
		expect(projected).toEqual({
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{ element: 'link', href: '', children: [{ element: 'text', value: 'click' }] },
					],
				},
				{
					element: 'paragraph',
					children: [{ element: 'image', src: '', children: [{ element: 'text', value: 'shot' }] }],
				},
			],
		})
		expect(renderMarkdown(projected)).toBe('[click]()\n\n![shot]()')
		// html's floor REMOVES a URL attribute it refuses rather than emptying it, so the
		// emptied destination does not even reach the output as an attribute.
		expect(renderMarkdownHTML(projected)).toBe('<p><a>click</a></p><p><img alt="shot"></p>')
	})

	it('refuses hostile destinations and unsafe text in a hand-built HTML document', () => {
		const hostile: HTMLDocument = {
			category: 'document',
			children: [
				{
					category: 'element',
					name: 'p',
					attributes: [],
					children: [
						{
							category: 'element',
							name: 'a',
							attributes: [{ name: 'href', value: 'javascript:alert(1)' }],
							children: [{ category: 'text', value: 'text' }],
						},
						{ category: 'text', value: ' ' },
						{
							category: 'element',
							name: 'img',
							attributes: [
								{ name: 'src', value: 'da\u0009ta:text/html,alert(2)' },
								{ name: 'alt', value: 'alt' },
							],
							children: [],
						},
						{
							category: 'element',
							name: 'script',
							attributes: [],
							children: [{ category: 'text', value: 'unsafe text' }],
						},
					],
				},
			],
		}
		const projected = htmlToMarkdown(hostile)

		expect(projected).toEqual({
			element: 'document',
			children: [
				{
					element: 'paragraph',
					children: [
						{ element: 'link', href: '', children: [{ element: 'text', value: 'text' }] },
						{ element: 'text', value: ' ' },
						{ element: 'image', src: '', children: [{ element: 'text', value: 'alt' }] },
					],
				},
			],
		})
		expect(renderMarkdown(projected)).toBe('[text]() ![alt]()')
	})
})

describe('markdown node and scan operations', () => {
	it('projects and renders individual nodes from supplied child results', () => {
		expect(
			projectMarkdownNode({ element: 'paragraph', children: [] }, [
				{ category: 'text', value: 'hi' },
			]),
		).toEqual({
			category: 'element',
			name: 'p',
			attributes: [],
			children: [{ category: 'text', value: 'hi' }],
		})
		expect(renderMarkdownNode({ element: 'paragraph', children: [] }, ['a', 'b'], '', 0)).toBe('ab')
		expect(foldMarkdownNode({ element: 'paragraph', children: [] }, countHandlers, [2, 3])).toBe(6)
	})

	it('inserts one backslash before a closing marker run', () => {
		const heading: MarkdownNode = { element: 'heading', level: 1, children: [] }
		const cases: ReadonlyArray<readonly [string, string]> = [
			['a #', '# a \\#'],
			['a ###', '# a \\###'],
			['#', '# \\#'],
			['\\#', '# \\#'],
			['\\###', '# \\#\\##'],
			['a', '# a'],
			['', '# '],
		]
		for (const [text, rendered] of cases) {
			expect(renderMarkdownNode(heading, [text], '', 0)).toBe(rendered)
		}
	})

	it('renders a code span that only starts with a space at a cost that grows with its length', () => {
		expect(
			measureCostRatio(
				(length) => ` ${'a'.repeat(length)}`,
				(value) => renderMarkdownNode({ element: 'code', value }, [], '', 0),
			),
		).toBeLessThan(COST_RATIO_LIMIT)
	})

	it('pads a code span only where the reader strips a space or joins a backtick', () => {
		for (const [value, rendered] of [
			[' a ', '`  a  `'],
			[' a', '` a`'],
			['a ', '`a `'],
			['  ', '`  `'],
			['`a', '`` `a ``'],
			['a`', '`` a` ``'],
		] as const)
			expect(renderMarkdownNode({ element: 'code', value }, [], '', 0)).toBe(rendered)
	})

	it('renders a level 2 heading that holds code spans with pipes at a cost that grows with its length', () => {
		expect(
			measureCostRatio(
				(length) => `x\n${'`|` '.repeat(length / 4)}\\|-`,
				(text) => renderMarkdownNode({ element: 'heading', level: 2, children: [] }, [text], '', 0),
			),
		).toBeLessThan(COST_RATIO_LIMIT)
	})

	it('renders a heading that holds a marker run at a cost that grows with its length', () => {
		expect(
			measureCostRatio(
				(length) => `${'#'.repeat(length)}x`,
				(text) => renderMarkdownNode({ element: 'heading', level: 1, children: [] }, [text], '', 0),
			),
		).toBeLessThan(COST_RATIO_LIMIT)
	})

	it.each([
		['pipes at the line starts of a cell', '&#10;\\|-', '| a |\n| - |\n| ', ' |'],
		['a run of white-space references', '&#32;', '', 'a'],
		['white-space references at the end of a text', '&#32;', 'a', ''],
		['form feeds at line starts under pipe lines', 'a|b\n&#12;-|-\n', '', ''],
		['paragraph lines that hold a tag', 'a <b>\n', '', ''],
	])('renders %s at a cost that grows with their length', (_, unit, before, after) => {
		expect(
			measureCostRatio(
				(length) => parseMarkdown(before + unit.repeat(Math.ceil(length / unit.length)) + after),
				renderMarkdown,
			),
		).toBeLessThan(COST_RATIO_LIMIT)
	})

	it('retains unchanged nodes and rejects a replacement outside its slot', () => {
		const original: ParagraphNode = { element: 'paragraph', children: [] }
		const text: InlineNode = { element: 'text', value: 'hi' }
		expect(rebuildMarkdownNode(original, [])).toBe(original)
		expect(acceptMarkdownNode(original, original, text)).toBe(original)
		const cell: readonly InlineNode[] = [text]
		const replacement: InlineNode = { element: 'code', value: 'x' }
		const pairs: Array<readonly [InlineNode, InlineNode]> = []
		expect(rebuildMarkdownCell(cell, [replacement].values(), pairs)).toEqual([replacement])
		expect(pairs).toEqual([[text, replacement]])
	})

	it('scans UTF-16 positions, line offsets, and runs', () => {
		expect([...walkMarkdownCharacters('a😀', 0, 3)]).toEqual([
			[0, 'a'],
			[1, '\uD83D'],
			[2, '\uDE00'],
		])
		expect([...walkMarkdownLines(splitLines('a\nb'), 1)]).toEqual([1])
		expect(countMarkdownRun('***x', 0, 4)).toBe(3)
		expect(countMarkdownRun('***x', 0, 2)).toBe(2)
		expect(findFollowingNode([], 0)).toBeUndefined()
		expect(escapeMarkdownText('*x*', false)).toBe('\\*x\\*')
	})

	it('records text provenance and scans one construct without recording its own span', () => {
		const source: MarkdownSource = {
			text: 'a *b*',
			segments: [{ offset: 0, start: 10, end: 15 }],
		}
		const spans = new Map<MarkdownNode, MarkdownSpan>()
		const nodes: InlineNode[] = []
		recordMarkdownText(source, 'a ', 0, 2, spans, nodes)
		expect(nodes).toEqual([{ element: 'text', value: 'a ' }])
		expect([...spans.values()]).toEqual([{ start: 10, end: 12 }])
		const scan = scanMarkdownInline(source, 2, 5, spans, 0)
		expect(scan?.end).toBe(5)
		expect(scan?.node).toEqual({
			element: 'emphasis',
			strong: false,
			children: [{ element: 'text', value: 'b' }],
		})
		expect([...spans.values()]).toEqual([
			{ start: 10, end: 12 },
			{ start: 13, end: 14 },
		])
	})
})

describe('inline derivations', () => {
	it('splits text adjacency while retaining singleton node identities', () => {
		const left: InlineNode = { element: 'text', value: 'a' }
		const right: InlineNode = { element: 'text', value: 'b' }
		const code: InlineNode = { element: 'code', value: 'c' }
		expect(splitTextRuns([left, right, code, left])).toEqual([[left, right], [code], [left]])
		expect(splitTextRuns([])).toEqual([])
		expect(coalesceText([code, left])[0]).toBe(code)
		expect(coalesceText([left])[0]).toBe(left)
	})

	it('trims only the selected inline edge', () => {
		const node: InlineNode = { element: 'text', value: ' a ' }
		expect(trimLeading([node])).toEqual([{ element: 'text', value: 'a ' }])
		expect(trimTrailing([node])).toEqual([{ element: 'text', value: ' a' }])
		expect(trimLeading([{ element: 'text', value: ' ' }, node])).toEqual([node])
		expect(trimTrailing([node, { element: 'text', value: ' ' }])).toEqual([node])
	})

	it.each(SPACE_LOADS)(
		'trims after a run of $name at a cost that grows with its length',
		({ build }) => {
			expect(
				measureCostRatio(
					(length) => `a${build(length)}`,
					(value) => trimTrailing([{ element: 'text', value }]),
				),
			).toBeLessThan(COST_RATIO_LIMIT)
		},
	)

	it('keeps leading text whitespace after a discarded leading break', () => {
		expect(
			normalizeInlines([{ element: 'break' }, { element: 'text', value: ' a' }], true),
		).toEqual([{ element: 'text', value: ' a' }])
	})

	it('joins nonempty segments across whitespace-only break segments', () => {
		expect(
			normalizeInlines(
				[
					{ element: 'text', value: 'a' },
					{ element: 'break' },
					{ element: 'text', value: ' ' },
					{ element: 'break' },
					{ element: 'text', value: 'b' },
				],
				true,
			),
		).toEqual([
			{ element: 'text', value: 'a' },
			{ element: 'break' },
			{ element: 'tag', value: '<br>' },
			{ element: 'text', value: 'b' },
		])
	})

	it('drops trailing whitespace and a trailing break after emphasis', () => {
		const emphasis: InlineNode = {
			element: 'emphasis',
			strong: false,
			children: [{ element: 'text', value: 'a' }],
		}
		expect(
			normalizeInlines([emphasis, { element: 'text', value: ' ' }, { element: 'break' }], true),
		).toEqual([emphasis])
	})

	it('lists direct children in table cell order without descending into them', () => {
		const first: InlineNode = { element: 'text', value: 'head' }
		const last: InlineNode = { element: 'text', value: 'body' }
		const table: TableNode = {
			element: 'table',
			header: [[first]],
			rows: [[[last]]],
			align: [null],
		}
		expect(listChildren(table)).toEqual([first, last])
		expect(listChildren(first)).toEqual([])
	})
})

describe('CommonMark and GFM helper fixes', () => {
	it('computes and strips tab-expanded column indents accurately', () => {
		expect(computeColumnIndent('\tfoo')).toBe(4)
		expect(computeColumnIndent('  \tfoo')).toBe(4)
		expect(stripColumnIndent('\tfoo', 2)).toEqual({ text: '  foo', offset: 1 })
		expect(stripColumnIndent('    foo', 2)).toEqual({ text: '  foo', offset: 2 })
	})

	it('extracts Setext levels, list delimiters, and 0-to-3 indented headings and fences', () => {
		expect(extractSetextLevel('===')).toBe(1)
		expect(extractSetextLevel('---  ')).toBe(2)
		expect(extractSetextLevel('- - -')).toBeUndefined()
		expect(extractSetextLevel('    ---')).toBeUndefined()
		expect(extractListDelimiter('1) a')).toBe(')')
		expect(extractListDelimiter('1. a')).toBe('.')
		expect(extractListDelimiter('* a')).toBe('*')
		expect(extractHeading('    # Too Indented')).toBeUndefined()
		expect(extractFence('    ```ts')).toBeUndefined()
		expect(extractListItem('-')).toEqual({
			ordered: false,
			start: 1,
			content: '',
			indent: 0,
			marker: 2,
		})
	})

	it('splits GFM table rows respecting backslash parity, backtick code spans, and outer pipes', () => {
		expect(splitTableRow('| a \\\\| b |')).toEqual([' a \\\\', ' b '])
		expect(splitTableRow('| `a|b` | c |')).toEqual([' `a|b` ', ' c '])
		expect(splitTableRow('| | a |')).toEqual([' ', ' a '])
		expect(extractHeading('###')).toEqual({ level: 3, text: '', offset: 3 })
	})

	it('scans inline code newline folds, backtick brackets in links, and angle destinations', () => {
		expect(scanCode('`a\nb`', 0, 5)).toEqual({ value: 'a b', end: 5 })
		expect(locateLink('[`a]` b](<hello world>)', 0, 23)).toEqual({
			href: 'hello world',
			close: 7,
			end: 23,
		})
		const link = scanLink('[x](<hello world>)', 0, 18)
		expect(link?.node.href).toBe('hello world')
	})

	it('recognizes all 32 ASCII punctuation escapes and CommonMark emphasis flanking', () => {
		for (const symbol of '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~') {
			expect(isEscapable(symbol)).toBe(true)
			expect(unescapeText(`\\${symbol}`)).toBe(symbol)
		}
		expect(scanInline('foo_bar_baz', 0, 11)).toEqual([{ element: 'text', value: 'foo_bar_baz' }])
		expect(locateEmphasis('***abc***', 0, 9)).toEqual({
			strong: false,
			open: 1,
			close: 8,
			end: 9,
		})
	})

	it('scans pathological alternating emphasis in linear time without backtracking', () => {
		const pathological = '*a _b '.repeat(1000)
		const start = performance.now()
		const nodes = coalesceText(scanInline(pathological, 0, pathological.length))
		const elapsed = performance.now() - start
		expect(elapsed).toBeLessThan(50)
		expect(nodes).toEqual([{ element: 'text', value: pathological }])
	})
})

describe('layout helpers', () => {
	it('unwraps soft-hyphenated and wrapped lines while keeping segment provenance', () => {
		const raw = 'First speci-\nfication line\ncontinues here'
		const unwrapped = unwrapLayoutSources(splitLines(raw))
		expect(unwrapped.text).toBe('First specification line continues here')
		const firstWordStart = unwrapped.text.indexOf('specification')
		const span = projectMarkdownSpan(
			unwrapped,
			firstWordStart,
			firstWordStart + 'specification'.length,
		)
		expect(span).toEqual({ start: 6, end: 21 })
	})

	it('extracts outline markers across bullets, decimals, alphas, and Roman numerals', () => {
		const first = splitLines('  [12] Item body')[0]
		const second = splitLines('    iv. Sub-item')[0]
		const third = splitLines('    c) Third alpha')[0]
		if (!first || !second || !third) throw new Error('expected outline fixture lines')
		expect(extractOutlineMarker(first)?.marker).toMatchObject({
			text: '[12]',
			format: 'decimal',
			delimiter: '[]',
			ordinal: 12,
			indent: 2,
		})
		expect(extractOutlineMarker(second)?.marker).toMatchObject({
			text: 'iv.',
			format: 'lowerRoman',
			delimiter: '.',
			ordinal: 4,
			indent: 4,
		})
		expect(extractOutlineMarker(third)?.marker).toMatchObject({
			text: 'c)',
			format: 'lowerAlpha',
			delimiter: ')',
			ordinal: 3,
			indent: 4,
		})
	})

	it('keeps the text before a line separator in outline content', () => {
		for (const [text, content] of [
			['- ab\u2028cd', 'ab\u2028cd'],
			['(2) ab\u2028cd', 'ab\u2028cd'],
			['iv. ab\u2029cd', 'ab\u2029cd'],
		] as const) {
			const source: MarkdownSource = {
				text,
				segments: [{ offset: 0, start: 0, end: text.length }],
			}
			expect(extractOutlineMarker(source)?.content.text).toBe(content)
		}
	})

	it('reads the title of a division line with zero, one, and two trailing spaces', () => {
		const titles = ['Part I', 'Part I ', 'Part I  ', 'Part I Harbor'].map(
			(text) =>
				extractSectionHeader({
					text,
					segments: [{ offset: 0, start: 0, end: text.length }],
				})?.title.text,
		)
		expect(titles).toEqual(['Part I', undefined, '', 'Harbor'])
	})

	it('keeps a line separator in the title of a division and of a dotted line', () => {
		for (const text of ['Part I a\u2028b', '2.1. a\u2029b']) {
			const source: MarkdownSource = {
				text,
				segments: [{ offset: 0, start: 0, end: text.length }],
			}
			expect(extractSectionHeader(source)?.title.text).toBe(text.slice(-3))
		}
	})

	it.each(SPACE_LOADS)(
		'reads a division line that holds a run of $name at a cost that grows with its length',
		({ build }) => {
			expect(
				measureCostRatio(
					(length) => `Part I ${build(length)}`,
					(text) => extractSectionHeader({ text, segments: [] }),
				),
			).toBeLessThan(COST_RATIO_LIMIT)
		},
	)

	it.each(SPACE_LOADS)(
		'reads a dotted line that holds a run of $name at a cost that grows with its length',
		({ build }) => {
			expect(
				measureCostRatio(
					(length) => `2.1 ${build(length)}`,
					(text) => extractSectionHeader({ text, segments: [] }),
				),
			).toBeLessThan(COST_RATIO_LIMIT)
		},
	)

	it('matches a ratio in a digit run at a cost that grows with its length', () => {
		expect(LAYOUT_RATIO_PATTERN.test('8 / 12')).toBe(true)
		expect(LAYOUT_RATIO_PATTERN.test('a / 12')).toBe(true)
		expect(LAYOUT_RATIO_PATTERN.test('8 / a')).toBe(true)
		expect(LAYOUT_RATIO_PATTERN.test('a / b')).toBe(false)
		expect(LAYOUT_RATIO_PATTERN.test('8/12')).toBe(false)
		expect(
			measureCostRatio(
				(length) => '1'.repeat(length),
				(text) => LAYOUT_RATIO_PATTERN.test(text),
			),
		).toBeLessThan(COST_RATIO_LIMIT)
	})

	it('extracts section headers, forward and rotated pairs, cards, stacked blocks, and tables', () => {
		const partLines = splitLines('Part II Architecture')
		const firstPart = partLines[0]
		if (!firstPart) throw new Error('expected part line')
		expect(extractSectionHeader(firstPart)?.level).toBe(1)

		const pairLines = splitLines('Max Latency: 12 ms\n540 req/s -- Throughput')
		if (!pairLines[0] || !pairLines[1]) throw new Error('expected pair lines')
		expect(extractLayoutPair(pairLines[0])).toMatchObject({ direction: 'forward' })
		expect(extractLayoutPair(pairLines[1])).toMatchObject({ direction: 'rotated' })
		const urlLine = splitLines('https://orkestrel.dev:8080/path')[0]
		if (!urlLine) throw new Error('expected url line')
		expect(extractLayoutPair(urlLine)).toBeUndefined()

		const card = collectLayoutCard(splitLines('Status\nReady'), 0, 4)
		expect(card?.card.structure).toBe('card')

		const stacked = collectLayoutStacked(
			splitLines('Latency\nThroughput\nMeasured under steady load.\n12 ms\n540 req/s'),
			0,
		)
		expect(stacked?.stacked.interrupted).toBe(true)
		expect(stacked?.stacked.entries).toHaveLength(2)

		const wsTable = collectLayoutWhitespaceTable(
			splitLines('Metric      Target\nLatency     12 ms\nThroughput  540 req/s'),
			0,
		)
		expect(wsTable?.table.format).toBe('whitespace')
		expect(wsTable?.table.rows).toHaveLength(2)

		expect(
			collectLayoutStacked(
				splitLines('Metric      Target\nLatency     12 ms\nThroughput  540 req/s'),
				0,
			),
		).toBeUndefined()
		expect(isLayoutLabel('78 kg')).toBe(false)
		expect(isLayoutLabel('$120')).toBe(false)
		expect(isLayoutLabel('Net mass')).toBe(true)

		const noBlankStacked = collectLayoutStacked(splitLines('A\nB\n10\n20'), 0)
		expect(noBlankStacked?.stacked.interrupted).toBe(false)
		expect(noBlankStacked?.stacked.entries.map((entry) => entry.value.text)).toEqual(['10', '20'])

		const splitLabelStacked = collectLayoutStacked(splitLines('A\nNote.\nB\n10\n20'), 0)
		expect(splitLabelStacked?.stacked.interrupted).toBe(true)
		expect(splitLabelStacked?.stacked.entries.map((entry) => entry.label.text)).toEqual(['A', 'B'])
		expect(splitLabelStacked?.stacked.entries.map((entry) => entry.value.text)).toEqual([
			'10',
			'20',
		])

		const pipeTable = collectLayoutPipeTable(splitLines('| a | b |\n| - | - |\n| 1 | 2 |'), 0)
		expect(pipeTable.table.format).toBe('pipe')

		const outline = collectLayoutOutline(splitLines('- top\n  1. child'), 0, 4)
		expect(outline.outline.entries).toHaveLength(1)
	})

	it('rejects decimal measurements and invalid dotted indices in extractSectionHeader while keeping real headings', () => {
		for (const nonHeading of [
			'9.7 meters',
			'35.2 percent;',
			'12.50 USD',
			'24.0 C',
			'12.5 kPa',
			'72.4 dB',
			'0.5 kg',
			'0.5 Overview',
			'00.1 Overview',
			'1.01 Overview',
			'1234.5 Overview',
			'1.2 Title -- Value',
			'2.1 Value: 42',
			'2.1 First, rest',
		]) {
			const line = splitLines(nonHeading)[0]
			if (!line) throw new Error('expected line')
			expect(extractSectionHeader(line)).toBeUndefined()
		}

		for (const heading of [
			'2.1 Overview',
			'1.0 Summary',
			'2.1 API Reference',
			'1.2.3 Scope',
			'2.1. API',
			'2.1) Notes',
			'1.0.0 Release',
		]) {
			const line = splitLines(heading)[0]
			if (!line) throw new Error('expected heading line')
			expect(extractSectionHeader(line)).toBeDefined()
		}
	})

	it('rejects arithmetic/arrow labels and refuses outline, pair, heading, or separator lines inside collectLayoutStacked', () => {
		for (const badLabel of ['a = 1', 'a - 1', 'a -> 1', '8 / 12 units']) {
			expect(isLayoutLabel(badLabel)).toBe(false)
		}
		expect(isLayoutLabel('A / B')).toBe(true)
		expect(isLayoutLabel('Net mass')).toBe(true)

		for (const candidate of [
			'- first\n- second\n10\n20',
			'Header A\nHeader B\n- first\n- second',
			'Header A\nHeader B\n(1) first\n(2) second',
			'Header A\nHeader B\nKey: 10\n20',
			'Header A\nHeader B\n10 -- Key\n20',
			'Header A\nHeader B\nx = 5\ny = 6',
			'Header A\nHeader B\nalpha - beta\ngamma — delta',
			'Header A\nHeader B\nsource -> target\nnext -> final',
			'Header A\n1.0 Summary of next section.\n10\n20',
			'Header A\nKey: 10\nHeader B\n10\n20',
		]) {
			expect(collectLayoutStacked(splitLines(candidate), 0)).toBeUndefined()
		}
	})

	it('admits indexed rows and single-row blank-line grids in collectLayoutWhitespaceTable while rejecting two-column prose and broken colon pairs', () => {
		const indexedTable = collectLayoutWhitespaceTable(
			splitLines('Serial      70969\n\n(a) Mass    12 kg\n\n(b) Span    4 m\n\nTrailing prose.'),
			0,
		)
		expect(indexedTable?.table.format).toBe('whitespace')
		expect(indexedTable?.table.rows).toHaveLength(2)
		expect(indexedTable?.next).toBe(5)

		const nonMergedTwoTables = collectLayoutWhitespaceTable(
			splitLines('Alpha   10\nBeta    20\n\nGamma   30\nDelta   40'),
			0,
		)
		expect(nonMergedTwoTables?.table.rows).toHaveLength(1)
		expect(nonMergedTwoTables?.next).toBe(2)

		expect(
			collectLayoutWhitespaceTable(
				splitLines('Alpha: 10 m.    Beta: 20 m.\nGamma: 30 m.    Delta: 40 m.'),
				0,
			),
		).toBeUndefined()

		for (const badPair of [
			'Note - Metric: 10 m',
			'Alpha: 10. Beta:',
			'Alpha: 10. Beta: 20',
			'63.3 pct. Recorded span: 14 ms.',
			'59.9 pct; Recorded span: 14 ms.',
			'Alpha: 728 pts. Beta metric',
		]) {
			const line = splitLines(badPair)[0]
			if (!line) throw new Error('expected pair line')
			expect(extractLayoutPair(line)).toBeUndefined()
		}
		const goodPairA = splitLines('Timeout: 30 s')[0]
		const goodPairB = splitLines('Max Latency: 12 ms')[0]
		const goodPairC = splitLines('Note: First. Second.')[0]
		if (!goodPairA || !goodPairB || !goodPairC) throw new Error('expected valid pair lines')
		expect(extractLayoutPair(goodPairA)).toMatchObject({ direction: 'forward' })
		expect(extractLayoutPair(goodPairB)).toMatchObject({ direction: 'forward' })
		expect(extractLayoutPair(goodPairC)).toMatchObject({ direction: 'forward' })
	})

	it('collects blank-line-separated 2-column, 3/4-column headed, and interrupted split-label stacks', () => {
		const twoColBlank = collectLayoutStacked(
			splitLines(
				[
					'Batch',
					'',
					'Code',
					'',
					'Peak load',
					'',
					'Target span',
					'',
					'Mode flag',
					'',
					'70969',
					'',
					'70966',
					'',
					'10.7 m',
					'',
					'97 m',
					'',
					'nominal',
				].join('\n'),
			),
			0,
		)
		expect(twoColBlank?.stacked.interrupted).toBe(false)
		expect(twoColBlank?.stacked.entries.map((entry) => entry.label.text)).toEqual([
			'Batch',
			'Code',
			'Peak load',
			'Target span',
			'Mode flag',
		])
		expect(twoColBlank?.stacked.entries.map((entry) => entry.value.text)).toEqual([
			'70969',
			'70966',
			'10.7 m',
			'97 m',
			'nominal',
		])

		const fourColHeaded = collectLayoutStacked(
			splitLines(
				[
					'Code',
					'ID-A',
					'ID-B',
					'ID-C',
					'ID-D',
					'ID-E',
					'Metric',
					'Peak rate',
					'Queue depth',
					'Window span',
					'Window span',
					'Health state',
					'Value',
					'25103',
					'6572',
					'14',
					'39',
					'valid',
					'Unit',
					'ops',
					'ops',
					'ms',
					'ms',
				].join('\n\n'),
			),
			0,
		)
		expect(fourColHeaded?.stacked.interrupted).toBe(false)
		expect(fourColHeaded?.stacked.entries.map((entry) => entry.label.text)).toEqual([
			'Peak rate',
			'Queue depth',
			'Window span',
			'Window span',
			'Health state',
		])
		expect(fourColHeaded?.stacked.entries.map((entry) => entry.value.text)).toEqual([
			'25103',
			'6572',
			'14',
			'39',
			'valid',
		])

		const threeColHeaded = collectLayoutStacked(
			splitLines(
				[
					'Metric',
					'Peak rate',
					'Queue depth',
					'Window span',
					'Value',
					'120',
					'45',
					'14',
					'Unit',
					'ops',
					'ops',
					'ms',
				].join('\n\n'),
			),
			0,
		)
		expect(threeColHeaded?.stacked.interrupted).toBe(false)
		expect(threeColHeaded?.stacked.entries.map((entry) => entry.label.text)).toEqual([
			'Peak rate',
			'Queue depth',
			'Window span',
		])
		expect(threeColHeaded?.stacked.entries.map((entry) => entry.value.text)).toEqual([
			'120',
			'45',
			'14',
		])

		const splitBlank = collectLayoutStacked(
			splitLines(
				[
					'ID',
					'Code',
					'Routine batches stretched over 28 to 51 ms.',
					'Metric A',
					'Metric B',
					'10',
					'20',
					'30 m',
					'40 m',
				].join('\n\n'),
			),
			0,
		)
		expect(splitBlank?.stacked.interrupted).toBe(true)
		expect(splitBlank?.stacked.entries.map((entry) => entry.label.text)).toEqual([
			'ID',
			'Code',
			'Metric A',
			'Metric B',
		])
		expect(splitBlank?.stacked.entries.map((entry) => entry.value.text)).toEqual([
			'10',
			'20',
			'30 m',
			'40 m',
		])
	})

	it('walks and flattens LayoutTreeNodes iteratively within MARKDOWN_MAX_DEPTH', () => {
		const seen: string[] = []
		const sample = {
			structure: 'section' as const,
			level: 1,
			title: { text: 'Top', segments: [] },
			children: [
				{
					structure: 'paragraph' as const,
					source: { text: 'Body', segments: [] },
				},
			],
		}
		walkLayoutNodes(sample, (node) => seen.push(node.structure))
		expect(seen).toEqual(['section', 'paragraph'])
		expect(flattenLayoutText(sample)).toBe('Top\nBody')
	})

	it('extracts double-colon and bracket-arrow pairs, bare pipe tables, and comma tables', () => {
		const bracketArrow = splitLines('[metric_load] => 356.9')[0]
		const plainArrow = splitLines('metric_rate => 173.4')[0]
		const doubleColon = splitLines('metric_temp :: 307.4')[0]
		const multiLedger = splitLines('metric_temp :: 307.4 | metric_load :: 637')[0]
		const numberedBracket = splitLines('[1] => heading')[0]
		if (!bracketArrow || !plainArrow || !doubleColon || !multiLedger || !numberedBracket) {
			throw new Error('expected test lines')
		}
		expect(extractLayoutPair(bracketArrow)).toMatchObject({
			structure: 'pair',
			direction: 'forward',
			label: { text: 'metric_load' },
			value: { text: '356.9' },
		})
		expect(extractLayoutPair(plainArrow)).toMatchObject({
			structure: 'pair',
			direction: 'forward',
			label: { text: 'metric_rate' },
			value: { text: '173.4' },
		})
		expect(extractLayoutPair(doubleColon)).toMatchObject({
			structure: 'pair',
			direction: 'forward',
			label: { text: 'metric_temp' },
			value: { text: '307.4' },
		})
		expect(extractLayoutPair(multiLedger)).toBeUndefined()
		expect(extractLayoutPair(numberedBracket)).toBeUndefined()
		expect(isLayoutLabel('metric_temp :: 307.4')).toBe(false)
		expect(isLayoutLabel('[metric_load] => 356.9')).toBe(false)

		const barePipeLines = splitLines('Period | Group A | Group B\n2013 | 120 | 45\n2014 | 150 | 60')
		expect(isBarePipeTableStart(barePipeLines, 0)).toBe(true)
		const barePipeTable = collectLayoutPipeTable(barePipeLines, 0)
		expect(barePipeTable.table.format).toBe('pipe')
		expect(barePipeTable.table.header.map((c) => c.text)).toEqual(['Period', 'Group A', 'Group B'])
		expect(barePipeTable.table.rows).toHaveLength(2)
		expect(barePipeTable.next).toBe(3)

		expect(isBarePipeTableStart(splitLines('a :: 1 | b :: 2\nc :: 3 | d :: 4'), 0)).toBe(false)
		expect(isBarePipeTableStart(splitLines('Item 10 | Note 20'), 0)).toBe(false)

		const commaLines = splitLines(
			'field,measured,unit\nmetric_load,"1,250",kg\nmetric_flow,222.1,L',
		)
		const commaTable = collectLayoutCommaTable(commaLines, 0)
		expect(commaTable?.table.format).toBe('comma')
		expect(commaTable?.table.header.map((c) => c.text)).toEqual(['field', 'measured', 'unit'])
		expect(commaTable?.table.rows.map((r) => r.map((c) => c.text))).toEqual([
			['metric_load', '1,250', 'kg'],
			['metric_flow', '222.1', 'L'],
		])
		const quotedCell = commaTable?.table.rows[0]?.[1]
		if (quotedCell === undefined) throw new Error('expected unquoted CSV cell')
		const quotedSpan = projectMarkdownSpan(quotedCell, 0, quotedCell.text.length)
		expect(quotedSpan).toBeDefined()
		expect(
			'field,measured,unit\nmetric_load,"1,250",kg\nmetric_flow,222.1,L'.slice(
				quotedSpan?.start,
				quotedSpan?.end,
			),
		).toBe('1,250')
		expect(commaTable?.next).toBe(3)

		const quotedCsv = collectLayoutCommaTable(
			splitLines('"Slot","1 unit","2 units"\n"Alpha","12","24"\n"Beta","15","30"'),
			0,
		)
		expect(quotedCsv?.table.header.map((c) => c.text)).toEqual(['Slot', '1 unit', '2 units'])
		expect(quotedCsv?.table.rows.map((r) => r.map((c) => c.text))).toEqual([
			['Alpha', '12', '24'],
			['Beta', '15', '30'],
		])

		const quotedPunctCsv = collectLayoutCommaTable(
			splitLines(
				'"Label","Note; detail","Score"\n"Item A","Note; ok.","10"\n"Item B","Check.","20"',
			),
			0,
		)
		expect(quotedPunctCsv?.table.rows).toHaveLength(2)
		expect(collectLayoutCommaTable(splitLines('"1","2"\n"10","20"\n"30","40"'), 0)).toBeUndefined()
		expect(collectLayoutCommaTable(splitLines('a;b,10\nc,20\nd,30'), 0)).toBeUndefined()

		expect(collectLayoutCommaTable(splitLines('a,b\nalpha,beta\ngamma,delta'), 0)).toBeUndefined()
		expect(collectLayoutCommaTable(splitLines('k: 1, m: 2\na,10\nb,20'), 0)).toBeUndefined()
	})

	it('leaves a header line that holds an LF to the tokenizer', () => {
		const lines: readonly MarkdownSource[] = [
			joinSources(splitLines('a,b\nload,1'), '\n'),
			{ text: 'x,2', segments: [] },
			{ text: 'y,3', segments: [] },
		]
		const result = collectLayoutCommaTable(lines, 0)
		expect(result?.table.format).toBe('comma')
		expect(result?.table.header.map((c) => c.text)).toEqual(['a', 'b'])
		expect(result?.table.rows.map((r) => r.map((c) => c.text))).toEqual([
			['load', '1'],
			['x', '2'],
		])
		expect(result?.next).toBe(3)
	})

	it('leaves a second line that holds an LF to the tokenizer', () => {
		const lines: readonly MarkdownSource[] = [
			{ text: 'a,b', segments: [] },
			{ text: 'load,1\nx,2', segments: [] },
			{ text: 'y,3', segments: [] },
		]
		const result = collectLayoutCommaTable(lines, 0)
		expect(result?.table.header.map((c) => c.text)).toEqual(['a', 'b'])
		expect(result?.table.rows.map((r) => r.map((c) => c.text))).toEqual([
			['load', '1'],
			['x', '2'],
		])
		expect(result?.next).toBe(3)
	})

	it('parses a comma table from supplied lines that hold an LF', () => {
		const blocks = parseLayoutBlocks(
			[
				joinSources(splitLines('a,b\nload,1'), '\n'),
				{ text: 'x,2', segments: [] },
				{ text: 'y,3', segments: [] },
			],
			0,
		)
		expect(blocks).toMatchObject([
			{
				structure: 'table',
				format: 'comma',
				header: [{ text: 'a' }, { text: 'b' }],
				rows: [
					[{ text: 'load' }, { text: '1' }],
					[{ text: 'x' }, { text: '2' }],
				],
			},
		])
	})

	it('admits bare pipe tables with leading-pipe empty-first-cell headers and single-blank-line numeric cards', () => {
		const singleGapHeader = splitLines(
			' | 2021 | 2022\nmetric alpha ( units ) | 120 | 145\nmetric beta | 88 | 92',
		)
		expect(isBarePipeTableStart(singleGapHeader, 0)).toBe(true)
		const singleGapTable = collectLayoutPipeTable(singleGapHeader, 0)
		expect(singleGapTable.table.header.map((c) => c.text)).toEqual(['', '2021', '2022'])
		expect(singleGapTable.table.rows).toHaveLength(2)

		const doubleGapHeader = splitLines(
			' |  | 2021 | 2022\nsensor_a ( $ /unit ) | $ 12.50 | $ 14.00 | $ 16.25',
		)
		expect(isBarePipeTableStart(doubleGapHeader, 0)).toBe(true)
		const doubleGapTable = collectLayoutPipeTable(doubleGapHeader, 0)
		expect(doubleGapTable.table.header.map((c) => c.text)).toEqual(['', '', '2021', '2022'])
		expect(doubleGapTable.table.rows[0]?.map((c) => c.text)).toEqual([
			'sensor_a ( $ /unit )',
			'$ 12.50',
			'$ 14.00',
			'$ 16.25',
		])

		const emptyCornerWrapped = splitLines(
			' |  | Cycle | \n | 2019 | 2018 | 2017\nSection: |  |  | \nMetric A | 10 | 20 | 30',
		)
		expect(isBarePipeTableStart(emptyCornerWrapped, 0)).toBe(true)
		const emptyCornerTable = collectLayoutPipeTable(emptyCornerWrapped, 0)
		expect(emptyCornerTable.table.header.map((c) => c.text)).toEqual(['', '', 'Cycle', ''])
		expect(emptyCornerTable.table.rows.map((r) => r.map((c) => c.text))).toEqual([
			['', '2019', '2018', '2017'],
			['Section:', '', '', ''],
			['Metric A', '10', '20', '30'],
		])

		const trailingEmptySection = splitLines(' | 2009 | 2008\nSection: |  | \nMetric A | 100 | 90')
		expect(isBarePipeTableStart(trailingEmptySection, 0)).toBe(true)
		expect(collectLayoutPipeTable(trailingEmptySection, 0).table.rows).toHaveLength(2)

		const uniformWrapped = splitLines('| Metric | Value |\n| Alpha | 10 |')
		expect(isBarePipeTableStart(uniformWrapped, 0)).toBe(true)
		expect(collectLayoutPipeTable(uniformWrapped, 0).table.header.map((c) => c.text)).toEqual([
			'Metric',
			'Value',
		])

		expect(isBarePipeTableStart(splitLines('| a | b |\n1 | 2 | 3'), 0)).toBe(false)
		expect(isBarePipeTableStart(splitLines(' | a | b\n| 1 | 2 | 3'), 0)).toBe(false)
		expect(isBarePipeTableStart(splitLines(' | 2021 | 2022\nmetric | 100'), 0)).toBe(false)
		expect(
			collectLayoutPipeTable(splitLines(' | 2021 | 2022\nmetric | 100'), 0).table.header.map(
				(c) => c.text,
			),
		).toEqual(['', '2021', '2022'])

		const indexedWorksheet = collectLayoutStacked(
			splitLines(
				[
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
				].join('\n'),
			),
			0,
		)
		expect(indexedWorksheet?.stacked.interrupted).toBe(true)
		expect(indexedWorksheet?.stacked.entries.map((e) => e.label.text)).toEqual([
			'Total output',
			'(a) Primary load',
			'(b) Backup load',
		])
		expect(indexedWorksheet?.stacked.entries.map((e) => e.value.text)).toEqual([
			'120 kg',
			'45 kg',
			'165 kg',
		])
		expect(indexedWorksheet?.next).toBe(13)

		const indexedBeforeHeading = collectLayoutStacked(
			splitLines(
				[
					'Total output',
					'(a) Primary load',
					'(b) Backup load',
					'Measured across the standard baseline window.',
					'120 kg',
					'45 kg',
					'165 kg',
					'## Summary',
				].join('\n\n'),
			),
			0,
		)
		expect(indexedBeforeHeading?.stacked.interrupted).toBe(true)
		expect(indexedBeforeHeading?.next).toBe(13)
		expect(
			collectLayoutStacked(splitLines('(a) First\n(b) Second\nNote here.\n10\n20'), 0),
		).toBeUndefined()

		const blankCardLines = splitLines('PEAK FLOW\n\n240 L/s\n\nCYCLE SPAN\n\n38 hours')
		const firstBlankCard = collectLayoutCard(blankCardLines, 0, 4)
		expect(firstBlankCard?.card).toMatchObject({
			structure: 'card',
			label: { text: 'PEAK FLOW' },
			value: { text: '240 L/s' },
		})
		expect(firstBlankCard?.next).toBe(3)
		const secondBlankCard = collectLayoutCard(blankCardLines, 4, 4)
		expect(secondBlankCard?.card).toMatchObject({
			structure: 'card',
			label: { text: 'CYCLE SPAN' },
			value: { text: '38 hours' },
		})
		expect(secondBlankCard?.next).toBe(7)

		for (const rejected of [
			'STATUS\n\nnominal',
			'LIMIT\n\n10 units above baseline threshold',
			'LIMIT\n\n\n10 kg',
			'LIMIT\n\n10 kg\nnext',
			'LIMIT\n\n10 kg.',
			'LIMIT\n\n1. First item',
			'LIMIT\n\n1.0 Overview',
			'LIMIT\n\n10: 20',
		]) {
			expect(collectLayoutCard(splitLines(rejected), 0, 4)).toBeUndefined()
		}

		const wrappedPipeSource = [
			'57 units | Primary label',
			'46 units | Secondary',
			'label.',
			'18 units | Tertiary metric',
		].join('\n')
		const wrappedPipeLines = splitLines(wrappedPipeSource)
		expect(isBarePipeTableStart(wrappedPipeLines, 0)).toBe(true)
		const wrappedPipeTable = collectLayoutPipeTable(wrappedPipeLines, 0)
		expect(wrappedPipeTable.table.rows.map((r) => r.map((c) => c.text))).toEqual([
			['46 units', 'Secondary label.'],
			['18 units', 'Tertiary metric'],
		])
		expect(wrappedPipeTable.next).toBe(4)
		const mergedCell = wrappedPipeTable.table.rows[0]?.[1]
		if (mergedCell === undefined) throw new Error('expected wrapped pipe continuation cell')
		expect(projectMarkdownSpan(mergedCell, 0, mergedCell.text.length)).toEqual({
			start: wrappedPipeSource.indexOf('Secondary'),
			end: wrappedPipeSource.indexOf('label.') + 'label.'.length,
		})

		const hyphenPipeLines = splitLines('Summary | Value\nAlpha | 10\n- remainder | 25\nTotal | 35')
		const hyphenPipeTable = collectLayoutPipeTable(hyphenPipeLines, 0)
		expect(hyphenPipeTable.table.rows.map((r) => r.map((c) => c.text))).toEqual([
			['Alpha', '10'],
			['- remainder', '25'],
			['Total', '35'],
		])
		expect(hyphenPipeTable.next).toBe(4)

		const gfmListInterrupt = splitLines(
			'| Item | Value |\n| --- | --- |\n| Alpha | 10 |\n- Beta | 20',
		)
		expect(collectLayoutPipeTable(gfmListInterrupt, 0).table.rows).toHaveLength(1)

		const wrappedIndexedStack = collectLayoutStacked(
			splitLines(
				[
					'Code',
					'Index',
					'(a) Measured vessel',
					'temperature',
					'(b) Measured vessel mass',
					'Routine inspection note recorded across the baseline window.',
					'101',
					'202',
					'8.5 C',
					'400 kg',
				].join('\n'),
			),
			0,
		)
		expect(wrappedIndexedStack?.stacked.interrupted).toBe(true)
		expect(wrappedIndexedStack?.stacked.entries.map((e) => e.label.text)).toEqual([
			'Code',
			'Index',
			'(a) Measured vessel temperature',
			'(b) Measured vessel mass',
		])
		expect(wrappedIndexedStack?.stacked.entries.map((e) => e.value.text)).toEqual([
			'101',
			'202',
			'8.5 C',
			'400 kg',
		])

		const lowercaseSeparateLabels = collectLayoutStacked(
			splitLines(
				[
					'alpha',
					'beta',
					'(a) gamma',
					'Note spanning across the standard baseline window.',
					'1',
					'2',
					'3',
				].join('\n'),
			),
			0,
		)
		expect(lowercaseSeparateLabels?.stacked.entries.map((e) => e.label.text)).toEqual([
			'alpha',
			'beta',
			'(a) gamma',
		])

		const multilineCsvSource = [
			'"Code","Cycle',
			'span","Notes"',
			'"Item',
			'alpha","12","Says ""ok"" here"',
			'"Item beta","24","Standard"',
		].join('\n')
		const multilineCsv = collectLayoutCommaTable(splitLines(multilineCsvSource), 0)
		expect(multilineCsv?.table.header.map((c) => c.text)).toEqual(['Code', 'Cycle span', 'Notes'])
		expect(multilineCsv?.table.rows.map((r) => r.map((c) => c.text))).toEqual([
			['Item alpha', '12', 'Says "ok" here'],
			['Item beta', '24', 'Standard'],
		])
		expect(multilineCsv?.next).toBe(5)
		const csvNumCell = multilineCsv?.table.rows[0]?.[1]
		if (csvNumCell === undefined) throw new Error('expected csv numeric cell')
		expect(projectMarkdownSpan(csvNumCell, 0, csvNumCell.text.length)).toEqual({
			start: multilineCsvSource.indexOf('12'),
			end: multilineCsvSource.indexOf('12') + 2,
		})

		const numberedBarePipeLines = splitLines(
			[
				'10. Section summary |  | ',
				' | 2021 | 2022',
				'1. Group Alpha | 100 | 120',
				'2. Group Beta | 80 | 95',
			].join('\n'),
		)
		expect(isBarePipeTableStart(numberedBarePipeLines, 0)).toBe(true)
		const numberedBarePipe = collectLayoutPipeTable(numberedBarePipeLines, 0)
		expect(numberedBarePipe.table.rows.map((r) => r.map((c) => c.text))).toEqual([
			['', '2021', '2022'],
			['1. Group Alpha', '100', '120'],
			['2. Group Beta', '80', '95'],
		])
		expect(isBarePipeTableStart(splitLines('1. a | b\n2. c | d'), 0)).toBe(false)

		const wrappedWsLines = splitLines(
			[
				'Field label                    Value      Unit',
				'Primary',
				'span                   120        meters',
				'Secondary span                 85         meters',
			].join('\n'),
		)
		const wrappedWs = collectLayoutWhitespaceTable(wrappedWsLines, 0, 4)
		expect(wrappedWs?.table.rows.map((r) => r.map((c) => c.text))).toEqual([
			['Primary span', '120', 'meters'],
			['Secondary span', '85', 'meters'],
		])
		expect(wrappedWs?.next).toBe(4)

		const trailingScalarStack = collectLayoutStacked(
			splitLines(
				[
					'Code',
					'Index',
					'Routine note spanning the baseline window.',
					'Metric A',
					'Metric B',
					'Status flag',
					'101',
					'202',
					'50 kg',
					'75 kg',
					'yes',
				].join('\n'),
			),
			0,
		)
		expect(trailingScalarStack?.stacked.interrupted).toBe(true)
		expect(trailingScalarStack?.stacked.entries.map((e) => [e.label.text, e.value.text])).toEqual([
			['Code', '101'],
			['Index', '202'],
			['Metric A', '50 kg'],
			['Metric B', '75 kg'],
			['Status flag', 'yes'],
		])
	})

	it('collects layout definition lines outside fences and paragraphs that hold an address', () => {
		const lines = [
			'[ref]: https://example.dev/guide "Guide"',
			'```md',
			'[fenced]: https://ignored.example',
			'```',
			'Paragraph line',
			'[after]: https://not-consumed.example',
			'',
			'[Label]: 42',
			'[Amount]: <42>',
		]
		expect([...collectLayoutDefinitions(splitLines(lines.join('\n')))]).toEqual([0])
		expect([...collectLayoutDefinitions(splitLines('[Amount]: <42>\n[url]: /a'))]).toEqual([0, 1])
	})

	it('scans delimited records with exact UTF-16 provenance across escape modes', () => {
		const raw = 'alpha,"beta""two","gamma\\\\three"\n10,20,30\n'
		const source = { text: raw, segments: [{ offset: 0, start: 0, end: raw.length }] }
		const first = scanDelimitedRecord(source, 0)
		expect(first?.cells.map((c) => c.text)).toEqual(['alpha', 'beta"two', 'gamma\\\\three'])
		expect(first?.errors).toBe(0)
		const cell0 = first?.cells[0]
		const cell1 = first?.cells[1]
		if (cell0 === undefined || cell1 === undefined) throw new Error('expected first csv cells')
		expect(projectMarkdownSpan(cell0, 0, cell0.text.length)).toEqual({ start: 0, end: 5 })
		expect(projectMarkdownSpan(cell1, 0, cell1.text.length)).toEqual({ start: 7, end: 16 })

		const bsRaw = '"left \\"mid\\"","tail"\n'
		const bsSource = { text: bsRaw, segments: [{ offset: 0, start: 0, end: bsRaw.length }] }
		const bsRec = scanDelimitedRecord(bsSource, 0, { escape: 'backslash' })
		expect(bsRec?.cells.map((c) => c.text)).toEqual(['left "mid"', 'tail'])
		expect(bsRec?.errors).toBe(0)
		const bsCell0 = bsRec?.cells[0]
		if (bsCell0 === undefined) throw new Error('expected backslash csv cell')
		expect(projectMarkdownSpan(bsCell0, 0, bsCell0.text.length)).toEqual({ start: 1, end: 13 })
	})

	it('extracts delimited TSV and long CSV blocks while refusing unquoted semicolons', () => {
		const quotedTsv = [
			'"Region, North"\t"Quantity"\t"Rate"',
			'"Sector A"\t"120"\t"4.5"',
			'"Sector B"\t"140"\t"5.0"',
		].join('\n')
		const tsvResult = collectLayoutCommaTable(splitLines(quotedTsv), 0)
		expect(tsvResult?.table.format).toBe('tab')
		expect(tsvResult?.table.header.map((c) => c.text)).toEqual([
			'Region, North',
			'Quantity',
			'Rate',
		])
		expect(tsvResult?.table.rows.map((r) => r.map((c) => c.text))).toEqual([
			['Sector A', '120', '4.5'],
			['Sector B', '140', '5.0'],
		])

		const ambiguousTsv = ['Sector, A\t10\t20', 'Sector, B\t30\t40', 'Sector, C\t50\t60'].join('\n')
		const tsvFirstResult = collectLayoutCommaTable(splitLines(ambiguousTsv), 0)
		expect(tsvFirstResult?.table.format).toBe('tab')
		expect(tsvFirstResult?.table.header.map((c) => c.text)).toEqual(['Sector, A', '10', '20'])

		const semiText = ['label,value;note', 'a,10;20', 'b,30;40'].join('\n')
		expect(collectLayoutCommaTable(splitLines(semiText), 0)).toBeUndefined()

		const longRows = ['Metric,Count', ...Array.from({ length: 270 }, (_, i) => `row_${i},${i + 1}`)]
		const longResult = collectLayoutCommaTable(splitLines(longRows.join('\n')), 0)
		expect(longResult?.table.format).toBe('comma')
		expect(longResult?.table.rows.length).toBe(270)
		expect(longResult?.next).toBe(271)
	})

	it('projects hidden elements, captions, superscripts, multi-row headers, spans, and currency columns cleanly', () => {
		const html = [
			'<div>',
			'<ix:header><ix:hidden><p>Secret 999</p></ix:hidden></ix:header>',
			'<span style="display: none !important">Hidden 888</span>',
			'<p aria-hidden="true">Screen only 777</p>',
			'<p>Baseline 100<sup>1</sup> <del>old</del></p>',
			'<table>',
			'<caption>Summary table</caption>',
			'<thead>',
			'<tr><th>Code</th><th colspan="2">Series A</th></tr>',
			'<tr><th>Name</th><th colspan="2">Value</th></tr>',
			'</thead>',
			'<tbody>',
			'<tr><td colspan="3">Section Banner</td></tr>',
			'<tr><td rowspan="2">Core Load</td><td>$</td><td>250</td></tr>',
			'<tr><td>$</td><td>310</td></tr>',
			'</tbody>',
			'</table>',
			'</div>',
		].join('')
		const projected = projectHTML(html)
		const rendered = renderMarkdown(projected)
		expect(rendered).not.toContain('999')
		expect(rendered).not.toContain('888')
		expect(rendered).not.toContain('777')
		expect(flattenText(projected)).toContain('Baseline 100<sup>1</sup> old')
		const captionNode = projected.children[1]
		expect(captionNode?.element).toBe('paragraph')
		expect(captionNode === undefined ? '' : flattenText(captionNode)).toBe('Summary table')
		const tableBlock = projected.children.find((node) => node.element === 'table')
		if (tableBlock === undefined) throw new Error('expected table node')
		expect(tableBlock.header.map((cells) => inlineText(cells))).toEqual([
			'Code Name',
			'Series A Value',
		])
		expect(tableBlock.rows.map((row) => row.map((cells) => inlineText(cells)))).toEqual([
			['Section Banner', ''],
			['Core Load', '$250'],
			['Core Load', '$310'],
		])
	})

	it('drops leading blank width-ruler rows, collapses spacer and split currency/percent columns, and preserves anchor law', () => {
		const html = [
			'<table>',
			'<tr><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>',
			'<tr><td colspan="2"></td><td colspan="2">2026</td><td></td><td colspan="3">Delta</td></tr>',
			'<tr><td colspan="2">North</td><td>$</td><td>198,083</td><td></td><td>11</td><td></td><td>%</td></tr>',
			'<tr><td colspan="2">South</td><td colspan="2">127,604</td><td></td><td>(4)</td><td></td><td>%</td></tr>',
			'</table>',
		].join('')
		const projected = projectHTML(html)
		const tableBlock = projected.children.find((node) => node.element === 'table')
		if (tableBlock === undefined) throw new Error('expected table node')
		expect(tableBlock.header.map((cells) => inlineText(cells))).toEqual(['', '2026', 'Delta'])
		expect(tableBlock.rows.map((row) => row.map((cells) => inlineText(cells)))).toEqual([
			['North', '$198,083', '11%'],
			['South', '127,604', '(4)%'],
		])
		expect(parseMarkdown(renderMarkdown(projected))).toEqual(projected)
	})

	it('merges multi-row headerless banner and sub-header rows and preserves anchor law', () => {
		const html = [
			'<table>',
			'<tr><td></td><td colspan="2">Period A</td><td colspan="2">Period B</td></tr>',
			'<tr><td></td><td>Q1</td><td>Q2</td><td>Q1</td><td>Q2</td></tr>',
			'<tr><td>Unit A</td><td>10</td><td>12</td><td>14</td><td>16</td></tr>',
			'</table>',
		].join('')
		const projected = projectHTML(html)
		const tableBlock = projected.children.find((node) => node.element === 'table')
		if (tableBlock === undefined) throw new Error('expected table node')
		expect(tableBlock.header.map((cells) => inlineText(cells))).toEqual([
			'',
			'Period A Q1',
			'Period A Q2',
			'Period B Q1',
			'Period B Q2',
		])
		expect(tableBlock.rows.map((row) => row.map((cells) => inlineText(cells)))).toEqual([
			['Unit A', '10', '12', '14', '16'],
		])
		expect(parseMarkdown(renderMarkdown(projected))).toEqual(projected)
	})

	it('merges spanned th banner headers across optional blank spacer rows and preserves negative controls', () => {
		const htmlWithSpacer = [
			'<table>',
			'<thead>',
			'<tr><th></th><th colspan="2">Span A</th><th colspan="2">Span B</th></tr>',
			'<tr><td></td><td></td><td></td><td></td><td></td></tr>',
			'<tr><td></td><td>2025</td><td>2026</td><td>2025</td><td>2026</td></tr>',
			'</thead>',
			'<tbody>',
			'<tr><td>Item One</td><td>10</td><td>12</td><td>14</td><td>16</td></tr>',
			'</tbody>',
			'</table>',
		].join('')
		const projected = projectHTML(htmlWithSpacer)
		const tableBlock = projected.children.find((node) => node.element === 'table')
		if (tableBlock === undefined) throw new Error('expected table node')
		expect(tableBlock.header.map((cells) => inlineText(cells))).toEqual([
			'',
			'Span A 2025',
			'Span A 2026',
			'Span B 2025',
			'Span B 2026',
		])
		expect(tableBlock.rows.map((row) => row.map((cells) => inlineText(cells)))).toEqual([
			['Item One', '10', '12', '14', '16'],
		])
		expect(parseMarkdown(renderMarkdown(projected))).toEqual(projected)

		const negativeNoCol0Body = [
			'<table>',
			'<tr><th></th><th colspan="2">Span A</th></tr>',
			'<tr><td></td><td>2025</td><td>2026</td></tr>',
			'<tr><td></td><td>10</td><td>12</td></tr>',
			'</table>',
		].join('')
		const negProjected = projectHTML(negativeNoCol0Body)
		const negTable = negProjected.children.find((node) => node.element === 'table')
		if (negTable === undefined) throw new Error('expected table node')
		expect(negTable.header.map((cells) => inlineText(cells))).toEqual(['Span A', 'Span A'])
		expect(negTable.rows.map((row) => row.map((cells) => inlineText(cells)))).toEqual([
			['2025', '2026'],
			['10', '12'],
		])
	})

	it('promotes leading parenthetical banners separated by blank spacers into paragraphs before the real header', () => {
		const html = [
			'<table>',
			'<tr><td>(In units) (Preliminary)</td><td></td><td></td></tr>',
			'<tr><td></td><td></td><td></td></tr>',
			'<tr><td></td><td></td><td></td></tr>',
			'<tr><td></td><td>June 30, 2025</td><td>June 30, 2026</td></tr>',
			'<tr><td>Load</td><td>100</td><td>120</td></tr>',
			'</table>',
		].join('')
		const projected = projectHTML(html)
		expect(projected.children[0]?.element).toBe('paragraph')
		expect(projected.children[0] === undefined ? '' : flattenText(projected.children[0])).toBe(
			'(In units) (Preliminary)',
		)
		const tableBlock = projected.children.find((node) => node.element === 'table')
		if (tableBlock === undefined) throw new Error('expected table node')
		expect(tableBlock.header.map((cells) => inlineText(cells))).toEqual([
			'',
			'June 30, 2025',
			'June 30, 2026',
		])
		expect(tableBlock.rows.map((row) => row.map((cells) => inlineText(cells)))).toEqual([
			['Load', '100', '120'],
		])
		expect(parseMarkdown(renderMarkdown(projected))).toEqual(projected)

		const nonParenthetical = [
			'<table>',
			'<tr><td>Summary banner</td><td></td><td></td></tr>',
			'<tr><td></td><td></td><td></td></tr>',
			'<tr><td></td><td>A</td><td>B</td></tr>',
			'<tr><td>Row</td><td>1</td><td>2</td></tr>',
			'</table>',
		].join('')
		const negProjected = projectHTML(nonParenthetical)
		expect(negProjected.children.length).toBe(1)
		const negTable = negProjected.children[0]
		if (negTable?.element !== 'table') throw new Error('expected table node')
		expect(negTable.header.map((cells) => inlineText(cells))).toEqual(['Summary banner', '', ''])

		const noSpacerHtml = [
			'<table>',
			'<tr><td>(In units)</td><td></td><td></td></tr>',
			'<tr><td></td><td>A</td><td>B</td></tr>',
			'<tr><td>Row</td><td>1</td><td>2</td></tr>',
			'</table>',
		].join('')
		expect(projectHTML(noSpacerHtml).children[0]?.element).toBe('table')

		const noBodyAfterHtml = [
			'<table>',
			'<tr><td>(In units)</td><td></td><td></td></tr>',
			'<tr><td></td><td></td><td></td></tr>',
			'<tr><td></td><td>A</td><td>B</td></tr>',
			'<tr><td></td><td></td><td></td></tr>',
			'</table>',
		].join('')
		expect(projectHTML(noBodyAfterHtml).children[0]?.element).toBe('table')

		const singleColspanHeaderHtml = [
			'<table>',
			'<tr><td>(In units)</td><td></td><td></td></tr>',
			'<tr><td></td><td></td><td></td></tr>',
			'<tr><td></td><td colspan="2">Single Banner</td></tr>',
			'<tr><td>Row</td><td>1</td><td>2</td></tr>',
			'</table>',
		].join('')
		expect(projectHTML(singleColspanHeaderHtml).children[0]?.element).toBe('table')
	})

	it('merges standalone closing-paren suffix columns only when paired with an unclosed opening paren', () => {
		const html = [
			'<table>',
			'<tr><th>Metric</th><th>Period A</th><th></th><th>Period B</th><th></th></tr>',
			'<tr><td>Alpha</td><td>38</td><td></td><td>(3,660</td><td>)</td></tr>',
			'<tr><td>Beta</td><td>(12</td><td>)</td><td>45</td><td></td></tr>',
			'</table>',
		].join('')
		const projected = projectHTML(html)
		const tableBlock = projected.children.find((node) => node.element === 'table')
		if (tableBlock === undefined) throw new Error('expected table node')
		expect(tableBlock.header.map((cells) => inlineText(cells))).toEqual([
			'Metric',
			'Period A',
			'Period B',
		])
		expect(tableBlock.rows.map((row) => row.map((cells) => inlineText(cells)))).toEqual([
			['Alpha', '38', '(3,660)'],
			['Beta', '(12)', '45'],
		])
		expect(parseMarkdown(renderMarkdown(projected))).toEqual(projected)

		const negativeUnopened = [
			'<table>',
			'<tr><th>Metric</th><th>Period A</th><th></th></tr>',
			'<tr><td>Alpha</td><td>38</td><td>)</td></tr>',
			'</table>',
		].join('')
		const negTable = projectHTML(negativeUnopened).children.find((node) => node.element === 'table')
		if (negTable === undefined) throw new Error('expected table node')
		expect(negTable.rows.map((row) => row.map((cells) => inlineText(cells)))).toEqual([
			['Alpha', '38', ')'],
		])
	})

	it('projects definition list terms and descriptions as raw blocks with anchor law', () => {
		const projected = projectHTML('<dl><dt>Frequency</dt><dd>Annual</dd></dl>')
		expect(projected.children.map((block) => flattenText(block))).toEqual([
			'<dl>',
			'<dt>Frequency</dt>',
			'<dd>Annual</dd>',
			'</dl>',
		])
		expect(renderMarkdown(projected)).toBe('<dl>\n\n<dt>Frequency</dt>\n\n<dd>Annual</dd>\n\n</dl>')
		expect(parseMarkdown(renderMarkdown(projected))).toEqual(projected)
	})

	it('exposes table grid cell, blank row, parenthetical banner, header index, and suffix helpers', () => {
		const cellNode: ElementNode = {
			category: 'element',
			name: 'td',
			attributes: [],
			children: [],
		}
		const cache = new Map<ElementNode, MarkdownCell>([
			[cellNode, { align: undefined, inlines: [{ element: 'text', value: ' (In   units) ' }] }],
		])
		const slot = { node: cellNode, origin: true, heading: false, rowspan: 1, colspan: 1 }
		expect(extractGridCellText(undefined, cache)).toBe('')
		expect(extractGridCellText(slot, cache)).toBe('(In units)')
		expect(isGridRowBlank(undefined, cache)).toBe(true)
		expect(isGridRowBlank([slot, undefined, undefined], cache)).toBe(false)
		expect(isLeadingParentheticalBannerRow([slot, undefined, undefined], cache, 3)).toBe(true)
		expect(isLeadingParentheticalBannerRow([slot, undefined], cache, 2)).toBe(false)
		expect(Array.from(computeTableHeaderIndices([], false))).toEqual([])
		expect(
			Array.from(
				computeTableHeaderIndices(
					[[{ ...slot, heading: true }], [{ ...slot, heading: false }]],
					true,
				),
			),
		).toEqual([0])
		expect(isStandaloneSuffixCell('(3,660', ')')).toBe(true)
		expect(isStandaloneSuffixCell('12', '%')).toBe(true)
		expect(isStandaloneSuffixCell('(12', '%)')).toBe(true)
		expect(isStandaloneSuffixCell('(12', ')%')).toBe(true)
		expect(isStandaloneSuffixCell('38', ')')).toBe(false)
	})
})

describe('raw HTML in a page', () => {
	it.each([
		['<script>', true],
		['</STYLE>', true],
		['<link rel="a">', true],
		['<input type="text">', true],
		['<input type="checkbox">', false],
		['</input>', false],
		['<b>', false],
	])('judges whether the page shows the tag %j as text', (value, removed) => {
		expect(
			scanMarkup(value)?.map((piece) => typeof piece === 'object' && matchesRemovedTag(piece)),
		).toEqual([removed])
	})

	it('scans raw HTML into its tags and its text', () => {
		const pieces = scanMarkup('<b>a < b&amp;<!-- <i> --><?c?><![CDATA[<u>]]></b><br/>') ?? []
		expect(
			pieces.map((piece) => (typeof piece === 'string' ? piece : [piece.name, piece.final])),
		).toEqual([['b', false], 'a ', '<', ' b&', ['b', true], ['br', false]])
		expect(scanMarkup('<pre>\na\n</pre>\n')?.filter((piece) => typeof piece === 'string')).toEqual([
			'a\n',
			'\n',
		])
	})

	it.each(['<!-- a', '<b title="a', '<b', '<?a', '<![CDATA[a', '<b>a</b'])(
		'reads no tag of %j, which has no end',
		(value) => {
			expect(scanMarkup(value)).toBeUndefined()
		},
	)

	it('locates the elements that a start tag closes, and the barrier that keeps one open', () => {
		const places = new Map([
			['ruby', [0]],
			['li', [1]],
			['h1', [2]],
			['ul', [3]],
		])
		expect(locateImpliedCloses('li', places)).toEqual([[1, 3]])
		expect(locateImpliedCloses('li', new Map([['li', [2]]]))).toEqual([[2, undefined]])
		expect(locateImpliedCloses('b', places)).toEqual([])
		expect(locateBrowserCloses('h2', places)).toEqual([2])
		expect(locateBrowserCloses('rt', places)).toEqual([1])
		expect(locateBrowserCloses('rt', new Map([['p', [1]]]))).toEqual([])
	})

	it.each([
		['paired tags', ['<b>', 'a', '</b>'], [0, 2], [0, 1, 1]],
		['an end tag with no partner', ['</b>', 'a'], [], [0, 0]],
		['the inner one of two crossed tags', ['<b>', '<i>', '</b>', '</i>'], [0, 2], [0, 1, 1, 0]],
		['an li outside a raw list', ['<li>', 'a', '</li>'], [], [0, 0, 0]],
		['a node whose tags close themselves', ['<ul><li>a<li>b</ul>', 'c'], [0], [0, 0]],
		['a link around a link', ['<a>', '<a>', '</a>', '</a>'], [0, 3], [0, 1, 1, 1]],
		['no node with a link in a link', ['<div><a><i><a></a></i></a></div>'], [], [0]],
		['no p around a node that shows as text', ['<p>', '<b title="a', '</p>'], [], [0, 0, 0]],
		['no table around a node that shows as text', ['<table>', '<b>', '</table>'], [], [0, 0, 0]],
		['no table with text of its own', ['<table>a</table>'], [], [0]],
		['no table in a table without a cell', ['<table><table></table></table>'], [], [0]],
		['a table in a cell', ['<table><td><table></table></table>'], [0], [0]],
		['a row in its section', ['<table>', '<tbody>', '<tr>', '</table>'], [], [0, 0, 0, 0]],
		['no heading in a heading', ['<h1><h2></h2></h1>'], [], [0]],
		['no ruby around a Markdown block', ['<ruby>', 'a', '</ruby>'], [], [0, 0, 0]],
		['a ruby around raw blocks', ['<ruby>', '<rt></rt>', '</ruby>'], [0, 1, 2], [0, 1, 1]],
		[
			'no element that a tag in another node closes',
			['<dt>', '<dt></dt>', '</dt>'],
			[1],
			[0, 0, 0],
		],
	] as const)('collects %s', (_, values, kept, levels) => {
		const nodes = values.map((value): BlockNode =>
			value.startsWith('<') ? { element: 'html', value } : buildParagraph(value),
		)
		const [pieces, open] = collectMarkup(nodes)
		expect([...pieces.keys()]).toEqual(kept)
		expect(open).toEqual(levels)
	})

	it('shows every raw node as text where the elements would pass the depth cap', () => {
		const nodes: readonly InlineNode[] = [
			{ element: 'tag', value: '<b>' },
			{ element: 'tag', value: '</b>' },
		]
		expect(collectMarkup(nodes, MARKDOWN_MAX_DEPTH - 3)[0].size).toBe(2)
		expect(collectMarkup(nodes, MARKDOWN_MAX_DEPTH - 2)[0].size).toBe(0)
	})

	it('projects children among raw elements by identity, and in place without any', () => {
		const child: HTMLNode = { category: 'element', name: 'em', attributes: [], children: [] }
		const nodes: readonly InlineNode[] = [
			{ element: 'tag', value: '<u>' },
			{ element: 'emphasis', strong: false, children: [] },
			{ element: 'tag', value: '</u>' },
		]
		const [woven] = projectMarkdownChildren(nodes, [undefined, child, undefined])
		expect(woven?.category === 'element' ? [woven.name, woven.children[0] === child] : []).toEqual([
			'u',
			true,
		])
		expect(projectMarkdownChildren(nodes.slice(1, 2), [child])).toEqual([child])
		expect(
			projectMarkdownChildren([buildText('a')], [{ category: 'document', children: [child] }]),
		).toEqual([child])
	})

	it('writes a start tag with the attributes that a page can carry, on one line', () => {
		const cases = [
			['<abbr title="a\nb" id="c" onclick="d()">e</abbr>', '<abbr title="a&#10;b">'],
			['<ol reversed type="a" start="-2"></ol>', '<ol reversed type="a" start="-2">'],
			['<input value="a" CHECKED type="checkbox">', '<input type="checkbox" checked disabled>'],
			['<img width="1" src="javascript:a()">', '<img width="1">'],
			['<abbr title="</abbr>">a</abbr>', '<abbr title="</abbr>">'],
		] as const
		for (const [source, tag] of cases)
			expect(listElements(parseHTMLDocument(source)).map(renderStartTag)).toEqual([tag])
	})

	it('projects an element as one raw block or as raw blocks around its content', () => {
		const [element] = listElements(parseHTMLDocument('<dt lang="a"></dt>'))
		if (element === undefined) throw new Error('expected a dt')
		const start = '<dt lang="a">'
		const words = buildParagraph('a\n\nb')
		expect(projectHTMLBlock(element, [], true)).toEqual([
			{ element: 'html', value: `${start}</dt>` },
		])
		expect(projectHTMLBlock(element, [words], true)).toEqual([
			{ element: 'html', value: `${start}a&#10;\nb</dt>` },
		])
		expect(projectHTMLBlock(element, [words], false)).toEqual([
			{ element: 'html', value: start },
			words,
			{ element: 'html', value: '</dt>' },
		])
	})

	it('writes blocks as one raw block, with a p only inside a raw element', () => {
		const words = buildParagraph('a\n\nb')
		expect(renderTightHTML([words, { element: 'rule' }])).toBe('a&#10;\nb<hr>')
		expect(
			renderTightHTML([
				{ element: 'html', value: '<dd>' },
				words,
				{ element: 'html', value: '</dd>' },
			]),
		).toBe('<dd><p>a&#10;\nb</p></dd>')
	})

	it('joins the raw blocks of a tight list, and leaves a list that stays loose', () => {
		const words = buildParagraph('a')
		const terms: readonly BlockNode[] = [
			{ element: 'html', value: '<dl>' },
			{ element: 'html', value: '<dt>b</dt>' },
			{ element: 'html', value: '</dl>' },
		]
		expect(tightenItems([{ element: 'entry', children: [words, ...terms] }])).toEqual([
			{ element: 'entry', children: [words, { element: 'html', value: '<dl><dt>b</dt></dl>' }] },
		])
		for (const children of [[words, words, ...terms], terms, [words]]) {
			const items = [{ element: 'entry' as const, children }]
			expect(tightenItems(items)).toBe(items)
		}
	})
})

describe('inline runs that a line can hold', () => {
	const line: InlineNode = { element: 'break' }
	const tag: InlineNode = { element: 'tag', value: '<br>' }
	const key: InlineNode = { element: 'tag', value: '<kbd>' }

	it('collapses ASCII white space alone', () => {
		expect(collapseSpaceWithinLines('a \r\n b\t\tc\u00a0\u2003 \v d')).toBe(
			'a\nb c\u00a0\u2003 \v d',
		)
	})

	it('flattens the lines of a run at every depth', () => {
		const link: InlineNode = { element: 'link', href: '/x', children: [buildText('a\nb'), line] }
		expect(joinInlineLines([link, line])).toEqual([
			{ ...link, children: [buildText('a b'), tag] },
			tag,
		])
	})

	it('settles a run that a tag opens, and restores its break', () => {
		expect(normalizeBlockInlines([key, line, buildText('a ')], true)).toEqual([
			key,
			tag,
			buildText('a'),
		])
		expect(normalizeBlockInlines([key, buildText('\na')], true)).toEqual([key, buildText('\na')])
		expect(normalizeBlockInlines([buildText('a'), line, buildText('b')], true)).toHaveLength(3)
		expect(restoreLeadingBreak([key, tag, buildText('a')])).toEqual([key, line, buildText('a')])
		expect(restoreLeadingBreak([buildText('a'), tag])).toEqual([buildText('a'), tag])
	})

	it('joins adjacent code and struck runs, and no other neighbors', () => {
		const strong: InlineNode = { element: 'emphasis', strong: true, children: [buildText('a')] }
		expect(
			mergeCodeAndStrike([
				{ element: 'code', value: 'a' },
				{ element: 'code', value: 'b' },
				{ element: 'strike', children: [buildText('c')] },
				{ element: 'strike', children: [buildText('d')] },
				strong,
				strong,
			]),
		).toEqual([
			{ element: 'code', value: 'ab' },
			{ element: 'strike', children: [buildText('cd')] },
			strong,
			strong,
		])
	})

	it('reads a run as a paragraph, a raw block, or nothing', () => {
		expect(inlinesToBlock([buildText(' a ')])).toEqual(buildParagraph('a'))
		expect(inlinesToBlock([tag, buildText(' ')])).toEqual({ element: 'html', value: '<br>' })
		expect(inlinesToBlock([buildText(' '), line])).toBeUndefined()
	})

	it('joins raw blocks of one void tag each', () => {
		const block: BlockNode = { element: 'html', value: '<br>' }
		const other: BlockNode = { element: 'html', value: '<dl>' }
		expect(mergeVoidTagBlocks([block, block, other, block])).toEqual([
			{ element: 'paragraph', children: [tag, tag] },
			other,
			block,
		])
	})

	it('reads the words of a node without its tags', () => {
		expect(
			flattenVisibleText({
				element: 'paragraph',
				children: [key, buildText('a'), tag, buildText('b')],
			}),
		).toBe('a b')
		expect(flattenVisibleText({ element: 'html', value: '<dt>a <b>&amp;</b></dt>' })).toBe('a &')
	})
})

describe('the shape of a page', () => {
	it.each([
		['<table><thead><tr><th>a</th></tr></thead></table>', true],
		['<table> <thead><tr><th>a</th></tr></thead><tbody><tr><td></td></tr></tbody></table>', true],
		['<table><tr><th>a</th></tr></table>', false],
		['<table><thead><tr><td>a</td></tr></thead></table>', false],
		['<table><caption>a</caption><thead><tr><th>b</th></tr></thead></table>', false],
		['<table><thead><tr><th colspan="2">a</th></tr></thead></table>', false],
		[
			'<table><thead><tr><th>a</th></tr></thead><tbody><tr><td>b</td><td>c</td></tr></tbody></table>',
			false,
		],
		['<table><thead><tr></tr></thead></table>', false],
	])('judges whether %j is a table as Markdown writes it', (source, plain) => {
		expect(listElements(parseHTMLDocument(source)).map(matchesPlainTable)).toEqual([plain])
	})

	it('keeps a blank row and a blank column of a plain table', () => {
		const source = '|  |  |\n| --- | --- |\n| $ | 1 |\n|  |  |'
		expect(renderMarkdown(projectHTML(renderHTML(markdownToHTML(parseMarkdown(source)))))).toBe(
			source,
		)
	})

	it('separates the content of block elements, and leaves a lone one inline', () => {
		const words = createProjection({ inlines: [buildText('a')], text: 'a' })
		const page = parseHTMLDocument('<div>a</div><span>a</span><div>a</div>')
		expect(separateBlocks(page, [words, words, words]).map(({ blocks }) => blocks.length)).toEqual([
			1, 0, 1,
		])
		const lone = parseHTMLDocument('<div>a</div> ')
		const blank = createProjection({ inlines: [buildText(' ')], text: ' ' })
		expect(separateBlocks(lone, [words, blank])[0]).toBe(words)
	})
})

describe('loose lists', () => {
	it.each([
		['- a\n- b', false],
		['- a\n\n- b', true],
		['- a\n\n  b', true],
		['- a\n  - b\n\n    c', false],
		['- a\n  ```\n  b\n\n  c\n  ```\n- d', false],
		['- a\n- b\n\nc', false],
		['- a\n  > b\n  >\n  > c', false],
		['- <div>\n  a\n  </div>\n\n  b', true],
		['1. a\n\n\n2. b', true],
		['- - - a\n\n    - b', false],
	])('reads the outer list of %j', (source, loose) => {
		const list = firstBlock(source)
		expect(list.element === 'list' ? [list.loose, matchesLooseList(list)] : []).toEqual([
			loose ? true : undefined,
			loose,
		])
		expect(parseMarkdown(renderMarkdown(parseMarkdown(source)))).toEqual(parseMarkdown(source))
	})

	it.each([
		['a', 'b', true],
		['a', '# b', false],
		['a', 'b\nc\n===', true],
		['a', '***', false],
		['a', '- b', false],
		['a', '2. b', true],
		['a', '<b>', true],
		['a', '<div>', false],
		['a', '| b |\n| - |', false],
		['- a', '| b |\n| - |', true],
		['> a', '> b', true],
		['# a', 'b', false],
		['<div>', 'a', true],
		['<!-- a -->', 'b', false],
		['[a]: /x', 'b', false],
	])('judges whether %j needs a blank line before %j', (before, after, gap) => {
		const [first, second] = [firstBlock(before), firstBlock(after)]
		expect(matchesBlockGap(first, second)).toBe(gap)
		expect(matchesLooseItem({ element: 'entry', children: [first, second] })).toBe(gap)
	})

	it('writes the plus sign where the hyphens of a tight list would delimit a table', () => {
		const source = '+ a |\n+ '
		expect(renderMarkdown(parseMarkdown(source))).toBe(source)
	})
})
