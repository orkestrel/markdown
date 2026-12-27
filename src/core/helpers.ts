import type {
	CommentNode,
	DoctypeNode,
	ElementNode,
	HTMLDocument,
	HTMLNode,
	HTMLTableGridCell,
	HTMLTag,
	TextNode as HTMLTextNode,
} from '@orkestrel/html'
import type { ResolvedParseOptions } from '@orkestrel/csv'
import type {
	AddressCandidate,
	BlockNode,
	CSVLayoutOptions,
	CodeSpanMatch,
	EmphasisBounds,
	EmphasisScan,
	FenceMatch,
	HTMLBlockCondition,
	HeadingMatch,
	InlineBounds,
	InlineNode,
	LayoutCard,
	LayoutNode,
	LayoutOutline,
	LayoutOutlineEntry,
	LayoutPair,
	LayoutStacked,
	LayoutStackedEntry,
	LayoutTable,
	LayoutTreeNode,
	LinkBounds,
	LinkDefinition,
	LinkPartMatch,
	LinkResource,
	LinkResourceMatch,
	LinkScan,
	ListCollection,
	ListDelimiter,
	ListItemNode,
	ListItemMatch,
	ListNode,
	MarkdownCell,
	MarkdownDerivation,
	MarkdownDocument,
	MarkdownHandlerMap,
	MarkdownInlineScan,
	MarkdownNode,
	MarkdownProjection,
	MarkdownRewriteHandler,
	MarkdownSegment,
	MarkdownSource,
	MarkdownSpan,
	OutlineDelimiter,
	OutlineFormat,
	OutlineMarker,
	TableAlign,
	TableCollection,
	TableNode,
	TaskMarkerMatch,
} from './types.js'
import {
	DEFAULT_LAYOUT_TAB,
	DIVISION_HEADER_PATTERN,
	DOTTED_HEADER_PATTERN,
	EMPTY_PROJECTION,
	HTML_BLOCK_NAMES,
	HTML_CARRIED_NAMES,
	HTML_BLOCKLESS_PATTERN,
	HTML_HEADING_NAMES,
	HTML_LITERAL_NAMES,
	HTML_TABLE_HOLDERS,
	HTML_TABLE_NAMES,
	HTML_VOID_PATTERN,
	LAYOUT_CELL_PATTERN,
	LAYOUT_CLAUSE_PATTERN,
	LAYOUT_DEFINITION_PATTERN,
	LAYOUT_GUTTER_PATTERN,
	LAYOUT_LETTER_PATTERN,
	LAYOUT_NUMERAL_PATTERN,
	LAYOUT_OPERATOR_PATTERN,
	LAYOUT_QUANTITY_PATTERN,
	LAYOUT_RATIO_PATTERN,
	LAYOUT_SENTENCE_PATTERN,
	LINK_LABEL_LIMIT,
	TABLE_PAD_LIMIT,
	LINK_PARENTHESES_LIMIT,
	MARKDOWN_ATTRIBUTES,
	MARKDOWN_ELEMENTS,
	MARKDOWN_ENTITY_PATTERN,
	MARKDOWN_ESCAPE_PATTERN,
	MARKDOWN_MAX_DEPTH,
	OUTLINE_BULLET_PATTERN,
	OUTLINE_SUFFIXED_PATTERN,
	OUTLINE_WRAPPED_PATTERN,
} from './constants.js'
import { isBlockNode, isDefinitionNode, isInlineNode } from './validators.js'
import { parseBlocks } from './parsers.js'
import {
	isEmptyString,
	isNonEmptyArray,
	isNonEmptyString,
	isString,
	parseInteger,
	pickDefined,
} from '@orkestrel/contract'
import {
	DEFAULT_PARSE_OPTIONS,
	advancePosition,
	matchesBlankCSVRecord,
	resolveParseOptions,
	scanBreak,
	scanField,
} from '@orkestrel/csv'
import {
	BLOCK_ELEMENTS,
	IMPLIED_BARRIERS,
	IMPLIED_CLOSERS,
	METADATA_ELEMENTS,
	PREFORMATTED_ELEMENTS,
	SAFE_URL_SCHEMES,
	TABLE_ALIGNMENTS,
	UNSAFE_ELEMENTS,
	collapseSpace,
	decodeEntities,
	encodeText,
	extractHTMLTableGrid,
	findAttribute,
	foldNode as foldHTMLNode,
	lowercaseASCII,
	matchesBlockElement,
	matchesCheckboxElement,
	matchesHiddenElement,
	matchesVoidElement,
	mergeText,
	normalizeSource,
	parseDocument as parseHTMLDocument,
	renderHTML as renderHTMLDocument,
	renderText,
	sanitizeAttributes,
	sanitizeURL,
	scanTag,
} from '@orkestrel/html'

//  Markdown parsing + rendering leaves (pure and total)
//
// The pure leaf primitives {@link parseMarkdown} composes: the line / character
// structural predicates (blank lines, quotes, fence closers, thematic breaks, table
// starts, escapable and whitespace characters), the line / block scanners (headings,
// fences, list items, table rows), the `collect*` construct scanners (GFM tables and
// lists), the inline `scan*` engine (emphasis / links / code with backslash escapes),
// and the HTML AST projection the renderer composes with @orkestrel/html. A predicate
// over a raw `string` is a leaf rather than a `Guard<T>`, so it lives here and not in
// validators.ts. Every function is pure, total, and referentially transparent —
// malformed input degrades to text, never throws — so each is unit-tested in isolation.
// The `parse*` entry points that thread these together (the block / inline phase
// entries) live in parsers.ts: a helper is a functional-core leaf, a parser is the
// phase it names. A construct scanner calls back into its phase entry, so helpers.ts
// and parsers.ts are mutually recursive by design. Inline scanning is index-based so it
// is linear-time — no ReDoS on untrusted input.
//
// This file imports no implementation class: the class-driving renderer that composes
// {@link markdownToHTML} with `@orkestrel/html`'s sanitizer lives in compilers.ts.

//  Text + line utilities

/**
 * Splits a markdown document into offset-bearing lines while normalizing CRLF and
 * bare CR terminators at the line boundary. A single trailing terminator does not
 * yield a final empty line.
 *
 * @param markdown - The raw markdown source
 * @returns The document's lines with their original-string coordinates
 *
 * @example
 * ```ts
 * splitLines('a\r\nb') // [{ text: 'a', segments: [{ offset: 0, start: 0, end: 1 }] }, ...]
 * ```
 */
export function splitLines(markdown: string): readonly MarkdownSource[] {
	const length = markdown.length
	if (length === 0) return [{ text: '', segments: [{ offset: 0, start: 0, end: 0 }] }]
	const lines: MarkdownSource[] = []
	const cursor = {
		index: 0,
		nextLf: markdown.indexOf('\n'),
		nextCr: markdown.indexOf('\r'),
	}
	while (cursor.index < length) {
		const start = cursor.index
		if (cursor.nextLf !== -1 && cursor.nextLf < start) cursor.nextLf = markdown.indexOf('\n', start)
		if (cursor.nextCr !== -1 && cursor.nextCr < start) cursor.nextCr = markdown.indexOf('\r', start)
		const lf = cursor.nextLf
		const cr = cursor.nextCr
		const lineEnd = cr !== -1 && (lf === -1 || cr < lf) ? cr : lf !== -1 ? lf : length
		const nextIndex =
			lineEnd === length
				? length
				: markdown.charCodeAt(lineEnd) === 13 && markdown.charCodeAt(lineEnd + 1) === 10
					? lineEnd + 2
					: lineEnd + 1
		lines.push({
			text: markdown.slice(start, lineEnd),
			segments: [{ offset: 0, start, end: lineEnd }],
		})
		cursor.index = nextIndex
	}
	return lines
}

/**
 * Slices derived markdown text and narrows each intersecting source segment to the
 * same text-relative range.
 *
 * @param source - The offset-bearing source to slice
 * @param from - The inclusive text offset
 * @param to - The exclusive text offset
 * @returns The sliced text and its narrowed original-string segments
 *
 * @example
 * ```ts
 * sliceSource({ text: 'abc', segments: [{ offset: 0, start: 4, end: 7 }] }, 1, 3)
 * // { text: 'bc', segments: [{ offset: 0, start: 5, end: 7 }] }
 * ```
 */
export function sliceSource(source: MarkdownSource, from: number, to: number): MarkdownSource {
	const length = source.text.length
	const start = Math.max(0, Math.min(from, length))
	const end = Math.max(start, Math.min(to, length))
	const sourceSegments = source.segments
	// An empty range keeps its one original position, so a join that opens or closes with it projects.
	if (start === end) {
		const position = projectMarkdownSpan(source, start, end)
		return {
			text: '',
			segments: position === undefined ? [] : [{ offset: 0, ...position }],
		}
	}
	// The full range reproduces a segment only if offset >= 0, limit <= length, and offset < limit or a zero-width run sits at limit.
	if (
		length > 0 &&
		start === 0 &&
		end === length &&
		sourceSegments.findIndex((segment, index) => {
			if (segment === undefined || !(segment.offset >= 0)) return true
			const width = segment.end - segment.start
			const limit = Math.min(segment.offset + width, sourceSegments[index + 1]?.offset ?? length)
			return !(
				limit <= length &&
				(segment.offset < limit || (width === 0 && segment.offset === limit))
			)
		}) === -1
	)
		return source
	if (sourceSegments.length === 0) return { text: source.text.slice(start, end), segments: [] }
	if (sourceSegments.length === 1) {
		const segment = sourceSegments[0]
		if (segment === undefined) return { text: source.text.slice(start, end), segments: [] }
		const limit = Math.min(segment.offset + (segment.end - segment.start), length)
		const overlapStart = Math.max(start, segment.offset)
		const overlapEnd = Math.min(end, limit)
		const empty =
			segment.offset === limit && overlapStart === segment.offset && segment.offset <= end
		if (overlapStart >= overlapEnd && !empty)
			return { text: source.text.slice(start, end), segments: [] }
		const originalStart =
			overlapStart === limit
				? segment.end
				: Math.min(segment.end, segment.start + overlapStart - segment.offset)
		const originalEnd =
			overlapEnd === limit
				? segment.end
				: Math.min(segment.end, segment.start + overlapEnd - segment.offset)
		return {
			text: source.text.slice(start, end),
			segments: [{ offset: overlapStart - start, start: originalStart, end: originalEnd }],
		}
	}
	const segments: MarkdownSegment[] = []
	for (let index = 0; index < sourceSegments.length; index += 1) {
		const segment = sourceSegments[index]
		if (segment === undefined) continue
		const next = sourceSegments[index + 1]
		const limit = Math.min(
			segment.offset + (segment.end - segment.start),
			next === undefined ? length : next.offset,
		)
		const overlapStart = Math.max(start, segment.offset)
		const overlapEnd = Math.min(end, limit)
		const empty =
			segment.offset === limit && overlapStart === segment.offset && segment.offset <= end
		if (overlapStart >= overlapEnd && !empty) continue
		const originalStart =
			overlapStart === limit
				? segment.end
				: Math.min(segment.end, segment.start + overlapStart - segment.offset)
		const originalEnd =
			overlapEnd === limit
				? segment.end
				: Math.min(segment.end, segment.start + overlapEnd - segment.offset)
		segments.push({
			offset: overlapStart - start,
			start: originalStart,
			end: originalEnd,
		})
	}
	return { text: source.text.slice(start, end), segments }
}

/**
 * Joins offset-bearing markdown sources while mapping a separator to the original
 * region between adjacent mapped sources.
 *
 * @param sources - The sources to join
 * @param separator - The derived text inserted between sources
 * @returns The joined text and every source-backed segment
 *
 * @example
 * ```ts
 * joinSources(splitLines('a\nb'), '\n')
 * // { text: 'a\nb', segments: [...] }
 * ```
 */
export function joinSources(sources: readonly MarkdownSource[], separator: string): MarkdownSource {
	if (sources.length === 0) return { text: '', segments: [] }
	if (sources.length === 1 && sources[0] !== undefined) return sources[0]
	const parts: string[] = []
	const segments: MarkdownSegment[] = []
	const state = { offset: 0 }
	for (let index = 0; index < sources.length; index += 1) {
		const source = sources[index]
		if (source === undefined) continue
		if (parts.length > 0) {
			const previous = sources[index - 1]
			const left = previous?.segments[previous.segments.length - 1]
			const right = source.segments[0]
			if (
				separator.length > 0 &&
				left !== undefined &&
				right !== undefined &&
				left.end < right.start
			)
				segments.push({ offset: state.offset, start: left.end, end: right.start })
			parts.push(separator)
			state.offset += separator.length
		}
		const start = state.offset
		for (const segment of source.segments) {
			segments.push({
				offset: start + segment.offset,
				start: segment.start,
				end: segment.end,
			})
		}
		parts.push(source.text)
		state.offset = start + source.text.length
	}
	return { text: parts.join(''), segments }
}

/**
 * Projects a derived text range through its segments to a half-open region of the
 * original markdown string.
 *
 * @param source - The offset-bearing source carrying the range
 * @param from - The inclusive derived-text boundary
 * @param to - The exclusive derived-text boundary
 * @returns The original-string span, or `undefined` when either boundary is unmapped
 *
 * @example
 * ```ts
 * projectMarkdownSpan({ text: 'a', segments: [{ offset: 0, start: 4, end: 5 }] }, 0, 1)
 * // { start: 4, end: 5 }
 * ```
 */
export function projectMarkdownSpan(
	source: MarkdownSource,
	from: number,
	to: number,
): MarkdownSpan | undefined {
	const length = source.text.length
	if (from < 0 || to < from || to > length) return undefined
	const segments = source.segments
	const count = segments.length
	if (count === 0) return undefined
	if (count === 1) {
		const segment = segments[0]
		if (segment === undefined) return undefined
		const limit = Math.min(segment.offset + (segment.end - segment.start), length)
		if (from === to) {
			if (from < segment.offset || from > limit) return undefined
			const position =
				from === limit ? segment.end : Math.min(segment.end, segment.start + from - segment.offset)
			return { start: position, end: position }
		}
		if (from < segment.offset || from >= limit || to <= segment.offset || to > limit)
			return undefined
		return {
			start: segment.start + from - segment.offset,
			end: to === limit ? segment.end : Math.min(segment.end, segment.start + to - segment.offset),
		}
	}
	if (from === to) {
		const search = { low: 0, high: count - 1, match: -1 }
		while (search.low <= search.high) {
			const mid = (search.low + search.high) >> 1
			const candidate = segments[mid]
			if (candidate !== undefined && candidate.offset <= from) {
				search.match = mid
				search.low = mid + 1
			} else {
				search.high = mid - 1
			}
		}
		if (search.match === -1) return undefined
		const segment = segments[search.match]
		if (segment === undefined) return undefined
		const next = segments[search.match + 1]
		const limit = Math.min(
			segment.offset + (segment.end - segment.start),
			next === undefined ? length : next.offset,
		)
		if (from > limit) return undefined
		const position =
			from === limit ? segment.end : Math.min(segment.end, segment.start + from - segment.offset)
		return { start: position, end: position }
	}
	const startSearch = { low: 0, high: count - 1, match: -1 }
	while (startSearch.low <= startSearch.high) {
		const mid = (startSearch.low + startSearch.high) >> 1
		const candidate = segments[mid]
		if (candidate !== undefined && candidate.offset <= from) {
			startSearch.match = mid
			startSearch.low = mid + 1
		} else {
			startSearch.high = mid - 1
		}
	}
	if (startSearch.match === -1) return undefined
	const startSegment = segments[startSearch.match]
	if (startSegment === undefined) return undefined
	const nextAfterStart = segments[startSearch.match + 1]
	const startLimit = Math.min(
		startSegment.offset + (startSegment.end - startSegment.start),
		nextAfterStart === undefined ? length : nextAfterStart.offset,
	)
	if (from >= startLimit) return undefined
	const spanStart = startSegment.start + from - startSegment.offset
	const endSearch = { low: startSearch.match, high: count - 1, match: -1 }
	while (endSearch.low <= endSearch.high) {
		const mid = (endSearch.low + endSearch.high) >> 1
		const candidate = segments[mid]
		if (candidate !== undefined && candidate.offset < to) {
			endSearch.match = mid
			endSearch.low = mid + 1
		} else {
			endSearch.high = mid - 1
		}
	}
	if (endSearch.match === -1) return undefined
	const endSegment = segments[endSearch.match]
	if (endSegment === undefined) return undefined
	const nextAfterEnd = segments[endSearch.match + 1]
	const endLimit = Math.min(
		endSegment.offset + (endSegment.end - endSegment.start),
		nextAfterEnd === undefined ? length : nextAfterEnd.offset,
	)
	if (to > endLimit) return undefined
	const spanEnd =
		to === endLimit
			? endSegment.end
			: Math.min(endSegment.end, endSegment.start + to - endSegment.offset)
	return { start: spanStart, end: spanEnd }
}

/**
 * Trims an offset-bearing source without losing the coordinates of its retained text.
 *
 * @param source - The source to trim
 * @returns The trimmed text and its narrowed original-string segments
 *
 * @example
 * ```ts
 * trimSource({ text: ' a ', segments: [{ offset: 0, start: 4, end: 7 }] })
 * // { text: 'a', segments: [{ offset: 0, start: 5, end: 6 }] }
 * ```
 */
export function trimSource(source: MarkdownSource): MarkdownSource {
	const raw = source.text
	const length = raw.length
	if (length === 0) return source
	const firstCode = raw.charCodeAt(0)
	const lastCode = raw.charCodeAt(length - 1)
	const opensVisible = firstCode > 32 && firstCode < 128
	const closesVisible = lastCode > 32 && lastCode < 128
	if (opensVisible && closesVisible) return source
	const start = opensVisible ? 0 : length - raw.trimStart().length
	const end = closesVisible ? length : raw.trimEnd().length
	return sliceSource(source, start, Math.max(start, end))
}

/**
 * Strips the spaces and tabs before one paragraph line, and those after a last line.
 *
 * @param source - The offset-bearing paragraph line
 * @param breaks - If `true`, a line follows and the trailing run stays as written; if `false`,
 *   strips both ends
 * @returns The normalized line and its original-string segments
 *
 * @example
 * ```ts
 * normalizeParagraphLine(splitLines('text   \nnext')[0], true).text // 'text   '
 * ```
 */
export function normalizeParagraphLine(source: MarkdownSource, breaks: boolean): MarkdownSource {
	const text = source.text
	const start = countIndent(text)
	const state = { end: text.length }
	if (!breaks)
		while (state.end > start && (text[state.end - 1] === ' ' || text[state.end - 1] === '\t'))
			state.end -= 1
	const whole = start === 0 && state.end === text.length
	return whole ? source : sliceSource(source, start, state.end)
}

/**
 * Counts the leading space / tab characters on `line` (a tab counts as one) — the
 * indent that decides whether a list item's continuation belongs to the item.
 *
 * @param line - The line to measure
 * @returns The number of leading space / tab characters
 *
 * @example
 * ```ts
 * countIndent('  text') // 2
 * ```
 */
export function countIndent(line: string): number {
	const state = { count: 0 }
	for (let index = 0; index < line.length; index += 1) {
		const code = line.charCodeAt(index)
		if (code !== 32 && code !== 9) break
		state.count += 1
	}
	return state.count
}

/**
 * Computes expanded leading indentation width in columns using `tab` column stops.
 *
 * @param line - The line whose leading whitespace to measure
 * @param tab - The tab-stop width in columns (defaults to {@link DEFAULT_LAYOUT_TAB})
 * @returns The expanded column count of leading whitespace
 *
 * @example
 * ```ts
 * computeColumnIndent('\ttext') // 4
 * computeColumnIndent('  \ttext') // 4
 * ```
 */
export function computeColumnIndent(line: string, tab = DEFAULT_LAYOUT_TAB): number {
	const width = tab >= 1 ? Math.floor(tab) : DEFAULT_LAYOUT_TAB
	const state = { columns: 0 }
	for (let index = 0; index < line.length; index += 1) {
		const code = line.charCodeAt(index)
		if (code === 32) {
			state.columns += 1
			continue
		}
		if (code === 9) {
			state.columns += width - (state.columns % width)
			continue
		}
		break
	}
	return state.columns
}

/**
 * Strips up to `columns` expanded leading columns from `line`, expanding partially crossed
 * tabs into spaces.
 *
 * @param line - The raw source line
 * @param columns - The column count to strip
 * @param tab - The tab-stop width in columns (defaults to {@link DEFAULT_LAYOUT_TAB})
 * @returns The remaining text and the consumed UTF-16 character offset
 *
 * @example
 * ```ts
 * stripColumnIndent('    code', 2) // { text: '  code', offset: 2 }
 * stripColumnIndent('\tcode', 2) // { text: '  code', offset: 1 }
 * ```
 */
export function stripColumnIndent(
	line: string,
	columns: number,
	tab = DEFAULT_LAYOUT_TAB,
): { readonly text: string; readonly offset: number } {
	if (columns <= 0) return { text: line, offset: 0 }
	const width = tab >= 1 ? Math.floor(tab) : DEFAULT_LAYOUT_TAB
	const state = { current: 0, offset: 0 }
	for (let index = 0; index < line.length && state.current < columns; index += 1) {
		const code = line.charCodeAt(index)
		if (code === 32) {
			state.current += 1
			state.offset = index + 1
			continue
		}
		if (code === 9) {
			const next = state.current + (width - (state.current % width))
			state.offset = index + 1
			if (next > columns) {
				return {
					text: ' '.repeat(next - columns) + line.slice(state.offset),
					offset: state.offset,
				}
			}
			state.current = next
			continue
		}
		break
	}
	return { text: line.slice(state.offset), offset: state.offset }
}

//  Line + character structural predicates
//
// Boolean predicates over a raw `string` (or a character of one) that the block and
// inline phases test lines with. None narrows a type, so none is a `Guard<T>` and none
// belongs in validators.ts; `isFenceClose` and `isTableStart` take two arguments, which
// no guard signature admits.

/**
 * Checks whether `character` is whitespace under the emphasis flanking rule — a space, a
 * tab, or a newline.
 *
 * @param character - The character to test
 * @returns True if the flanking rule counts it as whitespace; false otherwise
 *
 * @example
 * ```ts
 * isFlankingWhitespace(' ') // true
 * isFlankingWhitespace('a') // false
 * ```
 */
export function isFlankingWhitespace(character: string): boolean {
	return character === ' ' || character === '\t' || character === '\n'
}

/**
 * Checks whether `character` is CommonMark whitespace (`undefined`, empty string, ASCII
 * whitespace, or a Unicode `Zs` separator).
 *
 * @param character - The character to test, or `undefined` at a string boundary
 * @returns True if CommonMark counts it as whitespace; false otherwise
 *
 * @example
 * ```ts
 * isCommonMarkWhitespace(' ') // true
 * isCommonMarkWhitespace(undefined) // true
 * ```
 */
export function isCommonMarkWhitespace(character: string | undefined): boolean {
	if (character === undefined || character.length === 0) return true
	const code = character.charCodeAt(0)
	if (code === 32 || (code >= 9 && code <= 13)) return true
	if (code < 128) return false
	return character === '\u00a0' || /\p{Zs}/u.test(character)
}

/**
 * Checks whether `character` is CommonMark Unicode punctuation (ASCII punctuation or Unicode
 * General Category `P` / `S`).
 *
 * @param character - The character to test, or `undefined` at a string boundary
 * @returns True if CommonMark counts it as punctuation; false otherwise
 *
 * @example
 * ```ts
 * isCommonMarkPunctuation('(') // true
 * isCommonMarkPunctuation('a') // false
 * ```
 */
export function isCommonMarkPunctuation(character: string | undefined): boolean {
	if (character === undefined || character.length === 0) return false
	const code = character.charCodeAt(0)
	if (code < 128) {
		return (
			(code >= 33 && code <= 47) ||
			(code >= 58 && code <= 64) ||
			(code >= 91 && code <= 96) ||
			(code >= 123 && code <= 126)
		)
	}
	return /[\p{P}\p{S}]/u.test(character)
}

/**
 * Checks whether `character` is escapable by a leading backslash — any of the 32 CommonMark
 * ASCII punctuation characters.
 *
 * @param character - The single character after a backslash
 * @returns True if a backslash before it is an escape; false otherwise
 *
 * @example
 * ```ts
 * isEscapable('*') // true
 * isEscapable('a') // false
 * ```
 */
export function isEscapable(character: string): boolean {
	if (character.length !== 1) return false
	const code = character.charCodeAt(0)
	return (
		(code >= 33 && code <= 47) ||
		(code >= 58 && code <= 64) ||
		(code >= 91 && code <= 96) ||
		(code >= 123 && code <= 126)
	)
}

/**
 * Checks whether `line` is blank — empty, or containing only whitespace — the markdown
 * definition of a blank line that block parsing uses to separate paragraphs, skip
 * gaps, and end list continuations.
 *
 * @param line - The candidate line
 * @returns True if the line is blank; false otherwise
 *
 * @example
 * ```ts
 * isBlankLine('   ') // true
 * ```
 */
export function isBlankLine(line: string): boolean {
	if (line.length === 0) return true
	for (let index = 0; index < line.length; index += 1) {
		const code = line.charCodeAt(index)
		if (code >= 128) return line.trim().length === 0
		if (code !== 32 && (code < 9 || code > 13)) return false
	}
	return true
}

/**
 * Checks whether `line` is a blockquote line (`>` optionally indented up to three spaces) —
 * its content is de-quoted by {@link stripQuote}.
 *
 * @param line - The candidate line
 * @returns True if the line begins a blockquote; false otherwise
 *
 * @example
 * ```ts
 * isQuote('> quoted') // true
 * ```
 */
export function isQuote(line: string): boolean {
	const state = { spaces: 0 }
	for (let index = 0; index < line.length && index < 4; index += 1) {
		const code = line.charCodeAt(index)
		if (code === 62) return state.spaces <= 3
		if (code === 32) {
			state.spaces += 1
			continue
		}
		if (code >= 9 && code <= 13) {
			state.spaces += 1
			continue
		}
		return false
	}
	return false
}

/**
 * Checks whether `line` closes a fence opened by `marker` — the same fence character, a run
 * at least as long, up to three leading spaces, and nothing else but trailing whitespace.
 *
 * @param line - The candidate closing line
 * @param marker - The opening fence's marker run (from {@link extractFence})
 * @returns True if `line` closes the fence; false otherwise
 *
 * @example
 * ```ts
 * isFenceClose('```', '```') // true
 * ```
 */
export function isFenceClose(line: string, marker: string): boolean {
	const targetCode = marker.charCodeAt(0) === 126 ? 126 : 96
	const state = { index: 0, spaces: 0 }
	while (state.index < line.length && state.spaces <= 3) {
		const char = line[state.index]
		if (char === ' ') {
			state.spaces += 1
			state.index += 1
			continue
		}
		if (isFenceWhitespace(char)) {
			state.index += 1
			continue
		}
		break
	}
	if (state.spaces > 3) return false
	const run = countMarkdownRun(line, state.index, line.length)
	if (run < marker.length || line.charCodeAt(state.index) !== targetCode) return false
	for (let cursor = state.index + run; cursor < line.length; cursor += 1) {
		if (!isFenceWhitespace(line[cursor])) return false
	}
	return true
}

/**
 * Checks whether `character` is a regex-`\s`-equivalent whitespace character — the
 * character class {@link isFenceClose}'s scan treats as surrounding padding.
 *
 * @param character - The single character to test, or `undefined` past the end of a line
 * @returns True if it is whitespace; false otherwise
 *
 * @example
 * ```ts
 * isFenceWhitespace(' ')         // true
 * isFenceWhitespace(undefined)   // false
 * ```
 */
export function isFenceWhitespace(character: string | undefined): boolean {
	return (
		character === ' ' ||
		character === '\t' ||
		character === '\n' ||
		character === '\r' ||
		character === '\f' ||
		character === '\v'
	)
}

/**
 * Checks whether `line` is a thematic break (horizontal rule) — up to three leading spaces,
 * three or more of the same marker `-`, `*`, or `_` (optionally space-separated), and
 * nothing else (`---`, `***`, `___`, `- - -`).
 *
 * @param line - The candidate line
 * @returns True if the line is a thematic break; false otherwise
 *
 * @example
 * ```ts
 * isThematicBreak('---') // true
 * ```
 */
export function isThematicBreak(line: string): boolean {
	const state = { spaces: 0, marker: 0, count: 0 }
	for (let index = 0; index < line.length; index += 1) {
		const code = line.charCodeAt(index)
		if (state.marker === 0) {
			if (code === 32) {
				state.spaces += 1
				if (state.spaces > 3) return false
				continue
			}
			if (code === 9) return false
			if (code !== 45 && code !== 42 && code !== 95) return false
			state.marker = code
			state.count = 1
			continue
		}
		if (code === state.marker) {
			state.count += 1
			continue
		}
		if (code !== 32 && code !== 9) return false
	}
	return state.count >= 3
}

/**
 * Checks whether the pair (`header`, `delimiter`) opens a GFM table — `delimiter` is a row of
 * `|`-separated cells matching `:?-+:?` with the same cell count as `header`, the GFM §4.10
 * rule that a table requires a header row immediately followed by a matching delimiter row.
 *
 * @param header - The candidate header line
 * @param delimiter - The line after it (the candidate delimiter)
 * @returns True if the two lines open a table; false otherwise
 *
 * @example
 * ```ts
 * isTableStart('| a |', '| - |') // true
 * ```
 */
export function isTableStart(header: string, delimiter: string | undefined): boolean {
	if (
		delimiter === undefined ||
		!header.includes('|') ||
		!delimiter.includes('-') ||
		/[^|\-:\s]/.test(delimiter) ||
		countIndent(delimiter) >= 4
	) {
		return false
	}
	const cells = splitTableRow(delimiter)
	if (cells.length === 0 || splitTableRow(header).length !== cells.length) return false
	for (const cell of cells) {
		if (!/^:?-+:?$/.test(cell.trim())) return false
	}
	return true
}

//  Block-level detection

/**
 * Extracts a Setext heading underline (`===` -> level 1, `---` -> level 2) with up to three
 * leading spaces and optional trailing spaces or tabs.
 *
 * @param line - The candidate Setext underline
 * @returns Heading level `1` or `2`, or `undefined` when not a Setext underline
 *
 * @example
 * ```ts
 * extractSetextLevel('===') // 1
 * extractSetextLevel('---') // 2
 * ```
 */
export function extractSetextLevel(line: string): 1 | 2 | undefined {
	const state: { spaces: number; marker: number; seenTrailingWs: boolean } = {
		spaces: 0,
		marker: 0,
		seenTrailingWs: false,
	}
	for (let index = 0; index < line.length; index += 1) {
		const code = line.charCodeAt(index)
		if (state.marker === 0) {
			if (code === 32) {
				state.spaces += 1
				if (state.spaces > 3) return undefined
				continue
			}
			if (code !== 61 && code !== 45) return undefined
			state.marker = code
			continue
		}
		if (code === state.marker) {
			if (state.seenTrailingWs) return undefined
			continue
		}
		if (code === 32 || code === 9) {
			state.seenTrailingWs = true
			continue
		}
		return undefined
	}
	return state.marker === 61 ? 1 : state.marker === 45 ? 2 : undefined
}

/**
 * Extracts an ATX heading line (`#` … `######` with up to three leading spaces) into its
 * level, trimmed text, and text offset.
 *
 * @param line - The candidate line
 * @returns The heading level (1–6), raw inline text, and text offset, or `undefined`
 *
 * @example
 * ```ts
 * extractHeading('## Title') // { level: 2, text: 'Title', offset: 3 }
 * ```
 */
export function extractHeading(line: string): HeadingMatch | undefined {
	const state = { spaces: 0 }
	for (let index = 0; index < line.length && line.charCodeAt(index) === 32; index += 1) {
		state.spaces += 1
		if (state.spaces > 3) return undefined
	}
	const trimmed = line.slice(state.spaces)
	if (trimmed.charCodeAt(0) !== 35) return undefined
	// The lookahead refuses a shorter run in one step, so a failed match never reads the run again.
	const match = /^(#{1,6})(?:[ \t]+(?![ \t])([^\r\n]*))?$/.exec(trimmed)
	if (!match || match[1] === undefined) return undefined
	const level = match[1].length
	const raw = match[2] ?? ''
	const body = normalizeParagraphLine({ text: raw, segments: [] }, false).text
	let end = body.length
	for (let index = body.length - 1; body.charCodeAt(index) === 35; index -= 1) end = index
	const closes = end === 0 || body[end - 1] === ' ' || body[end - 1] === '\t'
	const text = closes
		? normalizeParagraphLine({ text: body.slice(0, end), segments: [] }, false).text
		: body
	return { level, text, offset: line.length - raw.length }
}

/**
 * Extracts a fenced-code opening line (```` ``` ```` or `~~~` with up to three leading spaces,
 * optionally with an info string) into its `{ marker, lang, meta }`.
 *
 * @remarks
 * The info string is decoded, then divided at its first space or tab.
 *
 * @param line - The candidate line
 * @returns The fence marker run, its language tag, and the rest of its info string, or `undefined`
 *
 * @example
 * ```ts
 * extractFence('```ts title="a b"') // { marker: '```', lang: 'ts', meta: 'title="a b"' }
 * ```
 */
export function extractFence(line: string): FenceMatch | undefined {
	const start = [0, 1, 2, 3].find((index) => line[index] !== ' ')
	const marker = start === undefined ? undefined : line[start]
	if (start === undefined || (marker !== '`' && marker !== '~')) return undefined
	const run = countMarkdownRun(line, start, line.length)
	const raw = line.slice(start + run)
	if (run < 3 || raw.includes('\n') || raw.includes('\r')) return undefined
	// A backtick in a backtick fence's info string is invalid (ambiguous with a span).
	if (marker === '`' && raw.includes('`')) return undefined
	const decoded = unescapeText(raw).replace(/^[ \t]+/, '')
	let end = decoded.length
	for (let index = end - 1; decoded[index] === ' ' || decoded[index] === '\t'; index -= 1) {
		end = index
	}
	const info = decoded.slice(0, end)
	const gap = info.search(/[ \t]/)
	const lang = gap === -1 ? info : info.slice(0, gap)
	return {
		marker: marker.repeat(run),
		lang: lang === '' ? undefined : lang,
		meta: gap === -1 ? undefined : info.slice(gap).replace(/^[ \t]+/, ''),
	}
}

/**
 * Extracts the start condition of the HTML block a line opens.
 *
 * @param line - The candidate line
 * @returns The condition, or `undefined` when the line starts no HTML block
 *
 * @example
 * ```ts
 * extractHTMLCondition('<div class="a">') // 'block'
 * ```
 */
export function extractHTMLCondition(line: string): HTMLBlockCondition | undefined {
	const start = [0, 1, 2, 3].find((index) => line[index] !== ' ')
	if (start === undefined || line[start] !== '<') return undefined
	if (line.startsWith('<!--', start)) return 'comment'
	if (line.startsWith('<?', start)) return 'instruction'
	if (line.startsWith('<![CDATA[', start)) return 'cdata'
	const rest = line.slice(start)
	if (/^<![A-Za-z]/.test(rest)) return 'declaration'
	const opener = /^<(\/?)([A-Za-z][A-Za-z0-9-]*)/.exec(rest)
	const name = opener?.[2]?.toLowerCase()
	if (opener === null || name === undefined) return undefined
	const tail = rest.slice(opener[0].length)
	if (opener[1] === '' && HTML_LITERAL_NAMES.includes(name))
		return /^(?:[ \t>]|$)/.test(tail) ? 'literal' : undefined
	if (/^(?:[ \t>]|\/>|$)/.test(tail) && HTML_BLOCK_NAMES.includes(name)) return 'block'
	const end = locateHTMLTag(line, start, line.length)
	return end !== undefined && /^[ \t]*$/.test(line.slice(end)) ? 'complete' : undefined
}

/**
 * Checks whether a line meets the end condition of an HTML block.
 *
 * @param line - The candidate line
 * @param condition - The start condition of the open block
 * @returns True if the block ends at the line; false otherwise
 *
 * @example
 * ```ts
 * matchesHTMLClose('a -->', 'comment') // true
 * ```
 */
export function matchesHTMLClose(line: string, condition: HTMLBlockCondition): boolean {
	switch (condition) {
		case 'literal': {
			const text = line.toLowerCase()
			return HTML_LITERAL_NAMES.some((name) => text.includes(`</${name}>`))
		}
		case 'comment':
			return line.includes('-->')
		case 'instruction':
			return line.includes('?>')
		case 'declaration':
			return line.includes('>')
		case 'cdata':
			return line.includes(']]>')
		case 'block':
		case 'complete':
			return /^[ \t]*$/.test(line)
	}
}

/**
 * Extracts the exact delimiter character that opens a markdown list marker (`-`, `*`, `+`, `.`,
 * or `)`) so sibling lists with different delimiters split per CommonMark.
 *
 * @param line - The candidate line
 * @returns The list delimiter character, or `undefined` when not a list item
 *
 * @example
 * ```ts
 * extractListDelimiter('1) item') // ')'
 * extractListDelimiter('- item') // '-'
 * ```
 */
export function extractListDelimiter(line: string): ListDelimiter | undefined {
	const bullet = /^[ \t]*([-*+])(?:[ \t]|$)/.exec(line)
	if (bullet?.[1] === '-' || bullet?.[1] === '*' || bullet?.[1] === '+') return bullet[1]
	const ordered = /^[ \t]*\d{1,9}([.)])(?:[ \t]|$)/.exec(line)
	if (ordered?.[1] === '.' || ordered?.[1] === ')') return ordered[1]
	return undefined
}

/**
 * Extracts a list-item line (`-` / `*` / `+` bullet, or `1.` / `1)` ordinal) into its
 * {@link ListItemMatch}, including empty items, tab-expanded indent columns, and the
 * CommonMark 5-space indented-code marker width cap.
 *
 * @param line - The candidate line
 * @returns The list-item parts, or `undefined` when not a list item
 *
 * @example
 * ```ts
 * extractListItem('- item') // { ordered: false, start: 1, content: 'item', indent: 0, marker: 2 }
 * ```
 */
export function extractListItem(line: string): ListItemMatch | undefined {
	const match = /^([ \t]*)(?:([-*+])|(\d{1,9})([.)]))(?:([ \t]*)(?![ \t])([^\r\n]*))?$/.exec(line)
	if (!match || match[1] === undefined) return undefined
	const bullet = match[2]
	const digits = match[3]
	const orderedDelimiter = match[4]
	const markerWidth =
		bullet !== undefined ? 1 : (digits?.length ?? 0) + (orderedDelimiter?.length ?? 0)
	const postWs = match[5] ?? ''
	const rest = match[6] ?? ''
	if (postWs.length === 0 && rest.length > 0) return undefined
	const indent = computeColumnIndent(match[1])
	const ordered = bullet === undefined
	const start = ordered ? (parseInteger(digits) ?? 1) : 1
	if (rest.length === 0) {
		return { ordered, start, content: '', indent, marker: indent + markerWidth + 1 }
	}
	const afterMarkerCol = indent + markerWidth
	const postState = { cols: 0 }
	for (let index = 0; index < postWs.length; index += 1) {
		const code = postWs.charCodeAt(index)
		if (code === 32) {
			postState.cols += 1
		} else if (code === 9) {
			const width = DEFAULT_LAYOUT_TAB
			const cur = afterMarkerCol + postState.cols
			postState.cols += width - (cur % width)
		}
	}
	if (postState.cols >= 5) {
		const content = stripColumnIndent(postWs, 1).text + rest
		return {
			ordered,
			start,
			content,
			indent,
			marker: indent + markerWidth + 1,
		}
	}
	return {
		ordered,
		start,
		content: rest,
		indent,
		marker: indent + markerWidth + postState.cols,
	}
}

/**
 * Strips one level of blockquote marker (`>` plus one optional following space or tab) from
 * an offset-bearing blockquote line, so the de-quoted source re-parses as nested
 * blocks without losing its original coordinates.
 *
 * @param source - A blockquote line (per {@link isQuote})
 * @returns The source with its leading `>` and optional space removed
 *
 * @example
 * ```ts
 * stripQuote({ text: '> text', segments: [{ offset: 0, start: 0, end: 6 }] })
 * // { text: 'text', segments: [{ offset: 0, start: 2, end: 6 }] }
 * ```
 */
export function stripQuote(source: MarkdownSource): MarkdownSource {
	const marker = /^\s{0,3}>[ \t]?/.exec(source.text)?.[0] ?? ''
	return sliceSource(source, marker.length, source.text.length)
}

/**
 * Splits one GFM table row into its cell strings — outer pipes are optional, a pipe
 * escaped by an odd backslash run is literal, pipes inside inline backtick code spans do not
 * split cells, and a single leading/trailing outer pipe is stripped.
 *
 * @param row - The raw table row line
 * @returns The row's cells, in column order
 *
 * @example
 * ```ts
 * splitTableRow('|a|b|') // ['a', 'b']
 * ```
 */
export function splitTableRow(row: string): readonly string[] {
	return splitTableSources({ text: row, segments: [] }).map((cell) => cell.text)
}

/**
 * Splits an offset-bearing bare pipe row on every unescaped `|` outside backtick code spans
 * without stripping leading or trailing outer pipes, honoring backslash parity and preserving
 * exact UTF-16 `MarkdownSegment` provenance across `k + 1` cells for `k` unescaped pipes.
 *
 * @param row - The offset-bearing pipe-delimited row
 * @returns The row's `k + 1` cells with their original-string coordinates
 *
 * @example
 * ```ts
 * splitBarePipeSources(splitLines(' | a | b ')[0]).map((cell) => cell.text) // ['', ' a ', ' b']
 * ```
 */
export function splitBarePipeSources(row: MarkdownSource): readonly MarkdownSource[] {
	const source = trimSource(row)
	const text = source.text
	const length = text.length
	const cells: MarkdownSource[] = []
	const pieces: MarkdownSource[] = []
	const state: {
		start: number
		pieceOffset: number
		index: number
		runs: ReadonlyMap<number, number> | undefined
		// Ends at the next unescaped pipe, which no tag holds.
		window: string | undefined
		missing: Set<string>
	} = {
		start: 0,
		pieceOffset: 0,
		index: 0,
		runs: undefined,
		window: undefined,
		missing: new Set(),
	}
	const bar = /(?<!\\)\|/g
	while (state.index < length) {
		const code = text.charCodeAt(state.index)
		if (code === 92 && state.index + 1 < length && text.charCodeAt(state.index + 1) === 124) {
			if (state.start < state.index) pieces.push(sliceSource(source, state.start, state.index))
			const span = projectMarkdownSpan(source, state.index, state.index + 2)
			pieces.push({
				text: '|',
				segments: span === undefined ? [] : [{ offset: 0, start: span.start, end: span.end }],
			})
			state.index += 2
			state.start = state.index
			continue
		}
		if (code === 92 && state.index + 1 < length) {
			state.index += 2
			continue
		}
		if (code === 96 || code === 60) {
			const run = code === 96 ? countMarkdownRun(text, state.index, length) : 1
			if (code === 96) state.runs ??= collectBacktickRuns(text, 0, length)
			else if (state.window === undefined || state.index >= state.window.length) {
				bar.lastIndex = state.index
				state.window = text.slice(0, bar.exec(text)?.index ?? length)
				state.missing = new Set()
			}
			const end =
				code === 60
					? locateHTMLTag(state.window ?? '', state.index, state.window?.length ?? 0, state.missing)
					: (state.runs?.get(run) ?? -1) > state.index
						? scanCode(text, state.index, length)?.end
						: undefined
			if (end !== undefined) {
				while (state.index < end) {
					if (
						text.charCodeAt(state.index) === 92 &&
						state.index + 1 < end &&
						text.charCodeAt(state.index + 1) === 124
					) {
						if (state.start < state.index) {
							pieces.push(sliceSource(source, state.start, state.index))
						}
						const span = projectMarkdownSpan(source, state.index, state.index + 2)
						pieces.push({
							text: '|',
							segments: span === undefined ? [] : [{ offset: 0, start: span.start, end: span.end }],
						})
						state.index += 2
						state.start = state.index
						continue
					}
					state.index += 1
				}
				continue
			}
			state.index += run
			continue
		}
		if (code === 124) {
			if (state.start < state.index || pieces.length === state.pieceOffset) {
				pieces.push(sliceSource(source, state.start, state.index))
			}
			cells.push(joinSources(pieces.slice(state.pieceOffset), ''))
			state.pieceOffset = pieces.length
			state.index += 1
			state.start = state.index
			continue
		}
		state.index += 1
	}
	if (state.start < length || pieces.length > state.pieceOffset || cells.length === 0) {
		pieces.push(sliceSource(source, state.start, length))
	}
	cells.push(joinSources(pieces.slice(state.pieceOffset), ''))
	return cells
}

/**
 * Splits an offset-bearing GFM table row into offset-bearing cells, honoring backslash parity,
 * backtick code spans, and strict outer pipe stripping.
 *
 * @param row - The offset-bearing table row
 * @returns The row's cells with their original-string coordinates
 *
 * @example
 * ```ts
 * splitTableSources(splitLines('| a\\|b |')[0]).map((cell) => cell.text) // [' a|b ']
 * ```
 */
export function splitTableSources(row: MarkdownSource): readonly MarkdownSource[] {
	const cells = splitBarePipeSources(row)
	const first = cells.length >= 2 && isEmptyString(cells[0]?.text ?? '') ? 1 : 0
	const end =
		cells.length - first > 0 &&
		cells.length >= 2 &&
		isEmptyString(cells[cells.length - 1]?.text ?? '')
			? cells.length - 1
			: cells.length
	return first >= end ? [] : cells.slice(first, end)
}

/**
 * Derives the per-column {@link TableAlign} list from a GFM delimiter row — `:---`
 * left, `---:` right, `:---:` center, and `---` as the explicit no-alignment
 * marker represented by `null`.
 *
 * @param delimiter - The table's delimiter row
 * @returns One alignment per column, in column order
 *
 * @example
 * ```ts
 * delimiterToAlignments('| :--- | ---: |') // ['left', 'right']
 * ```
 */
export function delimiterToAlignments(delimiter: string): ReadonlyArray<TableAlign | null> {
	return splitTableRow(delimiter).map((cell) => {
		const text = cell.trim()
		const left = text.startsWith(':')
		const right = text.endsWith(':')
		if (left && right) return 'center'
		if (right) return 'right'
		if (left) return 'left'
		return null
	})
}

//  Block phase

/**
 * Checks whether the line at `index` starts a new block kind that interrupts a paragraph
 * (heading / fence / thematic break / blockquote / HTML block of any condition but `complete` /
 * non-empty unordered or `1.` list / table).
 *
 * @param lines - The document's lines
 * @param index - The line index to test
 * @returns True if the line begins a different block; false otherwise
 *
 * @example
 * ```ts
 * startsBlock(['text', '## Heading'], 1) // true
 * ```
 */
export function startsBlock(lines: readonly string[], index: number): boolean {
	const line = lines[index] ?? ''
	const list = extractListItem(line)
	const condition = extractHTMLCondition(line)
	return (
		extractHeading(line) !== undefined ||
		extractFence(line) !== undefined ||
		isThematicBreak(line) ||
		isQuote(line) ||
		(condition !== undefined && condition !== 'complete') ||
		(list !== undefined &&
			list.indent < 4 &&
			(!list.ordered || list.start === 1) &&
			list.content.length > 0) ||
		isTableStart(line, lines[index + 1])
	)
}

//  Inline phase

/**
 * Resolves backslash escapes and character references in a raw string to their literal
 * characters in one pass — used for a link `href` and a fence's info string, which are
 * not otherwise inline-parsed.
 *
 * @param text - The raw text possibly carrying `\x` escapes and `&name;` references
 * @returns The text with each escapable `\x` reduced to `x` and each known reference decoded
 *
 * @example
 * ```ts
 * unescapeText('\\*hi\\* &amp; \\&amp;') // '*hi* & &amp;'
 * ```
 */
export function unescapeText(text: string): string {
	return text.replace(MARKDOWN_ESCAPE_PATTERN, (match) => {
		if (match.startsWith('&')) return decodeEntities(match)
		return isEscapable(match.slice(1)) ? match.slice(1) : match
	})
}

/**
 * Merges adjacent text nodes into one — the inline scanner emits a text node per
 * unrecognized character, so coalescing keeps the AST clean and assertion-friendly.
 *
 * @param nodes - The inline nodes (possibly with adjacent text runs)
 * @param spans - The optional operation-owned span memo; inserts merged-node entries
 *   without deleting or replacing constituent entries
 * @returns The nodes with consecutive text nodes concatenated
 *
 * @example
 * ```ts
 * coalesceText([{ element: 'text', value: 'a' }, { element: 'text', value: 'b' }])
 * // [{ element: 'text', value: 'ab' }]
 * ```
 */
export function coalesceText(
	nodes: readonly InlineNode[],
	spans?: Map<MarkdownNode, MarkdownSpan>,
): readonly InlineNode[] {
	const log: InlineNode[] = []
	const state: {
		first: InlineNode | undefined
		last: InlineNode | undefined
		value: string | undefined
		complete: boolean
	} = { first: undefined, last: undefined, value: undefined, complete: false }
	for (const node of nodes) {
		if (node.element === 'text' && state.first?.element === 'text') {
			state.last = node
			state.value = (state.value ?? state.first.value) + node.value
			state.complete = state.complete && (spans?.has(node) ?? false)
			continue
		}
		if (state.first !== undefined) {
			const merged: InlineNode =
				state.value === undefined ? state.first : { element: 'text', value: state.value }
			if (spans !== undefined && state.value !== undefined && state.complete) {
				const left = spans.get(state.first)
				const right = state.last === undefined ? undefined : spans.get(state.last)
				if (left !== undefined && right !== undefined)
					spans.set(merged, { start: left.start, end: right.end })
			}
			log.push(merged)
		}
		state.first = node
		state.last = node
		state.value = undefined
		state.complete = spans?.has(node) ?? false
	}
	if (state.first === undefined) return log
	const merged: InlineNode =
		state.value === undefined ? state.first : { element: 'text', value: state.value }
	if (spans !== undefined && state.value !== undefined && state.complete) {
		const left = spans.get(state.first)
		const right = state.last === undefined ? undefined : spans.get(state.last)
		if (left !== undefined && right !== undefined)
			spans.set(merged, { start: left.start, end: right.end })
	}
	log.push(merged)
	return log
}

/**
 * Scans an inline code span at `start` (a `` ` ``-run … a matching `` ` ``-run of the
 * same length, folding line breaks to spaces per CommonMark). Returns the span's literal text +
 * end index, or `undefined` when no matching closer exists.
 *
 * @param source - The inline source text
 * @param start - The index of the opening backtick
 * @param to - The exclusive end of the scan window
 * @returns The span text + end index, or `undefined`
 *
 * @example
 * ```ts
 * scanCode('`code`', 0, 6) // { value: 'code', end: 6 }
 * ```
 */
export function scanCode(source: string, start: number, to: number): CodeSpanMatch | undefined {
	if (start >= to || source.charCodeAt(start) !== 96) return undefined
	const run = countMarkdownRun(source, start, to)
	if (run === 0) return undefined
	const search = { at: source.indexOf('`', start + run) }
	while (search.at !== -1 && search.at + run <= to) {
		const closeAt = search.at
		const width = countMarkdownRun(source, closeAt, source.length)
		if (width === run) {
			const raw = source.slice(start + run, closeAt)
			const folded = raw.includes('\n') ? raw.replaceAll('\n', ' ') : raw
			const value =
				folded.length >= 2 &&
				folded.charCodeAt(0) === 32 &&
				folded.charCodeAt(folded.length - 1) === 32 &&
				/[^ ]/.test(folded)
					? folded.slice(1, -1)
					: folded
			return { value, end: closeAt + run }
		}
		search.at = source.indexOf('`', closeAt + width)
	}
	return undefined
}

/**
 * Scans a link destination at `start`, in its `<…>` form or its bare form.
 *
 * @param source - The text that holds the destination
 * @param start - The index of the destination's first character
 * @param to - The exclusive end of the scan window
 * @returns The resolved address and its end, or `undefined` when neither form holds
 *
 * @example
 * ```ts
 * scanLinkDestination('<a b>', 0, 5) // { value: 'a b', end: 5 }
 * ```
 */
export function scanLinkDestination(
	source: string,
	start: number,
	to: number,
): LinkPartMatch | undefined {
	const state = { index: start, open: 0 }
	if (source[start] === '<') {
		for (state.index += 1; state.index < to; state.index += 1) {
			const character = source[state.index]
			if (character === '\n' || character === '\r' || character === '<') return undefined
			if (character === '>') {
				const value = unescapeText(source.slice(start + 1, state.index))
				return { value, end: state.index + 1 }
			}
			if (character === '\\' && isEscapable(source[state.index + 1] ?? '')) state.index += 1
		}
		return undefined
	}
	for (; state.index < to; state.index += 1) {
		const code = source.charCodeAt(state.index)
		if (code <= 32 || code === 127) break
		if (code === 92 && isEscapable(source[state.index + 1] ?? '')) state.index += 1
		else if (code === 40) {
			state.open += 1
			if (state.open > LINK_PARENTHESES_LIMIT) return undefined
		} else if (code === 41) {
			if (state.open === 0) break
			state.open -= 1
		}
	}
	const end = Math.min(state.index, to)
	if (end <= start || state.open > 0) return undefined
	return { value: unescapeText(source.slice(start, end)), end }
}

/**
 * Scans a link title at `start`, in double quotes, single quotes, or parentheses.
 *
 * @param source - The text that holds the title
 * @param start - The index of the title's opening delimiter
 * @param to - The exclusive end of the scan window
 * @returns The resolved title and its end, or `undefined` when no form holds
 *
 * @example
 * ```ts
 * scanLinkTitle('"a \\"b\\""', 0, 9) // { value: 'a "b"', end: 9 }
 * ```
 */
export function scanLinkTitle(
	source: string,
	start: number,
	to: number,
): LinkPartMatch | undefined {
	const open = start < to ? source[start] : undefined
	if (open !== '"' && open !== "'" && open !== '(') return undefined
	const close = open === '(' ? ')' : open
	const state = { index: start + 1, blank: false }
	for (; state.index < to; state.index += 1) {
		const character = source[state.index]
		if (character === close) {
			const value = unescapeText(source.slice(start + 1, state.index))
			return { value, end: state.index + 1 }
		}
		if (character === '(' && open === '(') return undefined
		if (character === '\n' || character === '\r') {
			if (state.blank) return undefined
			state.blank = true
			if (character === '\r' && source[state.index + 1] === '\n') state.index += 1
			continue
		}
		if (character !== ' ' && character !== '\t') state.blank = false
		if (character === '\\' && isEscapable(source[state.index + 1] ?? '')) state.index += 1
	}
	return undefined
}

/**
 * Scans the parenthesized address and title of an inline link at `start`.
 *
 * @param source - The inline source text
 * @param start - The index of the opening `(`
 * @param to - The exclusive end of the scan window
 * @returns The resolved resource and its end, or `undefined` when the form does not hold
 *
 * @example
 * ```ts
 * scanLinkResource('(url "t")', 0, 9) // { href: 'url', title: 't', end: 9 }
 * ```
 */
export function scanLinkResource(
	source: string,
	start: number,
	to: number,
): LinkResourceMatch | undefined {
	if (start >= to || source[start] !== '(') return undefined
	// Matches at every position: spaces and tabs with at most one line ending.
	const gap = /[ \t]*(?:(?:\r\n?|\n)[ \t]*)?/y
	gap.lastIndex = start + 1
	gap.test(source)
	const from = gap.lastIndex
	if (from < to && source[from] === ')') return { href: '', end: from + 1 }
	const destination = scanLinkDestination(source, from, to)
	if (destination === undefined) return undefined
	gap.lastIndex = destination.end
	gap.test(source)
	const title =
		gap.lastIndex > destination.end ? scanLinkTitle(source, gap.lastIndex, to) : undefined
	if (title !== undefined) {
		gap.lastIndex = title.end
		gap.test(source)
	}
	const close = gap.lastIndex
	if (close >= to || source[close] !== ')') return undefined
	return {
		href: destination.value,
		...(title === undefined || title.value === '' ? {} : { title: title.value }),
		end: close + 1,
	}
}

/**
 * Scans a link label `[…]` at `start`, which holds no unescaped bracket.
 *
 * @param source - The text that holds the label
 * @param start - The index of the opening `[`
 * @param to - The exclusive end of the scan window
 * @returns The label as written and its end, or `undefined` when the form does not hold
 *
 * @example
 * ```ts
 * scanLinkLabel('[a \\] b]', 0, 8) // { value: 'a \\] b', end: 8 }
 * ```
 */
export function scanLinkLabel(
	source: string,
	start: number,
	to: number,
): LinkPartMatch | undefined {
	if (start >= to || source[start] !== '[') return undefined
	const state = { index: start + 1, count: 0, visible: false }
	for (; state.index < to; state.index += 1) {
		const code = source.charCodeAt(state.index)
		if (code === 91) return undefined
		if (code === 93) {
			if (!state.visible) return undefined
			return { value: source.slice(start + 1, state.index), end: state.index + 1 }
		}
		if (code !== 32 && code !== 9 && code !== 10 && code !== 13) state.visible = true
		// A low surrogate belongs to the character that the unit before it opened.
		if (code < 0xdc00 || code > 0xdfff) state.count += 1
		if (code === 92 && isEscapable(source[state.index + 1] ?? '')) {
			state.index += 1
			state.count += 1
		}
		if (state.count > LINK_LABEL_LIMIT) return undefined
	}
	return undefined
}

/**
 * Normalizes a link label to the key that matches it to its definition.
 *
 * @param label - The label as written
 * @returns The case-folded label with each run of spaces, tabs, and line endings as one space
 *
 * @example
 * ```ts
 * normalizeLinkLabel(' Harbor\n Light ') // 'harbor light'
 * ```
 */
export function normalizeLinkLabel(label: string): string {
	return (
		label
			.replace(/[ \t\r\n]+/g, ' ')
			.replace(/^ | $/g, '')
			.toLowerCase()
			// Unicode case folding keeps a dotless i apart from i, and its upper case is I.
			.replace(/[^\u0131]+/g, (run) => run.toUpperCase().toLowerCase())
	)
}

/**
 * Scans a link reference definition `[label]: destination "title"` that starts at `start`.
 *
 * @remarks
 * The definition can cover several lines. A title that text follows on its own later line is no
 * part of the definition.
 *
 * @param source - The paragraph text that holds the definition
 * @param start - The index of the opening `[`
 * @returns The definition and the start of the line after it, or `undefined`
 *
 * @example
 * ```ts
 * scanLinkDefinition('[a]: /b "t"', 0) // { label: 'a', href: '/b', title: 't', end: 11 }
 * ```
 */
export function scanLinkDefinition(source: string, start: number): LinkDefinition | undefined {
	const to = source.length
	const label = scanLinkLabel(source, start, to)
	if (label === undefined || source[label.end] !== ':') return undefined
	const gap = /[ \t]*(?:(?:\r\n?|\n)[ \t]*)?/y
	const ending = /[ \t]*(?:\r\n?|\n|$)/y
	gap.lastIndex = label.end + 1
	gap.test(source)
	const destination = scanLinkDestination(source, gap.lastIndex, to)
	if (destination === undefined) return undefined
	gap.lastIndex = destination.end
	gap.test(source)
	const title =
		gap.lastIndex > destination.end ? scanLinkTitle(source, gap.lastIndex, to) : undefined
	const resource = { label: label.value, href: destination.value }
	if (title !== undefined) {
		ending.lastIndex = title.end
		if (ending.test(source))
			return {
				...resource,
				...(title.value === '' ? {} : { title: title.value }),
				end: ending.lastIndex,
			}
	}
	ending.lastIndex = destination.end
	return ending.test(source) ? { ...resource, end: ending.lastIndex } : undefined
}

/**
 * Locates an autolink `<uri>` or `<email>` at `start`.
 *
 * @remarks
 * The address is verbatim: neither a backslash escape nor a character reference is resolved.
 *
 * @param source - The inline source text
 * @param start - The index of the opening `<`
 * @param to - The exclusive end of the scan window
 * @returns The address and syntax bounds, or `undefined`
 *
 * @example
 * ```ts
 * locateAutolink('<a@x.dev>', 0, 9) // { href: 'mailto:a@x.dev', close: 8, end: 9 }
 * ```
 */
export function locateAutolink(source: string, start: number, to: number): LinkBounds | undefined {
	if (source[start] !== '<') return undefined
	const state = { index: start + 1 }
	for (; state.index < to; state.index += 1) {
		const code = source.charCodeAt(state.index)
		if (code === 62) break
		if (code <= 32 || code === 127 || code === 60) return undefined
	}
	if (state.index >= to) return undefined
	const text = source.slice(start + 1, state.index)
	const bounds = { close: state.index, end: state.index + 1 }
	if (/^[A-Za-z][A-Za-z0-9+.-]{1,31}:/.test(text)) return { href: text, ...bounds }
	const email =
		/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/
	return email.test(text) ? { href: `mailto:${text}`, ...bounds } : undefined
}

/**
 * Checks whether `http://`, `https://`, or `www.` stands at `start`, at the start of the text or
 * after white space, `*`, `_`, `~`, or `(`.
 *
 * @param source - The inline source text
 * @param start - The index to test
 * @returns True if a bare address can start there; false otherwise
 *
 * @example
 * ```ts
 * matchesAddressStart('(www.x.dev)', 1) // true
 * matchesAddressStart('"www.x.dev"', 1) // false
 * ```
 */
export function matchesAddressStart(source: string, start: number): boolean {
	if (start > 0 && !/[\t-\r *_~(]/.test(source[start - 1] ?? '')) return false
	const opening = /[Hh][Tt][Tt][Pp][Ss]?:\/\/|www\./y
	opening.lastIndex = start
	return opening.test(source)
}

/**
 * Finds the end of a bare address before its trailing punctuation leaves it — the first white
 * space or `<` of `[start, to)`, or `to`.
 *
 * @param source - The inline source text
 * @param start - The inclusive scan start
 * @param to - The exclusive scan end
 * @returns The index of that character, or `to`
 *
 * @example
 * ```ts
 * findAddressEnd('www.x.dev/a. b', 0, 14) // 12
 * ```
 */
export function findAddressEnd(source: string, start: number, to: number): number {
	const state = { index: start }
	for (; state.index < to; state.index += 1) {
		const code = source.charCodeAt(state.index)
		if (code === 32 || code === 60 || (code >= 9 && code <= 13)) break
	}
	return state.index
}

/**
 * Locates a bare address that opens with `http://`, `https://`, or `www.` at `start`.
 *
 * @remarks
 * The address needs a domain of two or more segments whose last two hold no `_`. It runs to white
 * space or `<`, less its trailing punctuation, a `)` with no partner inside it, and a trailing
 * character reference. It is verbatim: neither a backslash escape nor a reference is resolved.
 *
 * @param source - The inline source text
 * @param start - The index of the first character of the address
 * @param to - The exclusive end of the scan window
 * @returns The address and syntax bounds, or `undefined`
 *
 * @example
 * ```ts
 * locateAddress('www.x.dev.', 0, 10) // { href: 'http://www.x.dev', close: 9, end: 9 }
 * ```
 */
export function locateAddress(source: string, start: number, to: number): LinkBounds | undefined {
	if (!matchesAddressStart(source, start)) return undefined
	const bare = source.startsWith('www.', start)
	const from = bare ? start + 4 : source.indexOf('/', start) + 2
	const domain = /[\p{L}\p{N}\p{M}_-]+(?:\.[\p{L}\p{N}\p{M}_-]+)*/uy
	domain.lastIndex = from
	const segments = (domain.exec(source)?.[0] ?? '').slice(0, Math.max(0, to - from)).split('.')
	if (segments.length < 2 || segments.slice(-2).some((part) => part === '' || part.includes('_')))
		return undefined
	const state = { end: findAddressEnd(source, from, to), surplus: 0 }
	for (let index = from; index < state.end; index += 1) {
		const code = source.charCodeAt(index)
		if (code === 41) state.surplus += 1
		if (code === 40) state.surplus -= 1
	}
	while (state.end > from) {
		const character = source[state.end - 1] ?? ''
		if (character === ')') {
			if (state.surplus <= 0) break
			state.surplus -= 1
			state.end -= 1
		} else if (character === ';') {
			const name = { index: state.end - 1 }
			while (/[A-Za-z0-9]/.test(source[name.index - 1] ?? '')) name.index -= 1
			if (name.index === state.end - 1 || source[name.index - 1] !== '&') break
			state.end = name.index - 1
		} else if ('?!.,:*_~"\''.includes(character)) state.end -= 1
		else break
	}
	const text = source.slice(start, state.end)
	return { href: bare ? `http://${text}` : text, close: state.end, end: state.end }
}

/**
 * Locates a bare electronic mail address by the `@` at `at`.
 *
 * @remarks
 * The local part takes ASCII letters, digits, `.`, `-`, `_`, and `+` back to `from`, and stands at
 * the start of the text or after white space, `*`, `_`, `~`, or `(`. The domain needs two or more
 * segments, ends in neither `-` nor `_`, and its last segment starts with no digit. The address
 * starts at `end` less the length of the address in `href`.
 *
 * @param source - The inline source text
 * @param at - The index of the `@`
 * @param from - The first index that the local part can take
 * @param to - The exclusive end of the scan window
 * @returns The address and syntax bounds, or `undefined`
 *
 * @example
 * ```ts
 * locateMailbox('a@x.dev.', 1, 0, 8) // { href: 'mailto:a@x.dev', close: 7, end: 7 }
 * ```
 */
export function locateMailbox(
	source: string,
	at: number,
	from: number,
	to: number,
): LinkBounds | undefined {
	if (source[at] !== '@') return undefined
	const state = { start: at }
	while (state.start > from && /[A-Za-z0-9._+-]/.test(source[state.start - 1] ?? ''))
		state.start -= 1
	if (state.start === at) return undefined
	if (state.start > 0 && !/[\t-\r *_~(]/.test(source[state.start - 1] ?? '')) return undefined
	const domain = /[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*/y
	domain.lastIndex = at + 1
	const name = (domain.exec(source)?.[0] ?? '').slice(0, Math.max(0, to - at - 1))
	// No top-level domain starts with a digit, so a package with its version is text.
	if (!name.includes('.') || !/[A-Za-z0-9]$/.test(name) || /\.[0-9][^.]*$/.test(name))
		return undefined
	const end = at + 1 + name.length
	return { href: `mailto:${source.slice(state.start, end)}`, close: end, end }
}

/**
 * Collects the bare addresses among the candidates that the inline phase met inside open brackets,
 * after every bracket is resolved.
 *
 * @remarks
 * A candidate inside a code span, a link, an image, or a tag gives none, and neither does an
 * address that runs into one.
 *
 * @param source - The inline source text
 * @param candidates - The candidates in source order
 * @param bounds - The located constructs of the window
 * @param to - The exclusive end of the scan window
 * @returns The addresses by start index
 *
 * @example
 * ```ts
 * const bounds = collectInlineBounds('[ www.x.dev', 0, 11)
 * collectHeldAddresses('[ www.x.dev', [{ index: 2, from: 0 }], bounds, 11).get(2)?.end // 11
 * ```
 */
export function collectHeldAddresses(
	source: string,
	candidates: readonly AddressCandidate[],
	bounds: Pick<InlineBounds, 'codes' | 'links' | 'tags'>,
	to: number,
): ReadonlyMap<number, LinkBounds> {
	const addresses = new Map<number, LinkBounds>()
	const regions = [
		...Array.from(bounds.codes, ([start, { end }]) => ({ start, end })),
		...Array.from(bounds.links, ([start, { end }]) => ({ start, end })),
		...Array.from(bounds.tags, ([start, end]) => ({ start, end })),
	].sort((first, second) => first.start - second.start)
	const state = { index: 0, region: 0, refused: 0 }
	for (const { index, from } of candidates) {
		if (index < state.index) continue
		while ((regions[state.region]?.end ?? to) <= index && state.region < regions.length)
			state.region += 1
		const open = regions[state.region]?.start ?? to
		if (open <= index) continue
		if (source[index] === '@') {
			const mailbox = locateMailbox(source, index, Math.max(from, state.index), open)
			if (mailbox === undefined) continue
			addresses.set(mailbox.end - mailbox.href.length + 'mailto:'.length, mailbox)
			state.index = mailbox.end
			continue
		}
		if (index < state.refused) continue
		const address = locateAddress(source, index, open)
		if (address === undefined) {
			state.refused = findDomainEnd(source, index)
			continue
		}
		const whole = source[open] === '<' || findAddressEnd(source, address.end, open) < open
		if (whole || open === to) addresses.set(index, address)
		state.index = whole || open === to ? address.end : open
	}
	return addresses
}

/**
 * Finds the end of the run of domain characters and periods at `start`. After a domain is refused
 * no later address of that run has a valid one, because its last two segments are the same.
 *
 * @param source - The inline source text
 * @param start - The inclusive scan start
 * @returns The index one past the run
 *
 * @example
 * ```ts
 * findDomainEnd('www.a_b.c d', 0) // 9
 * ```
 */
export function findDomainEnd(source: string, start: number): number {
	const run = /[\p{L}\p{N}\p{M}_.-]*/uy
	run.lastIndex = start
	run.test(source)
	return run.lastIndex
}

/**
 * Locates the end of a raw HTML tag, comment, processing instruction, declaration, or CDATA
 * section at `start`.
 *
 * @param source - The inline source text
 * @param start - The index of the opening `<`
 * @param to - The exclusive end of the scan window
 * @param missing - The optional operation-owned set of terminators known to be absent from the
 *   rest of the window; receives each terminator this scan does not find
 * @returns The index one past the construct, or `undefined`
 *
 * @example
 * ```ts
 * locateHTMLTag('<a href="x">', 0, 12) // 12
 * ```
 */
export function locateHTMLTag(
	source: string,
	start: number,
	to: number,
	missing?: Set<string>,
): number | undefined {
	const terminator = source.startsWith('<!--', start)
		? '-->'
		: source.startsWith('<?', start)
			? '?>'
			: source.startsWith('<![CDATA[', start)
				? ']]>'
				: /^<![A-Za-z]/.test(source.slice(start, start + 3))
					? '>'
					: undefined
	if (terminator !== undefined) {
		if (missing?.has(terminator) === true) return undefined
		const at = source.indexOf(terminator, start + 2)
		if (at !== -1 && at + terminator.length <= to) return at + terminator.length
		missing?.add(terminator)
		return undefined
	}
	const tag =
		/<(?:[A-Za-z][A-Za-z0-9-]*(?:(?=[ \t\r\n])[ \t]*(?:(?:\r\n?|\n)[ \t]*)?[A-Za-z_:][A-Za-z0-9_.:-]*(?:[ \t]*(?:(?:\r\n?|\n)[ \t]*)?=[ \t]*(?:(?:\r\n?|\n)[ \t]*)?(?:[^ \t\r\n"'=<>`]+|'[^']*'|"[^"]*"))?)*[ \t]*(?:(?:\r\n?|\n)[ \t]*)?\/?|\/[A-Za-z][A-Za-z0-9-]*[ \t]*(?:(?:\r\n?|\n)[ \t]*)?)>/y
	tag.lastIndex = start
	return tag.test(source) && tag.lastIndex <= to ? tag.lastIndex : undefined
}

/**
 * Collects the start of the last whole backtick run of each length in `[from, to)`, so a run
 * has a closer only when the start for its length lies past it.
 *
 * @param source - The inline source text
 * @param from - The inclusive scan start
 * @param to - The exclusive scan end
 * @returns Map from run length to the start of the last whole run of that length
 *
 * @example
 * ```ts
 * collectBacktickRuns('`a` ``', 0, 6).get(1) // 2
 * ```
 */
export function collectBacktickRuns(
	source: string,
	from: number,
	to: number,
): ReadonlyMap<number, number> {
	const runs = new Map<number, number>()
	const state = { index: source.indexOf('`', from) }
	while (state.index !== -1 && state.index < to) {
		const run = countMarkdownRun(source, state.index, source.length)
		const whole = state.index + run <= to && source[state.index - 1] !== '`'
		if (whole) runs.set(run, state.index)
		state.index = source.indexOf('`', state.index + run)
	}
	return runs
}

/**
 * Collects every code span, link, image, autolink, bare address, and raw HTML tag of `[from, to)`
 * in one pass over a stack of open brackets.
 *
 * @remarks
 * A link holds no other link, an autolink included: the inner one is the link and the brackets
 * around it are text. A bare address inside brackets waits until they close, because link text
 * and the alternative content of an image keep it as text.
 *
 * @param source - The inline source text
 * @param from - The inclusive scan start
 * @param to - The exclusive scan end
 * @param definitions - Optional link resources by {@link normalizeLinkLabel} key, which resolve
 *   the full, collapsed, and shortcut reference forms
 * @returns The located constructs by start index
 *
 * @example
 * ```ts
 * collectInlineBounds('[a](b)', 0, 6).links.get(0) // { href: 'b', close: 2, end: 6 }
 * ```
 */
export function collectInlineBounds(
	source: string,
	from: number,
	to: number,
	definitions?: ReadonlyMap<string, LinkResource>,
): InlineBounds {
	const codes = new Map<number, CodeSpanMatch>()
	const links = new Map<number, LinkBounds>()
	const tags = new Map<number, number>()
	const missing = new Set<string>()
	const addresses = new Map<number, LinkBounds>()
	const held: AddressCandidate[] = []
	// Each opener is its index alone, because one object for each `[` costs more than the scan.
	const openers: number[] = []
	// A link opener at a stack position under `floor` stands around a link, so it opens none.
	const state: {
		index: number
		floor: number
		local: number
		refused: number
		runs: ReadonlyMap<number, number> | undefined
	} = {
		index: from,
		floor: 0,
		local: from,
		refused: from,
		runs: undefined,
	}
	while (state.index < to) {
		const start = state.index
		const code = source.charCodeAt(start)
		if (code === 92) {
			state.index += 2
			state.local = state.index
			continue
		}
		if (code === 64 || code === 72 || code === 104 || code === 119) {
			state.index += 1
			if (code !== 64 && (start < state.refused || !matchesAddressStart(source, start))) continue
			if (isNonEmptyArray(openers)) {
				held.push({ index: start, from: state.local })
				continue
			}
			const address =
				code === 64
					? locateMailbox(source, start, state.local, to)
					: locateAddress(source, start, to)
			if (address !== undefined) {
				addresses.set(
					code === 64 ? address.end - address.href.length + 'mailto:'.length : start,
					address,
				)
				state.index = address.end
				state.local = address.end
			} else if (code !== 64) state.refused = findDomainEnd(source, start)
			continue
		}
		if (code === 96) {
			state.runs ??= collectBacktickRuns(source, from, to)
			const run = countMarkdownRun(source, start, to)
			const span = (state.runs.get(run) ?? -1) > start ? scanCode(source, start, to) : undefined
			if (span !== undefined) codes.set(start, span)
			state.index = span?.end ?? start + run
			continue
		}
		if (code === 60) {
			const autolink = locateAutolink(source, start, to)
			if (autolink !== undefined) {
				links.set(start, autolink)
				state.floor = openers.length
				state.index = autolink.end
				continue
			}
			const end = locateHTMLTag(source, start, to, missing)
			if (end !== undefined) tags.set(start, end)
			state.index = end ?? start + 1
			continue
		}
		const marked = code === 33 && start + 1 < to && source.charCodeAt(start + 1) === 91
		if (marked || code === 91) {
			openers.push(start)
			state.index += marked ? 2 : 1
			continue
		}
		state.index += 1
		const opener = code === 93 ? openers.pop() : undefined
		if (opener === undefined) continue
		const image = source.charCodeAt(opener) === 33
		const active = image || openers.length >= state.floor
		state.floor = Math.min(state.floor, openers.length)
		if (!active) continue
		const inline = scanLinkResource(source, start + 1, to)
		const referenced = inline === undefined && definitions !== undefined && definitions.size > 0
		const label = referenced ? scanLinkLabel(source, start + 1, to) : undefined
		const own =
			referenced && label === undefined
				? scanLinkLabel(source, opener + (image ? 1 : 0), start + 1)
				: undefined
		// The brackets of a shorter label close inside a code span, an autolink, or a tag.
		const key = label ?? (own?.end === start + 1 ? own : undefined)
		const resource =
			inline ?? (key === undefined ? undefined : definitions?.get(normalizeLinkLabel(key.value)))
		if (resource === undefined) continue
		const collapsed = start + 3 <= to && source.startsWith('[]', start + 1)
		const end = inline?.end ?? label?.end ?? (collapsed ? start + 3 : start + 1)
		links.set(opener, { ...resource, close: start, end })
		if (!image) state.floor = openers.length
		state.index = end
	}
	if (isNonEmptyArray(held))
		for (const [start, address] of collectHeldAddresses(source, held, { codes, links, tags }, to))
			addresses.set(start, address)
	return { codes, links, tags, addresses }
}

/**
 * Locates an inline link `[text](href "title")` at `start`.
 *
 * @param source - The inline source text
 * @param start - The index of the opening `[`
 * @param to - The exclusive end of the scan window
 * @returns The resource, the label close, and the syntax end, or `undefined`
 *
 * @example
 * ```ts
 * locateLink('[text](url)', 0, 11) // { href: 'url', close: 5, end: 11 }
 * ```
 */
export function locateLink(source: string, start: number, to: number): LinkBounds | undefined {
	if (source[start] !== '[') return undefined
	return collectInlineBounds(source, start, to).links.get(start)
}

/**
 * Scans a link `[text](href)` at `start` and returns the parsed node and end index.
 *
 * @param source - The inline source text
 * @param start - The index of the opening `[`
 * @param to - The exclusive end of the scan window
 * @param depth - The current inline-recursion depth, capped at {@link MARKDOWN_MAX_DEPTH}
 * @returns The parsed link and end index, or `undefined` when the shape does not hold
 *
 * @example
 * ```ts
 * scanLink('[text](url)', 0, 11)
 * // { node: { element: 'link', href: 'url', children: [{ element: 'text', value: 'text' }] }, end: 11 }
 * ```
 */
export function scanLink(
	source: string,
	start: number,
	to: number,
	depth = 0,
): LinkScan | undefined {
	if (source[start] !== '[') return undefined
	const bounds = collectInlineBounds(source, start, to)
	const located = bounds.links.get(start)
	if (located === undefined) return undefined
	const { href, title, close, end } = located
	const children = scanInlineSource(
		{ text: source, segments: [] },
		start + 1,
		close,
		undefined,
		depth + 1,
		undefined,
		undefined,
		bounds,
	)
	return { node: { element: 'link', href, ...pickDefined({ title }), children }, end }
}

/**
 * Computes CommonMark emphasis and GitHub Flavored Markdown strikethrough pairing bounds across
 * `[from, to)` in linear time using delimiter flanking, intraword `_` refusal, mod-3 rule, and
 * `openersBottom` memoization.
 *
 * @remarks
 * A run of one or two `~` pairs with the nearest open run of the same length, and a longer run is
 * text. All three markers share one stack, so the first closer wins between them.
 *
 * @param source - The inline source text
 * @param from - The inclusive scan start
 * @param to - The exclusive scan end
 * @param bounds - Precomputed constructs to step over (computed for the window when absent)
 * @returns Map from opening delimiter index to its resolved emphasis bounds
 *
 * @example
 * ```ts
 * collectEmphasisBounds('**text**', 0, 8).get(0) // { strong: true, open: 2, close: 6, end: 8 }
 * ```
 */
export function collectEmphasisBounds(
	source: string,
	from: number,
	to: number,
	bounds?: InlineBounds,
): ReadonlyMap<number, EmphasisBounds> {
	const located = bounds ?? collectInlineBounds(source, from, to)
	const pairs = new Map<number, EmphasisBounds>()
	const stack: Array<{
		readonly marker: '*' | '_' | '~'
		readonly start: number
		readonly origLen: number
		curLen: number
		readonly canOpen: boolean
		readonly canClose: boolean
	}> = []
	const openersBottom: Record<string, number> = {}
	const cursor = { index: from }
	const addressed = located.addresses.size > 0
	while (cursor.index < to) {
		const address = addressed ? located.addresses.get(cursor.index) : undefined
		if (address !== undefined) {
			cursor.index = address.end
			continue
		}
		const code = source.charCodeAt(cursor.index)
		if (code === 92) {
			cursor.index += 2
			continue
		}
		if (code === 96 || code === 33 || code === 60 || code === 91) {
			cursor.index =
				located.codes.get(cursor.index)?.end ??
				located.links.get(cursor.index)?.end ??
				located.tags.get(cursor.index) ??
				cursor.index + 1
			continue
		}
		if (code !== 42 && code !== 95 && code !== 126) {
			cursor.index += 1
			continue
		}
		const marker = code === 42 ? '*' : code === 95 ? '_' : '~'
		const struck = marker === '~'
		const run = countMarkdownRun(source, cursor.index, to)
		if (struck && run > 2) {
			cursor.index += run
			continue
		}
		const runStart = cursor.index
		const runEnd = runStart + run
		// A character outside the Basic Multilingual Plane takes two units.
		const before = Array.from(source.slice(Math.max(0, runStart - 2), runStart)).at(-1)
		const after = Array.from(source.slice(runEnd, Math.min(to, runEnd + 2))).at(0)
		const beforeWs = isCommonMarkWhitespace(before)
		const afterWs = isCommonMarkWhitespace(after)
		const beforePunct = isCommonMarkPunctuation(before)
		const afterPunct = isCommonMarkPunctuation(after)
		const leftFlanking = !afterWs && (!afterPunct || beforeWs || beforePunct)
		const rightFlanking = !beforeWs && (!beforePunct || afterWs || afterPunct)
		const canOpen = leftFlanking && (marker !== '_' || !rightFlanking || beforePunct)
		const canClose = rightFlanking && (marker !== '_' || !leftFlanking || afterPunct)
		const closeState = { remaining: canClose ? run : 0, pos: runStart }
		while (closeState.remaining > 0) {
			const bottomKey = marker + ':' + String(run % 3) + ':' + (canOpen ? '1' : '0')
			const bottomPos = openersBottom[bottomKey] ?? -1
			const search = { found: -1 }
			for (let idx = stack.length - 1; idx >= 0; idx -= 1) {
				const candidate = stack[idx]
				if (candidate === undefined) continue
				if (candidate.start <= bottomPos) break
				if (candidate.marker !== marker || !candidate.canOpen || candidate.curLen === 0) continue
				if (struck && candidate.origLen !== run) continue
				if (
					!struck &&
					(canOpen || candidate.canClose) &&
					(run + candidate.origLen) % 3 === 0 &&
					(run % 3 !== 0 || candidate.origLen % 3 !== 0)
				) {
					continue
				}
				search.found = idx
				break
			}
			if (search.found === -1) {
				const top = stack[stack.length - 1]
				if (top !== undefined && top.start > bottomPos) openersBottom[bottomKey] = top.start
				break
			}
			const opener = stack[search.found]
			if (opener === undefined) break
			const useRun = opener.curLen >= 2 && closeState.remaining >= 2 ? 2 : 1
			const matchOpenPos = opener.start + opener.curLen - useRun
			pairs.set(matchOpenPos, {
				strong: useRun === 2,
				open: opener.start + opener.curLen,
				close: closeState.pos,
				end: closeState.pos + useRun,
			})
			opener.curLen -= useRun
			closeState.pos += useRun
			closeState.remaining -= useRun
			stack.length = opener.curLen === 0 ? search.found : search.found + 1
		}
		const leftover = run - (closeState.pos - runStart)
		if (canOpen && leftover > 0) {
			stack.push({
				marker,
				start: closeState.pos,
				origLen: run,
				curLen: leftover,
				canOpen,
				canClose,
			})
		}
		cursor.index = runEnd
	}
	return pairs
}

/**
 * Locates an emphasis run at `start` (`*` / `_`, single or doubled for strong) under CommonMark
 * flanking and nesting rules in linear worst-case time.
 *
 * @param source - The inline source text
 * @param start - The index of the opening marker
 * @param to - The exclusive end of the scan window
 * @returns The content and syntax bounds, or `undefined`
 *
 * @example
 * ```ts
 * locateEmphasis('*em*', 0, 4) // { strong: false, open: 1, close: 3, end: 4 }
 * ```
 */
export function locateEmphasis(
	source: string,
	start: number,
	to: number,
): EmphasisBounds | undefined {
	const ch = source[start]
	if (ch !== '*' && ch !== '_') return undefined
	return collectEmphasisBounds(source, start, to).get(start)
}

/**
 * Scans an emphasis run at `start` (`*` / `_`, doubled for strong) through
 * {@link locateEmphasis}, and returns the parsed node and end index.
 *
 * @param source - The inline source text
 * @param start - The index of the opening marker
 * @param to - The exclusive end of the scan window
 * @param depth - The current inline-recursion depth, capped at {@link MARKDOWN_MAX_DEPTH}
 * @returns The parsed emphasis and end index, or `undefined` when no closer exists
 *
 * @example
 * ```ts
 * scanEmphasis('*em*', 0, 4)
 * // { node: { element: 'emphasis', strong: false, children: [{ element: 'text', value: 'em' }] }, end: 4 }
 * ```
 */
export function scanEmphasis(
	source: string,
	start: number,
	to: number,
	depth = 0,
): EmphasisScan | undefined {
	const located = locateEmphasis(source, start, to)
	if (located === undefined) return undefined
	return {
		node: {
			element: 'emphasis',
			strong: located.strong,
			children: scanInline(source, located.open, located.close, depth + 1),
		},
		end: located.end,
	}
}

/**
 * Scans the window `[from, to)` of `source` into inline nodes — linear worst-case runtime
 * across emphasis, struck text, links, images, hard breaks, and code spans.
 *
 * @param source - The inline source text
 * @param from - The inclusive start of the scan window
 * @param to - The exclusive end of the scan window
 * @param depth - The current inline-recursion depth (defaults to 0)
 * @returns The parsed inline nodes (not yet coalesced)
 *
 * @example
 * ```ts
 * scanInline('hi *there*', 0, 10) // [{ element: 'text', value: 'hi ' }, { element: 'emphasis', ... }]
 * ```
 */
export function scanInline(
	source: string,
	from: number,
	to: number,
	depth = 0,
): readonly InlineNode[] {
	return scanInlineSource(
		{
			text: source,
			segments: [{ offset: 0, start: 0, end: source.length }],
		},
		from,
		to,
		undefined,
		depth,
	)
}

/**
 * Scans an offset-bearing inline window and optionally records each emitted node against the
 * original markdown string.
 *
 * @param source - The offset-bearing inline source
 * @param from - The inclusive start of the scan window
 * @param to - The exclusive end of the scan window
 * @param spans - The optional operation-owned node span recorder
 * @param depth - The current inline-recursion depth, capped at {@link MARKDOWN_MAX_DEPTH}
 * @param emphasisBounds - Precomputed emphasis delimiter pairing map for this inline window
 * @param definitions - Optional link resources by {@link normalizeLinkLabel} key
 * @param bounds - Precomputed constructs of a window that holds this one (computed when absent)
 * @returns The parsed inline nodes before adjacent text coalescing
 *
 * @example
 * ```ts
 * scanInlineSource(
 * 	{ text: 'hi *there*', segments: [{ offset: 0, start: 0, end: 10 }] },
 * 	0,
 * 	10,
 * 	new Map(),
 * )
 * // [{ element: 'text', value: 'hi ' }, { element: 'emphasis', ... }]
 * ```
 */
export function scanInlineSource(
	source: MarkdownSource,
	from: number,
	to: number,
	spans?: Map<MarkdownNode, MarkdownSpan>,
	depth = 0,
	emphasisBounds?: ReadonlyMap<number, EmphasisBounds>,
	definitions?: ReadonlyMap<string, LinkResource>,
	bounds?: InlineBounds,
): readonly InlineNode[] {
	if (depth >= MARKDOWN_MAX_DEPTH) {
		if (from >= to) return []
		const node: InlineNode = { element: 'text', value: source.text.slice(from, to) }
		if (spans !== undefined) {
			const span = projectMarkdownSpan(source, from, to)
			if (span !== undefined) spans.set(node, span)
		}
		return [node]
	}
	const text = source.text
	const located = bounds ?? collectInlineBounds(text, from, to, definitions)
	const windowSlice = emphasisBounds === undefined ? text.slice(from, to) : ''
	const pairs =
		emphasisBounds !== undefined
			? emphasisBounds
			: /[*_~]/.test(windowSlice)
				? collectEmphasisBounds(text, from, to, located)
				: undefined
	const nodes: InlineNode[] = []
	const parts: string[] = []
	const gap = /[ \t]+/y
	const addressed = located.addresses.size > 0
	const state = {
		index: from,
		literalStart: from,
		pendingStart: from,
	}
	while (state.index < to) {
		const code = text.charCodeAt(state.index)
		if (code === 32 || code === 9) {
			gap.lastIndex = state.index
			gap.test(text)
			const end = Math.min(gap.lastIndex, to)
			const line = text[end] === '\n'
			if (!line || end - state.index < 2 || !text.startsWith('  ', end - 2)) {
				if (line && state.literalStart < state.index)
					parts.push(text.slice(state.literalStart, state.index))
				if (line) state.literalStart = end
				state.index = end
				continue
			}
		}
		if (code === 92 && state.index + 1 < to && isEscapable(text[state.index + 1] ?? '')) {
			if (state.literalStart < state.index) parts.push(text.slice(state.literalStart, state.index))
			parts.push(text[state.index + 1] ?? '')
			state.index += 2
			state.literalStart = state.index
			continue
		}
		if (code === 38) {
			const match = MARKDOWN_ENTITY_PATTERN.exec(
				text.slice(state.index, Math.min(to, state.index + 36)),
			)
			if (match?.index === 0 && state.index + match[0].length <= to) {
				const decoded = decodeEntities(match[0])
				if (decoded !== match[0]) {
					if (state.literalStart < state.index) {
						parts.push(text.slice(state.literalStart, state.index))
					}
					parts.push(decoded)
					state.index += match[0].length
					state.literalStart = state.index
					continue
				}
			}
		}
		if (
			code === 32 ||
			code === 9 ||
			code === 96 ||
			code === 33 ||
			code === 60 ||
			code === 91 ||
			code === 42 ||
			code === 95 ||
			code === 126 ||
			(addressed && located.addresses.has(state.index))
		) {
			const scanned = scanMarkdownInline(source, state.index, to, spans, depth, pairs, located)
			if (scanned !== undefined) {
				if (state.literalStart < state.index) {
					if (parts.length === 0) {
						recordMarkdownText(
							source,
							text.slice(state.literalStart, state.index),
							state.pendingStart,
							state.index,
							spans,
							nodes,
						)
					} else {
						parts.push(text.slice(state.literalStart, state.index))
						recordMarkdownText(
							source,
							parts.join(''),
							state.pendingStart,
							state.index,
							spans,
							nodes,
						)
						parts.length = 0
					}
				} else if (parts.length > 0) {
					recordMarkdownText(source, parts.join(''), state.pendingStart, state.index, spans, nodes)
					parts.length = 0
				}
				if (spans !== undefined) {
					const span = projectMarkdownSpan(source, state.index, scanned.end)
					if (span !== undefined) spans.set(scanned.node, span)
				}
				nodes.push(scanned.node)
				state.index = scanned.end
				state.literalStart = scanned.end
				state.pendingStart = scanned.end
				continue
			}
		}
		state.index += 1
	}
	if (state.literalStart < to) parts.push(text.slice(state.literalStart, to))
	if (parts.length > 0)
		recordMarkdownText(source, parts.join(''), state.pendingStart, to, spans, nodes)
	return nodes
}

/**
 * Collects the lines of a layout document that hold a link reference definition at a block
 * boundary.
 *
 * @remarks
 * A definition admits only an address in angle brackets or one that starts as a URL, a hash, or
 * a path, so a `[Label]: 42` line stays a layout pair.
 *
 * @param lines - Document line sources
 * @returns The definition line indices
 *
 * @example
 * ```ts
 * collectLayoutDefinitions(splitLines('[g]: https://x.dev\n[n]: 42')).has(1) // false
 * ```
 */
export function collectLayoutDefinitions(lines: readonly MarkdownSource[]): ReadonlySet<number> {
	const consumed = new Set<number>()
	if (!lines.some((line) => line.text.includes(']:'))) return consumed
	const scanState = { index: 0, fenceMarker: '', inParagraph: false, inTable: false }
	while (scanState.index < lines.length) {
		const raw = lines[scanState.index]?.text ?? ''
		if (scanState.fenceMarker !== '') {
			if (isFenceClose(raw, scanState.fenceMarker)) scanState.fenceMarker = ''
			scanState.index += 1
			continue
		}
		const fence = extractFence(raw)
		if (fence !== undefined) {
			scanState.fenceMarker = fence.marker
			scanState.inParagraph = false
			scanState.inTable = false
			scanState.index += 1
			continue
		}
		if (isBlankLine(raw)) {
			scanState.inParagraph = false
			scanState.inTable = false
			scanState.index += 1
			continue
		}
		if (
			scanState.inTable &&
			(!raw.includes('|') ||
				extractHeading(raw) !== undefined ||
				isThematicBreak(raw) ||
				isQuote(raw))
		) {
			scanState.inTable = false
		}
		if (
			!scanState.inParagraph &&
			!scanState.inTable &&
			countIndent(raw) < 4 &&
			extractHeading(raw) === undefined &&
			!isThematicBreak(raw) &&
			!isQuote(raw)
		) {
			const defMatch = LAYOUT_DEFINITION_PATTERN.exec(raw)
			if (defMatch !== null) {
				const rawLabel = defMatch[1] ?? ''
				const label = rawLabel.trim().replace(/\s+/g, ' ').toLowerCase()
				const rawDest = defMatch[2] ?? defMatch[3] ?? ''
				const ctrlCheck = { clean: true }
				if (defMatch[3] !== undefined) {
					for (let dIdx = 0; dIdx < rawDest.length; dIdx += 1) {
						const dCode = rawDest.charCodeAt(dIdx)
						if (dCode <= 31 || dCode === 127) {
							ctrlCheck.clean = false
							break
						}
					}
				}
				const looksLikeUrl =
					defMatch[2] !== undefined || /^(?:[A-Za-z][A-Za-z0-9+.-]*:|#|\/|\.\.?\/)/i.test(rawDest)
				if (
					ctrlCheck.clean &&
					label.length > 0 &&
					label.length <= LINK_LABEL_LIMIT &&
					looksLikeUrl
				) {
					consumed.add(scanState.index)
					scanState.index += 1
					continue
				}
			}
		}
		if (isTableStart(raw, lines[scanState.index + 1]?.text)) {
			scanState.inTable = true
			scanState.inParagraph = false
		} else if (!scanState.inTable) {
			scanState.inParagraph =
				extractHeading(raw) === undefined &&
				!isThematicBreak(raw) &&
				!isQuote(raw) &&
				extractSetextLevel(raw) === undefined
		}
		scanState.index += 1
	}
	return consumed
}

/**
 * Records an inline source to scan after every definition is known and hands back its empty
 * content.
 *
 * @param source - The inline source
 * @param tasks - The operation-owned map of deferred content; receives one entry when the
 *   source holds text
 * @returns The content array that {@link drainInlines} fills
 *
 * @example
 * ```ts
 * const tasks = new Map<InlineNode[], MarkdownSource>()
 * deferInline({ text: 'a', segments: [] }, tasks) // []
 * ```
 */
export function deferInline(
	source: MarkdownSource,
	tasks: Map<InlineNode[], MarkdownSource>,
): readonly InlineNode[] {
	const children: InlineNode[] = []
	if (source.text.length > 0) tasks.set(children, source)
	return children
}

/**
 * Scans every deferred inline source and fills its content.
 *
 * @param tasks - The deferred content and its sources
 * @param definitions - The link resources of the whole document by {@link normalizeLinkLabel} key
 * @param spans - The optional operation-owned node span recorder
 *
 * @example
 * ```ts
 * const tasks = new Map<InlineNode[], MarkdownSource>()
 * const children = deferInline({ text: 'a', segments: [] }, tasks)
 * drainInlines(tasks, new Map())
 * children // [{ element: 'text', value: 'a' }]
 * ```
 */
export function drainInlines(
	tasks: ReadonlyMap<InlineNode[], MarkdownSource>,
	definitions: ReadonlyMap<string, LinkResource>,
	spans?: Map<MarkdownNode, MarkdownSpan>,
): void {
	for (const [children, source] of tasks) {
		const nodes = scanInlineSource(source, 0, source.text.length, spans, 0, undefined, definitions)
		for (const node of coalesceText(nodes, spans)) children.push(node)
	}
}

/**
 * Collects a GFM table starting at a header row, parsing the header, the
 * alignment row, and each contiguous body row that follows, up to the row
 * `TABLE_PAD_LIMIT` refuses.
 *
 * @param lines - The markdown lines to scan.
 * @param start - The index of the header row.
 * @param spans - The optional operation-owned node span recorder.
 * @param definitions - Optional link resources by {@link normalizeLinkLabel} key.
 * @param tasks - The caller's deferred inline content; when absent, the cells are scanned here.
 * @returns The parsed table node and the index of the first line after it.
 *
 * @example
 * ```ts
 * collectTable(splitLines('| a |\n| - |'), 0) // { node: { element: 'table', ... }, next: 2 }
 * ```
 */
export function collectTable(
	lines: readonly MarkdownSource[],
	start: number,
	spans?: Map<MarkdownNode, MarkdownSpan>,
	definitions?: ReadonlyMap<string, LinkResource>,
	tasks?: Map<InlineNode[], MarkdownSource>,
): TableCollection {
	const queue = tasks ?? new Map<InlineNode[], MarkdownSource>()
	const headerCells = splitTableSources(lines[start] ?? { text: '', segments: [] })
	const columns = headerCells.length
	const header = headerCells.map((cell) => deferInline(trimSource(cell), queue))
	const align = delimiterToAlignments(lines[start + 1]?.text ?? '')
	const padded = Array.from({ length: columns }, (_, column) => align[column] ?? null)
	const rows: Array<ReadonlyArray<readonly InlineNode[]>> = []
	const state = { next: start + 2, added: 0 }
	for (let index = start + 2; index < lines.length; index += 1) {
		const rawLine = lines[index]?.text ?? ''
		if (
			state.added > TABLE_PAD_LIMIT ||
			isBlankLine(rawLine) ||
			!rawLine.includes('|') ||
			extractHTMLCondition(rawLine) !== undefined ||
			extractHeading(rawLine) !== undefined ||
			extractFence(rawLine) !== undefined ||
			isThematicBreak(rawLine) ||
			isQuote(rawLine) ||
			(extractListItem(rawLine) !== undefined && (extractListItem(rawLine)?.indent ?? 0) < 4)
		) {
			break
		}
		const cells = splitTableSources(lines[index] ?? { text: '', segments: [] })
		const row = Array.from({ length: columns }, (_, column) =>
			deferInline(trimSource(cells[column] ?? { text: '', segments: [] }), queue),
		)
		rows.push(row)
		state.added += Math.max(0, columns - cells.length)
		state.next = index + 1
	}
	if (tasks === undefined) drainInlines(queue, definitions ?? new Map(), spans)
	const node: TableNode = { element: 'table', header, rows, align: padded }
	if (spans !== undefined) {
		const source = joinSources(lines.slice(start, state.next), '\n')
		const span = projectMarkdownSpan(source, 0, source.text.length)
		if (span !== undefined) spans.set(node, span)
	}
	return { node, next: state.next }
}

/**
 * Collects a list starting at the first item, gathering sibling items sharing the same indent,
 * ordering, and delimiter, handling loose blank lines and nested items up to
 * {@link MARKDOWN_MAX_DEPTH}.
 *
 * @param lines - The markdown lines to scan.
 * @param start - The index of the first list item.
 * @param depth - The current recursion depth (each item recurses at `depth + 1`).
 * @param spans - The optional operation-owned node span recorder.
 * @param end - The original-source end of this line run, including a removed terminator.
 * @param definitions - Optional link resources by {@link normalizeLinkLabel} key; receives each
 *   definition the items hold.
 * @param tasks - The caller's deferred inline content; when absent, the items are scanned here.
 * @returns The parsed list node and the index of the first line after it.
 *
 * @example
 * ```ts
 * collectList(splitLines('- item'), 0, 0) // { node: { element: 'list', ... }, next: 1 }
 * ```
 */
export function collectList(
	lines: readonly MarkdownSource[],
	start: number,
	depth: number,
	spans?: Map<MarkdownNode, MarkdownSpan>,
	end?: number,
	definitions?: Map<string, LinkResource>,
	tasks?: Map<InlineNode[], MarkdownSource>,
): ListCollection {
	const resources = definitions ?? new Map<string, LinkResource>()
	const queue = tasks ?? new Map<InlineNode[], MarkdownSource>()
	const firstText = lines[start]?.text ?? ''
	const first = extractListItem(firstText)
	const delimiter = extractListDelimiter(firstText)
	const ordered = first?.ordered ?? false
	const startOrdinal = first?.start ?? 1
	const topIndent = first?.indent ?? 0
	const items: ListItemNode[] = []
	const chain: ListItemMatch[] = []
	const nestedState = { isChain: true }
	for (let cursor = start; cursor < lines.length; cursor += 1) {
		const parsed = extractListItem(lines[cursor]?.text ?? '')
		const previous = chain[chain.length - 1]
		if (
			parsed === undefined ||
			(previous !== undefined && (previous.content.length > 0 || parsed.indent !== previous.marker))
		) {
			nestedState.isChain = false
			break
		}
		chain.push(parsed)
	}
	const remaining = Math.ceil(MARKDOWN_MAX_DEPTH - depth)
	if (nestedState.isChain && remaining > 1 && chain.length > remaining) {
		// The last admitted level collects its own residual lines, and each outer level wraps it.
		const terminal = collectList(
			lines,
			start + remaining - 1,
			MARKDOWN_MAX_DEPTH - 1,
			spans,
			end,
			resources,
			queue,
		)
		if (tasks === undefined) drainInlines(queue, resources, spans)
		const node = chain.slice(0, remaining).reduceRight<ListNode>((child, parsed, level) => {
			const parent: ListNode = {
				element: 'list',
				ordered: parsed.ordered,
				start: parsed.start,
				...pickDefined({ loose: level === remaining - 1 ? child.loose : undefined }),
				items: level === remaining - 1 ? child.items : [{ element: 'entry', children: [child] }],
			}
			if (spans !== undefined) {
				const region = joinSources(
					lines
						.slice(start + level)
						.map((line, index) =>
							index === 0 ? sliceSource(line, countIndent(line.text), line.text.length) : line,
						),
					'\n',
				)
				const span = projectMarkdownSpan(region, 0, region.text.length)
				if (span !== undefined) {
					for (const owner of [...parent.items, parent]) spans.set(owner, span)
				}
			}
			return parent
		}, terminal.node)
		return { node, next: terminal.next }
	}
	const listCursor = { index: start, finish: start }
	const gaps = new Set<readonly BlockNode[]>()
	const state = { loose: false }
	while (listCursor.index < lines.length) {
		const curText = lines[listCursor.index]?.text ?? ''
		if (isBlankLine(curText)) {
			const gap = { probe: listCursor.index + 1 }
			while (gap.probe < lines.length && isBlankLine(lines[gap.probe]?.text ?? '')) gap.probe += 1
			if (gap.probe >= lines.length) break
			const probeText = lines[gap.probe]?.text ?? ''
			const probeParsed = extractListItem(probeText)
			const probeDelimiter = extractListDelimiter(probeText)
			if (
				!probeParsed ||
				probeParsed.indent > topIndent ||
				probeParsed.ordered !== ordered ||
				probeDelimiter !== delimiter
			) {
				break
			}
			listCursor.index = gap.probe
			state.loose = true
			continue
		}
		const parsed = extractListItem(curText)
		const itemDelimiter = extractListDelimiter(curText)
		if (
			!parsed ||
			parsed.indent > topIndent ||
			parsed.ordered !== ordered ||
			itemDelimiter !== delimiter
		) {
			break
		}
		const itemStart = listCursor.index
		const itemLine = lines[itemStart]
		if (itemLine === undefined) break
		// Content that is no suffix of its line begins with the rest of a tab the marker column splits.
		const padded = !itemLine.text.endsWith(parsed.content)
		const contentOffset = padded
			? countIndent(itemLine.text) + parsed.marker - parsed.indent - 1
			: itemLine.text.length - parsed.content.length
		const entries: Array<readonly [line: number, source: MarkdownSource, columns: number]> = [
			[itemStart, sliceSource(itemLine, contentOffset, itemLine.text.length), padded ? 1 : 0],
		]
		const continuation = parsed.marker
		// Follows the open block of the collected lines, because no line continues an HTML block or a
		// fence lazily. Each container is its content column, and a quote has none.
		const containers: Array<number | undefined> = []
		const opened: MarkdownSource[] = []
		const trail: {
			seen: number
			raw: boolean
			read: number
			blank: number | undefined
			leaf: 'paragraph' | 'header' | 'table' | 'html' | undefined
			fence: string | undefined
			condition: HTMLBlockCondition | undefined
		} = {
			seen: 0,
			raw: false,
			read: 0,
			blank: undefined,
			leaf: undefined,
			fence: undefined,
			condition: undefined,
		}
		const innerCursor = { cursor: itemStart + 1 }
		while (innerCursor.cursor < lines.length) {
			const nextSource = lines[innerCursor.cursor]
			if (nextSource === undefined) break
			const nextLine = nextSource.text
			if (isBlankLine(nextLine)) {
				const gap = { probe: innerCursor.cursor + 1 }
				while (gap.probe < lines.length && isBlankLine(lines[gap.probe]?.text ?? '')) gap.probe += 1
				const ended =
					gap.probe >= lines.length ||
					computeColumnIndent(lines[gap.probe]?.text ?? '') < continuation
				for (let b = innerCursor.cursor; b < gap.probe; b += 1) {
					const blankSource = lines[b]
					if (blankSource === undefined) break
					// Unicode white space at the content column is text of the item's last block.
					if (
						ended &&
						(computeColumnIndent(blankSource.text) < continuation ||
							/^[ \t]*$/.test(blankSource.text))
					)
						break
					entries.push([b, blankSource, continuation])
				}
				if (ended) break
				innerCursor.cursor = gap.probe
				continue
			}
			if (computeColumnIndent(nextLine) >= continuation) {
				entries.push([innerCursor.cursor, nextSource, continuation])
				innerCursor.cursor += 1
				continue
			}
			if (
				extractListItem(nextLine) !== undefined ||
				startsBlock([nextLine, lines[innerCursor.cursor + 1]?.text ?? ''], 0)
			) {
				break
			}
			const complete = extractHTMLCondition(nextLine) === 'complete'
			trail.raw ||= complete
			for (; !trail.raw && trail.seen < entries.length; trail.seen += 1)
				trail.raw = /<|```|~~~/.test(entries[trail.seen]?.[1].text ?? '')
			for (; trail.raw && trail.read < entries.length; trail.read += 1) {
				const [, entry, columns] = entries[trail.read] ?? [0, nextSource, 0]
				const [, after, afterColumns] = entries[trail.read + 1] ?? [0, nextSource, 0]
				const row: {
					text: string
					next: string
					level: number
					blank: number | undefined
					checked: boolean
					open: boolean
				} = {
					text: stripColumnIndent(entry.text, columns).text,
					next: stripColumnIndent(after.text, afterColumns).text,
					level: 0,
					blank: undefined,
					// A collected lazy line is known to start no block.
					checked: trail.read > 0 && columns === 0,
					open: true,
				}
				for (; row.level < containers.length; row.level += 1) {
					const column = containers[row.level]
					if (isBlankLine(row.text)) row.blank ??= row.level
					if (column === undefined) {
						if (!isQuote(row.text)) break
						row.text = stripQuote({ text: row.text, segments: [] }).text
						row.next = isQuote(row.next) ? stripQuote({ text: row.next, segments: [] }).text : ''
						continue
					}
					const lazy = !isBlankLine(row.text) && computeColumnIndent(row.text) < column
					if (
						lazy &&
						((trail.blank !== undefined && trail.blank <= row.level) ||
							trail.leaf === 'html' ||
							trail.fence !== undefined ||
							(trail.leaf !== 'paragraph' && extractHTMLCondition(row.text) === 'complete') ||
							(!row.checked &&
								(extractListItem(row.text) !== undefined || startsBlock([row.text, row.next], 0))))
					)
						break
					row.checked ||= lazy
					row.text = lazy ? row.text.trimStart() : stripColumnIndent(row.text, column).text
					row.next = stripColumnIndent(row.next, column).text
				}
				if (row.level < containers.length) {
					containers.length = row.level
					trail.leaf = undefined
					trail.fence = undefined
					trail.condition = undefined
				}
				trail.blank = isBlankLine(row.text) ? (row.blank ?? row.level) : row.blank
				if (trail.condition !== undefined) {
					if (!matchesHTMLClose(row.text, trail.condition)) continue
					trail.leaf = isBlankLine(row.text) ? undefined : 'html'
					trail.condition = undefined
					continue
				}
				if (trail.leaf === 'header') {
					trail.leaf = 'table'
					continue
				}
				if (trail.fence !== undefined) {
					if (isFenceClose(row.text, trail.fence)) trail.fence = undefined
					continue
				}
				while (row.open) {
					row.open = false
					const { text } = row
					const inner = extractListItem(text)
					const condition = extractHTMLCondition(text)
					const fence = extractFence(text)
					const capped = depth + containers.length + 1 >= MARKDOWN_MAX_DEPTH
					const underline =
						!capped && trail.leaf === 'paragraph' && extractSetextLevel(text) !== undefined
					// An underline continues no paragraph that holds only definitions.
					const paragraph =
						trail.leaf === 'paragraph' &&
						!(
							underline &&
							parseBlocks(opened, 0, undefined, undefined, undefined, new Map()).at(-1)?.element ===
								'definition'
						)
					const cells = trail.leaf === 'table' && text.includes('|')
					if (capped) trail.leaf = 'paragraph'
					else if (fence !== undefined) {
						trail.leaf = undefined
						trail.fence = fence.marker
					} else if (
						isBlankLine(text) ||
						isThematicBreak(text) ||
						extractHeading(text) !== undefined ||
						(paragraph && underline)
					)
						trail.leaf = undefined
					else if (isQuote(text)) {
						containers.push(undefined)
						row.text = stripQuote({ text, segments: [] }).text
						row.next = isQuote(row.next) ? stripQuote({ text: row.next, segments: [] }).text : ''
						row.open = true
						trail.leaf = undefined
					} else if (condition !== undefined && (condition !== 'complete' || !paragraph)) {
						trail.leaf = 'html'
						trail.condition = matchesHTMLClose(text, condition) ? undefined : condition
					} else if (cells && (inner === undefined || inner.indent >= 4)) trail.leaf = 'table'
					else if (isTableStart(text, row.next)) trail.leaf = 'header'
					else if (
						inner !== undefined &&
						inner.indent < 4 &&
						(!paragraph || (inner.content !== '' && (!inner.ordered || inner.start === 1)))
					) {
						containers.push(inner.marker)
						row.text = inner.content
						row.next = stripColumnIndent(row.next, inner.marker).text
						row.open = true
						trail.leaf = undefined
					} else {
						if (!paragraph) opened.length = 0
						opened.push({ text, segments: [] })
						trail.leaf = 'paragraph'
					}
				}
			}
			if (
				trail.leaf === 'html' ||
				trail.fence !== undefined ||
				(complete && trail.leaf !== 'paragraph')
			)
				break
			entries.push([innerCursor.cursor, normalizeParagraphLine(nextSource, true), 0])
			innerCursor.cursor += 1
		}
		const next = (entries.at(-1)?.[0] ?? itemStart) + 1
		const itemLines = entries.map(([, line, columns]) => {
			const stripped = stripColumnIndent(line.text, columns)
			const content = sliceSource(line, stripped.offset, line.text.length)
			const pad = stripped.text.length - content.text.length
			if (pad === 0) return content
			// Each space a split tab leaves behind maps to that tab, so a later strip keeps the rest mapped.
			const tab = projectMarkdownSpan(line, stripped.offset - 1, stripped.offset)
			const segments =
				tab === undefined ? [] : Array.from({ length: pad }, (_, offset) => ({ offset, ...tab }))
			return joinSources([{ text: ' '.repeat(pad), segments }, content], '')
		})
		const tail = itemLines[itemLines.length - 1]
		const segment = tail?.segments[tail.segments.length - 1]
		const itemEnd = next === lines.length && end !== undefined ? end : segment?.end
		const children = parseBlocks(itemLines, depth + 1, spans, itemEnd, resources, queue, gaps)
		state.loose ||= gaps.has(children)
		const opening = children[0]
		const sources: Map<readonly InlineNode[], MarkdownSource> = queue
		const content = opening?.element === 'paragraph' ? sources.get(opening.children) : undefined
		const task = content === undefined ? undefined : extractTaskMarker(content.text)
		if (opening?.element === 'paragraph' && content !== undefined && task !== undefined) {
			const words = sliceSource(content, task.end, content.text.length)
			sources.set(opening.children, words)
			const from = projectMarkdownSpan(words, 0, words.text.length)?.start
			const to = spans?.get(opening)?.end
			if (from !== undefined && to !== undefined) spans?.set(opening, { start: from, end: to })
		}
		const item: ListItemNode = {
			element: 'entry',
			...pickDefined({ checked: task?.checked }),
			children,
		}
		if (spans !== undefined) {
			const source = joinSources(lines.slice(itemStart, next), '\n')
			const span = projectMarkdownSpan(source, 0, source.text.length)
			if (span !== undefined) spans.set(item, span)
		}
		items.push(item)
		listCursor.index = next
		listCursor.finish = next
	}
	if (tasks === undefined) drainInlines(queue, resources, spans)
	const loose = state.loose || items.some(matchesLooseItem)
	const node: ListNode = {
		element: 'list',
		ordered,
		start: startOrdinal,
		...(loose ? { loose } : {}),
		items,
	}
	if (spans !== undefined) {
		const source = joinSources(lines.slice(start, listCursor.finish), '\n')
		const span = projectMarkdownSpan(source, 0, source.text.length)
		if (span !== undefined) spans.set(node, span)
	}
	return { node, next: listCursor.finish }
}

//  Rendering (Markdown AST → HTML AST → sanitized HTML string)

/**
 * Determines whether a raw tag names an element that `sanitize` removes with its content, so the page
 * shows the tag as text.
 *
 * @remarks
 * It decides what a reader sees and never what is safe, which `sanitize` alone judges. A checkbox is
 * the one form control that `sanitize` keeps, and the end tag of a void element writes nothing.
 *
 * @param tag - The scanned tag
 * @returns True if the tag names a member of `UNSAFE_ELEMENTS` or `METADATA_ELEMENTS` that is no
 *   checkbox; false otherwise
 *
 * @example
 * ```ts
 * matchesRemovedTag({ name: 'script', attributes: [], final: false, next: 8 }) // true
 * matchesRemovedTag({ name: 'b', attributes: [], final: false, next: 3 }) // false
 * ```
 */
export function matchesRemovedTag(tag: HTMLTag): boolean {
	const { name, attributes, final } = tag
	return (
		(UNSAFE_ELEMENTS.includes(name) || METADATA_ELEMENTS.includes(name)) &&
		!(final && matchesVoidElement(name)) &&
		!matchesCheckboxElement({ category: 'element', name, attributes, children: [] })
	)
}

/**
 * Scans raw HTML into its tags and the text between them, in source order.
 *
 * @remarks
 * A comment, an instruction, a declaration, and a CDATA section give nothing. The text holds decoded
 * character references, without the line feed that opens a `pre`.
 *
 * @param value - The raw HTML
 * @returns The tags and the text, or `undefined` when a construct has no end
 *
 * @example
 * ```ts
 * scanMarkup('a<!-- b -->&amp;c') // ['a', '&c']
 * scanMarkup('<b title="a') // undefined
 * ```
 */
export function scanMarkup(value: string): ReadonlyArray<HTMLTag | string> | undefined {
	const [source] = normalizeSource(value)
	const pieces: Array<HTMLTag | string> = []
	const state = { index: 0 }
	while (state.index < source.length) {
		const open = source.indexOf('<', state.index)
		const at = open === -1 ? source.length : open
		if (at > state.index) {
			const before = pieces.at(-1)
			const text = decodeEntities(source.slice(state.index, at))
			const fed =
				text.startsWith('\n') &&
				typeof before === 'object' &&
				before.next === state.index &&
				!before.final &&
				PREFORMATTED_ELEMENTS.includes(before.name)
			pieces.push(fed ? text.slice(1) : text)
		}
		if (at === source.length) break
		const mark = source[at + 1] ?? ''
		if (mark === '!' || mark === '?') {
			const end = locateHTMLTag(source, at, source.length)
			if (end === undefined) return undefined
			state.index = end
			continue
		}
		if (!/[/A-Za-z]/.test(mark)) {
			pieces.push('<')
			state.index = at + 1
			continue
		}
		const tag = scanTag(source, at)
		if (tag === undefined) return undefined
		pieces.push(tag)
		state.index = tag.next
	}
	return pieces
}

/**
 * Locates the open elements that a start tag closes without an end tag, and each one that an element
 * inside it keeps open, by the `IMPLIED_CLOSERS` and `IMPLIED_BARRIERS` of `@orkestrel/html`.
 *
 * @remarks
 * An element that the page does not keep is no barrier, because the elements around it meet there.
 *
 * @param name - The name of the start tag
 * @param places - The places of the open elements by name, each list in rising order
 * @returns The place of each such element, with the place of the innermost barrier in it, or
 *   `undefined` when the tag closes the element
 *
 * @example
 * ```ts
 * locateImpliedCloses('li', new Map([['ul', [0]], ['li', [1]]])) // [[1, undefined]]
 * locateImpliedCloses('li', new Map([['li', [0]], ['ul', [1]]])) // [[0, 1]]
 * ```
 */
export function locateImpliedCloses(
	name: string,
	places: ReadonlyMap<string, readonly number[]>,
): ReadonlyArray<readonly [place: number, barrier: number | undefined]> {
	return Object.entries(IMPLIED_CLOSERS).flatMap(([open, closers]) => {
		const place = places.get(open)?.at(-1)
		if (place === undefined || !closers.includes(name)) return []
		const barrier = Math.max(
			place,
			...(IMPLIED_BARRIERS[open] ?? [])
				.filter((element) => MARKDOWN_ELEMENTS.includes(element))
				.flatMap((element) => places.get(element)?.slice(-1) ?? []),
		)
		return [[place, barrier === place ? undefined : barrier] as const]
	})
}

/**
 * Locates the open elements that a browser closes at a start tag and that {@link locateImpliedCloses}
 * leaves open.
 *
 * @remarks
 * A browser closes a heading at another heading, and a `p`, an `li`, a `dt`, and a `dd` at the `rt` or
 * the `rp` of the `ruby` around them.
 *
 * @param name - The name of the start tag
 * @param places - The places of the open elements by name, each list in rising order
 * @returns The place of each such element
 *
 * @example
 * ```ts
 * locateBrowserCloses('h2', new Map([['h1', [0]]])) // [0]
 * locateBrowserCloses('rt', new Map([['ruby', [0]], ['p', [1]]])) // [1]
 * ```
 */
export function locateBrowserCloses(
	name: string,
	places: ReadonlyMap<string, readonly number[]>,
): readonly number[] {
	const ruby = places.get('ruby')?.at(-1)
	const [names, floor] = HTML_HEADING_NAMES.includes(name)
		? [HTML_HEADING_NAMES, -1]
		: (name === 'rt' || name === 'rp') && ruby !== undefined
			? [['p', 'li', 'dt', 'dd'], ruby]
			: [[], -1]
	return names.flatMap((open) => places.get(open)?.slice(-1) ?? []).filter((place) => place > floor)
}

/**
 * Collects the raw HTML nodes of one parent that reach the page as elements, and how many of those
 * elements stand open before each node.
 *
 * @remarks
 * A node that is absent from `pieces` shows as text, so no raw tag closes, moves, or absorbs an
 * element that the Markdown around it built, and a browser moves no element of the page. That is a
 * node with an incomplete construct; one with a tag that {@link matchesRemovedTag} accepts; one with
 * a start tag or an end tag that has no partner among the nodes of the same parent; a tag in the text
 * that names a block element; an `li` outside a raw list; a part of a table outside its holder in
 * {@link HTML_TABLE_HOLDERS}; a part of a table that would hold content where only a cell can; a `p`,
 * a heading, or a `ruby` around a Markdown block or around raw HTML that shows as text; an element
 * that a start tag in another node closes, as {@link locateImpliedCloses} and
 * {@link locateBrowserCloses} report; and an `a` inside or around another link. The partner of such a
 * node shows as text with it, and so does the whole of its raw table. HTML leaves out the end tag of
 * an `li`, a `td`, and the like, and one node can too.
 *
 * The pieces of a node are its text and its tags as {@link scanMarkup} reads them, with an end tag for
 * each element that HTML closes without one, and without an end tag that closes nothing. The start
 * tags and the end tags of all kept nodes pair up and never cross.
 *
 * When the elements would nest past {@link MARKDOWN_MAX_DEPTH}, every raw node shows as text.
 *
 * @param nodes - The nodes of one parent, in order
 * @param depth - The number of elements around the parent's content
 * @param linked - If `true`, the parent stands in a link
 * @returns The pieces of each such node by its index, and the open raw elements before each node
 *
 * @example
 * ```ts
 * const nodes: readonly InlineNode[] = [
 * 	{ element: 'tag', value: '<kbd>' },
 * 	{ element: 'text', value: 'a' },
 * 	{ element: 'tag', value: '</kbd>' },
 * 	{ element: 'tag', value: '</p>' },
 * ]
 * const [pieces, levels] = collectMarkup(nodes)
 * pieces.keys().toArray() // [0, 2]
 * levels // [0, 1, 1, 0]
 * ```
 */
export function collectMarkup(
	nodes: readonly MarkdownNode[],
	depth = 0,
	linked = false,
): readonly [
	pieces: ReadonlyMap<number, ReadonlyArray<HTMLTag | string>>,
	levels: readonly number[],
] {
	const pieces = new Map<number, ReadonlyArray<HTMLTag | string>>()
	if (!nodes.some((node) => node.element === 'html' || node.element === 'tag'))
		return [pieces, nodes.map(() => 0)]
	const refused = new Set<number>()
	// Each pair says that the second node shows as text when the first one does.
	const bonds: Array<readonly [number, number]> = []
	const open: Array<{ readonly name: string; readonly index: number }> = []
	// Holds the places in `open` of the elements of each name that a tag can still close.
	const places = new Map<string, number[]>()
	// Each stack holds the open elements of one kind.
	const lists: Array<(typeof open)[number]> = []
	const grids: Array<(typeof open)[number]> = []
	const lines: Array<(typeof open)[number]> = []
	const anchors: Array<(typeof open)[number]> = []
	const changes = new Map<number, { opened: number; closed: number; peak: number }>()
	for (const [index, node] of nodes.entries()) {
		const part = grids.at(-1)
		const held = part !== undefined && HTML_TABLE_NAMES.includes(part.name) ? part.index : undefined
		if (node.element !== 'html' && node.element !== 'tag') {
			if (held !== undefined) refused.add(held)
			if (lines.length > 0 && isBlockNode(node))
				for (const line of lines.splice(0)) refused.add(line.index)
			if (
				anchors.length > 0 &&
				walkMarkdownNodes(node).some(
					(child) =>
						child.element === 'link' ||
						((child.element === 'tag' || child.element === 'html') &&
							/<a[\s/>]/i.test(child.value) &&
							scanMarkup(child.value)?.some(
								(piece) => typeof piece === 'object' && piece.name === 'a',
							) === true),
				)
			)
				for (const anchor of anchors.splice(0)) refused.add(anchor.index)
			continue
		}
		if (held !== undefined) bonds.push([index, held])
		const line = lines.at(-1)
		// Raw HTML that shows as text stands in a `p`.
		if (line !== undefined && node.element === 'html') bonds.push([index, line.index])
		const scan = scanMarkup(node.value)
		if (
			scan === undefined ||
			scan.some((piece) => typeof piece === 'object' && matchesRemovedTag(piece))
		) {
			refused.add(index)
			continue
		}
		const kept: Array<HTMLTag | string> = []
		pieces.set(index, kept)
		const change = { opened: 0, closed: 0, peak: 0 }
		changes.set(index, change)
		const implied = new Map<string, number>()
		for (const piece of scan) {
			if (typeof piece === 'string') {
				if (/[^\t\n\f\r ]/.test(piece) && HTML_TABLE_NAMES.includes(grids.at(-1)?.name ?? ''))
					refused.add(index)
				kept.push(piece)
				continue
			}
			const { name, final } = piece
			if (final && matchesVoidElement(name)) continue
			if (
				(name === 'a' && (linked || (!final && anchors.length > 0))) ||
				(node.element === 'tag' &&
					(HTML_BLOCK_NAMES.includes(name) || BLOCK_ELEMENTS.includes(name)))
			)
				refused.add(index)
			const candidates = final ? [] : locateImpliedCloses(name, places)
			// An element stays open only while the barrier in it reaches the page.
			for (const [place, barrier] of candidates) {
				const [outer, inner] = [open[place], barrier === undefined ? undefined : open[barrier]]
				if (outer !== undefined && inner !== undefined) bonds.push([inner.index, outer.index])
			}
			const closes = final
				? (places.get(name)?.slice(-1) ?? [])
				: candidates.flatMap(([place, barrier]) => (barrier === undefined ? [place] : []))
			if (final && closes.length === 0) {
				// An end tag whose element HTML closed already adds nothing.
				const spent = implied.get(name) ?? 0
				if (spent === 0) refused.add(index)
				else implied.set(name, spent - 1)
				continue
			}
			const own = closes.filter((place) => final || open[place]?.index === index)
			for (const place of closes) {
				const entry = open[place]
				if (entry === undefined || own.includes(place)) continue
				refused.add(entry.index)
				places.get(entry.name)?.pop()
			}
			const target = Math.min(open.length, ...own)
			while (open.length > target) {
				const entry = open.pop()
				if (entry === undefined) break
				const stack = places.get(entry.name)
				if (stack?.at(-1) === open.length) stack.pop()
				for (const group of [lists, grids, lines, anchors]) if (group.at(-1) === entry) group.pop()
				const last = final && open.length === target
				if (entry.index === index) {
					change.opened -= 1
					kept.push({ name: entry.name, attributes: [], final: true, next: piece.next })
					if (!final) implied.set(entry.name, (implied.get(entry.name) ?? 0) + 1)
					else if (!last && !Object.hasOwn(IMPLIED_CLOSERS, entry.name)) refused.add(index)
				} else if (last) {
					change.closed += 1
					kept.push(piece)
					bonds.push([index, entry.index], [entry.index, index])
				} else refused.add(entry.index)
			}
			if (final) continue
			for (const place of locateBrowserCloses(name, places))
				refused.add(open[place]?.index ?? index)
			const grid = grids.at(-1)
			const holders = Object.hasOwn(HTML_TABLE_HOLDERS, name) ? HTML_TABLE_HOLDERS[name] : undefined
			if (holders === undefined) {
				if (grid !== undefined && HTML_TABLE_NAMES.includes(grid.name)) refused.add(index)
			} else if (grid === undefined || !holders.includes(grid.name)) refused.add(index)
			else bonds.push([grid.index, index], [index, grid.index])
			if (name === 'li') {
				const list = lists.at(-1)
				if (list === undefined) refused.add(index)
				else bonds.push([list.index, index])
			}
			kept.push(piece)
			if (matchesVoidElement(name)) continue
			const entry = { name, index }
			const stack = places.get(name)
			if (stack === undefined) places.set(name, [open.length])
			else stack.push(open.length)
			open.push(entry)
			if (name === 'ul' || name === 'ol' || name === 'menu') lists.push(entry)
			if (name === 'table' || holders !== undefined) grids.push(entry)
			if (name === 'a') anchors.push(entry)
			if (HTML_BLOCKLESS_PATTERN.test(name)) lines.push(entry)
			change.opened += 1
			change.peak = Math.max(change.peak, change.opened - change.closed)
		}
	}
	for (const { index } of open) refused.add(index)
	// The set grows while it is read, so each partner of a refused node follows it.
	const partners = Map.groupBy(bonds, ([index]) => index)
	for (const index of refused) {
		pieces.delete(index)
		for (const [, partner] of partners.get(index) ?? []) refused.add(partner)
	}
	const state = { level: 0, peak: 0 }
	const levels = nodes.map((_, index) => {
		const before = state.level
		const change = pieces.has(index) ? changes.get(index) : undefined
		if (change !== undefined) {
			state.peak = Math.max(state.peak, before + change.peak)
			state.level += change.opened - change.closed
		}
		return before
	})
	return depth + state.peak + 1 >= MARKDOWN_MAX_DEPTH
		? [new Map(), nodes.map(() => 0)]
		: [pieces, levels]
}

/**
 * Projects the children of one parent, with each run of raw HTML among them as real elements.
 *
 * @remarks
 * Each element is built from the pieces that {@link collectMarkup} gives, so no text and no attribute
 * value is parsed again. Every other raw node keeps the text that `children` holds for it. A child
 * that is a document gives its own children in its place.
 *
 * @param nodes - The nodes of one parent, in order
 * @param children - The projection of each node, at the same index
 * @param depth - The number of elements around the parent's content
 * @param linked - If `true`, the parent stands in a link
 * @returns The projected children, unsanitized
 *
 * @example
 * ```ts
 * const nodes: readonly InlineNode[] = [
 * 	{ element: 'tag', value: '<kbd>' },
 * 	{ element: 'text', value: 'a' },
 * 	{ element: 'tag', value: '</kbd>' },
 * ]
 * projectMarkdownChildren(nodes, [undefined, { category: 'text', value: 'a' }, undefined])
 * // [{ category: 'element', name: 'kbd', attributes: [], children: [{ category: 'text', value: 'a' }] }]
 * ```
 */
export function projectMarkdownChildren(
	nodes: readonly MarkdownNode[],
	children: ReadonlyArray<HTMLNode | undefined>,
	depth = 0,
	linked = false,
): readonly HTMLNode[] {
	const [pieces] = collectMarkup(nodes, depth, linked)
	const root: HTMLNode[] = []
	const open: Array<{ readonly tag: HTMLTag; readonly children: HTMLNode[] }> = []
	for (const [index, child] of children.entries()) {
		for (const piece of pieces.get(index) ?? []) {
			const inner = open.at(-1)?.children ?? root
			if (typeof piece === 'string') inner.push({ category: 'text', value: piece })
			else if (piece.final) {
				const closed = open.pop()
				if (closed === undefined) continue
				const { name, attributes } = closed.tag
				const outer = open.at(-1)?.children ?? root
				outer.push({ category: 'element', name, attributes, children: mergeText(closed.children) })
			} else if (matchesVoidElement(piece.name))
				inner.push({
					category: 'element',
					name: piece.name,
					attributes: piece.attributes,
					children: [],
				})
			else open.push({ tag: piece, children: [] })
		}
		if (child === undefined || pieces.has(index)) continue
		const inner = open.at(-1)?.children ?? root
		for (const node of child.category === 'document' ? child.children : [child]) inner.push(node)
	}
	return pieces.size === 0 ? root : mergeText(root)
}

/**
 * Projects a {@link MarkdownNode} into an unsanitized {@link HTMLDocument}.
 *
 * @remarks
 * The projection is pure and iterative. Text and attribute values remain literal for
 * `@orkestrel/html` to encode, and URL values remain unsanitized so callers can choose
 * their own HTML policy. Raw HTML becomes real elements where {@link collectMarkup} keeps it, with
 * every attribute it was written with, and text everywhere else, so pass the document through
 * `sanitize` before a browser reads it. Projected HTML element depth, including raw HTML and the
 * generated `pre > code` and table scaffolding, never exceeds {@link MARKDOWN_MAX_DEPTH}. A node
 * whose content would stand inside that last level degrades to a text node of its
 * {@link flattenText} words. The paragraphs of a list that {@link matchesLooseList} refuses stand in
 * their `li` without a `p`.
 *
 * @param node - The markdown document or bare node to project
 * @returns An unsanitized HTML document wrapping the projected node or nodes
 *
 * @example
 * ```ts
 * markdownToHTML({ element: 'text', value: 'a & b' })
 * // { category: 'document', children: [{ category: 'text', value: 'a & b' }] }
 * ```
 */
export function markdownToHTML(node: MarkdownNode): HTMLDocument {
	const stack: Array<{
		readonly node: MarkdownNode
		readonly depth: number
		readonly children: readonly MarkdownNode[] | undefined
		readonly linked: boolean
		readonly loose: boolean
		readonly bare: boolean
	}> = [
		{
			node,
			depth: 0,
			children: undefined,
			linked: false,
			loose: node.element === 'entry' && matchesLooseItem(node),
			bare: false,
		},
	]
	const values: Array<HTMLNode | undefined> = []
	while (stack.length > 0) {
		const frame = stack.pop()
		if (frame === undefined) continue
		const current = frame.node
		// Counts the nested elements the node writes around content; a void element holds none.
		const reserve =
			current.element === 'table'
				? 4
				: current.element === 'fence'
					? 2
					: current.element === 'image' ||
						  current.element === 'break' ||
						  current.element === 'rule' ||
						  frame.bare
						? 0
						: 1
		const linked = frame.linked || current.element === 'link'
		const depth =
			frame.depth +
			(current.element === 'document' || frame.bare ? 0 : current.element === 'table' ? 4 : 1)
		if (frame.children === undefined) {
			// The sanitizer of `@orkestrel/html` empties an element that stands at the last level.
			if (frame.depth + reserve >= MARKDOWN_MAX_DEPTH) {
				const text = flattenText(current)
				values.push(text === '' ? undefined : { category: 'text', value: text })
				continue
			}
			const groups: Array<readonly MarkdownNode[]> = []
			switch (current.element) {
				case 'document':
				case 'heading':
				case 'paragraph':
				case 'blockquote':
				case 'emphasis':
				case 'strike':
				case 'link':
					groups.push(current.children)
					break
				case 'entry':
					groups.push(current.children.filter((child) => child?.element !== 'definition'))
					break
				case 'list':
					groups.push(current.items)
					break
				case 'table':
					for (const cell of current.header) if (cell !== undefined) groups.push(cell)
					for (const row of current.rows)
						if (row !== undefined) for (const cell of row) if (cell !== undefined) groups.push(cell)
					break
			}
			const loose = current.element === 'list' && matchesLooseList(current)
			const children: MarkdownNode[] = []
			const frames: Array<(typeof stack)[number]> = []
			for (const group of groups) {
				const present = group.filter((child) => child !== undefined)
				const [, levels] = collectMarkup(present, depth, linked)
				for (const [index, child] of present.entries()) {
					children.push(child)
					frames.push({
						node: child,
						depth: depth + (levels[index] ?? 0),
						children: undefined,
						linked,
						loose,
						bare: current.element === 'entry' && !frame.loose && child.element === 'paragraph',
					})
				}
			}
			stack.push({ ...frame, children })
			for (const child of frames.toReversed()) stack.push(child)
			continue
		}
		const count = frame.children.length
		const children = count === 0 ? [] : values.splice(values.length - count, count)
		if (current.element === 'table') {
			values.push(projectMarkdownNode(current, children, depth, linked))
			continue
		}
		const woven = projectMarkdownChildren(frame.children, children, depth, linked)
		values.push(
			frame.bare ? { category: 'document', children: woven } : projectMarkdownNode(current, woven),
		)
	}
	const projected = values[0]
	if (projected?.category === 'document') return projected
	return {
		category: 'document',
		children: projected === undefined ? [] : [projected],
	}
}

/**
 * Projects one markdown node from its already projected children.
 *
 * @remarks
 * A raw HTML node projects to its text, which {@link projectMarkdownChildren} replaces with elements
 * among the siblings of the node. That function gives `children` for every node but a table, whose
 * children are the projection of each inline node of each cell.
 *
 * @param current - The node to project
 * @param children - Its projected children, in order
 * @param depth - The number of elements around the content of a table cell
 * @param linked - If `true`, the node stands in a link
 * @returns The projected node, or `undefined` for a node that writes nothing
 *
 * @example
 * ```ts
 * projectMarkdownNode({ element: 'text', value: 'hi' }, []) // { category: 'text', value: 'hi' }
 * ```
 */
export function projectMarkdownNode(
	current: MarkdownNode,
	children: ReadonlyArray<HTMLNode | undefined>,
	depth = 0,
	linked = false,
): HTMLNode | undefined {
	const projected: HTMLNode[] = []
	for (const child of children) if (child !== undefined) projected.push(child)
	switch (current.element) {
		case 'document':
			return { category: 'document', children: projected }
		case 'heading':
			return {
				category: 'element',
				name: `h${current.level}`,
				attributes: [],
				children: projected,
			}
		case 'paragraph':
			return { category: 'element', name: 'p', attributes: [], children: projected }
		case 'html':
			return {
				category: 'element',
				name: 'p',
				attributes: [],
				children: [{ category: 'text', value: current.value }],
			}
		case 'rule':
			return { category: 'element', name: 'hr', attributes: [], children: [] }
		case 'blockquote':
			return {
				category: 'element',
				name: 'blockquote',
				attributes: [],
				children: projected,
			}
		case 'fence':
			return {
				category: 'element',
				name: 'pre',
				attributes: [],
				children: [
					{
						category: 'element',
						name: 'code',
						attributes:
							current.lang === undefined
								? []
								: [
										{ name: 'class', value: `language-${current.lang}` },
										...(current.meta === undefined
											? []
											: [{ name: 'data-meta', value: current.meta }]),
									],
						children: [{ category: 'text', value: current.code }],
					},
				],
			}
		case 'list':
			return {
				category: 'element',
				name: current.ordered ? 'ol' : 'ul',
				attributes:
					current.ordered && current.start !== 1
						? [{ name: 'start', value: String(current.start) }]
						: [],
				children: projected,
			}
		case 'entry': {
			if (!matchesTaskItem(current))
				return { category: 'element', name: 'li', attributes: [], children: projected }
			const box: readonly HTMLNode[] = [
				{
					category: 'element',
					name: 'input',
					attributes: [
						{ name: 'type', value: 'checkbox' },
						...(current.checked === true ? [{ name: 'checked' }] : []),
						{ name: 'disabled' },
					],
					children: [],
				},
				{ category: 'text', value: ' ' },
			]
			const [first, ...rest] = projected
			const inside =
				first?.category === 'element' && first.name === 'p'
					? [{ ...first, children: [...box, ...first.children] }, ...rest]
					: [...box, ...projected]
			return { category: 'element', name: 'li', attributes: [], children: inside }
		}
		case 'table': {
			const outputs = children.values()
			const header: HTMLNode[] = []
			for (const [column, cell] of current.header.entries()) {
				if (cell === undefined) continue
				const align = current.align[column]
				const attributes =
					align === 'left' || align === 'right' || align === 'center'
						? [{ name: 'align', value: align }]
						: []
				const nodes = cell.filter((child) => child !== undefined)
				const cellChildren = projectMarkdownChildren(
					nodes,
					outputs.take(nodes.length).toArray(),
					depth,
					linked,
				)
				header.push({
					category: 'element',
					name: 'th',
					attributes,
					children: cellChildren,
				})
			}
			const rows: HTMLNode[] = []
			for (const row of current.rows) {
				const cells: HTMLNode[] = []
				for (const [column, cell] of row.entries()) {
					if (cell === undefined) continue
					const align = current.align[column]
					const attributes =
						align === 'left' || align === 'right' || align === 'center'
							? [{ name: 'align', value: align }]
							: []
					const nodes = cell.filter((child) => child !== undefined)
					const cellChildren = projectMarkdownChildren(
						nodes,
						outputs.take(nodes.length).toArray(),
						depth,
						linked,
					)
					cells.push({
						category: 'element',
						name: 'td',
						attributes,
						children: cellChildren,
					})
				}
				rows.push({
					category: 'element',
					name: 'tr',
					attributes: [],
					children: cells,
				})
			}
			const tableChildren: HTMLNode[] = [
				{
					category: 'element',
					name: 'thead',
					attributes: [],
					children: [
						{
							category: 'element',
							name: 'tr',
							attributes: [],
							children: header,
						},
					],
				},
			]
			if (isNonEmptyArray(current.rows)) {
				tableChildren.push({
					category: 'element',
					name: 'tbody',
					attributes: [],
					children: rows,
				})
			}
			return {
				category: 'element',
				name: 'table',
				attributes: [],
				children: tableChildren,
			}
		}
		case 'text':
		case 'tag':
			return { category: 'text', value: current.value }
		case 'emphasis':
			return {
				category: 'element',
				name: current.strong ? 'strong' : 'em',
				attributes: [],
				children: projected,
			}
		case 'strike':
			return { category: 'element', name: 'del', attributes: [], children: projected }
		case 'code':
			return {
				category: 'element',
				name: 'code',
				attributes: [],
				children: [{ category: 'text', value: current.value }],
			}
		case 'link':
			return {
				category: 'element',
				name: 'a',
				attributes: [
					{ name: 'href', value: current.href.replaceAll(' ', '%20') },
					...(current.title === undefined ? [] : [{ name: 'title', value: current.title }]),
				],
				children: projected,
			}
		case 'image':
			return {
				category: 'element',
				name: 'img',
				attributes: [
					{ name: 'src', value: current.src.replaceAll(' ', '%20') },
					{ name: 'alt', value: flattenText(current) },
					...(current.title === undefined ? [] : [{ name: 'title', value: current.title }]),
				],
				children: [],
			}
		case 'break':
			return { category: 'element', name: 'br', attributes: [], children: [] }
		default:
			return undefined
	}
}

/**
 * Renders a {@link MarkdownNode} to its canonical markdown source — the inverse
 * projection of `renderMarkdownHTML`. It is the serializer a `parse(renderMarkdown(doc))`
 * round-trip is built on. Canonical forms: `*` / `**` emphasis at even emphasis
 * nesting depths and `_` / `__` at odd depths, `~~` around struck text and `~` around struck
 * text inside it, `- ` or `* ` bullets, `N. ` sequential ordinals (from the list's `start`),
 * `---` or `___` thematic breaks, fenced code blocks (backtick run widened past any 3+
 * backtick run inside the body), ATX headings (an underline under a level 1 or 2 heading of
 * several lines),
 * `> `-prefixed blockquote lines, GFM tables (1-space-padded cells, a backslash
 * before each literal pipe, an alignment delimiter row), `[text](href)` links,
 * `![alt](src)` images, and two-space hard breaks. A `text` node's literal content is backslash-escaped
 * wherever it would otherwise re-parse as markup, so parsing the rendered source
 * returns the node it was rendered from.
 *
 * @remarks
 * Total: never throws. At {@link MARKDOWN_MAX_DEPTH} a node degrades to its escaped
 * {@link flattenText} words, and each definition it holds is written whole after them. Blocks
 * are joined by exactly one blank line; a document with zero blocks renders `''`.
 *
 * @param node - The AST node to render (a full document, or any sub-node)
 * @returns The canonical markdown source
 *
 * @example
 * ```ts
 * renderMarkdown({ element: 'document', children: [
 *   { element: 'heading', level: 2, children: [{ element: 'text', value: 'Hi' }] },
 * ] })
 * // '## Hi'
 * ```
 */
export function renderMarkdown(node: MarkdownNode): string {
	const stack: Array<{
		readonly node: MarkdownNode
		readonly depth: number
		readonly expanded: boolean
		readonly count: number
		readonly escaped: string
		readonly escapeBang: boolean
		readonly opens: ((character: string) => boolean) | undefined
		readonly closes: ((character: string) => boolean) | undefined
		readonly follows: boolean
		readonly precedes: boolean
		readonly cell: boolean
		readonly linked: boolean
		readonly closed: boolean
		readonly emphasis: number
		readonly strike: number
		readonly alternateList: boolean
		readonly loose: boolean
	}> = [
		{
			node,
			depth: 0,
			expanded: false,
			count: 0,
			escaped: '',
			escapeBang: false,
			opens: undefined,
			closes: undefined,
			follows: false,
			precedes: false,
			cell: false,
			linked: false,
			closed: false,
			emphasis: 0,
			strike: 0,
			alternateList: false,
			loose: node.element === 'entry' && matchesLooseItem(node),
		},
	]
	const values: string[] = []
	while (stack.length > 0) {
		const frame = stack.pop()
		if (frame === undefined) continue
		const current = frame.node
		if (!frame.expanded) {
			const capped = frame.depth >= MARKDOWN_MAX_DEPTH
			const literal = capped
				? escapeMarkdownText(flattenText(current), false, frame.linked)
				: current.element === 'text' && isString(current.value)
					? escapeMarkdownText(current.value, frame.escapeBang, frame.linked, frame.closed)
					: ''
			// The text after this node can complete a tag or an autolink.
			const angled = literal.endsWith('<') ? `${literal.slice(0, -1)}\\<` : literal
			// The table arm escapes every pipe of a cell itself.
			const barred = frame.cell ? angled.replace(/(^|\n)\\\|/g, '$1|') : angled
			// A character is a reference only where the reader does not return the bare one.
			const spaced =
				current.element === 'text'
					? barred.replace(/\s+/g, (run, offset: number) => {
							const edge = { start: 0, end: run.length }
							if (offset === 0)
								while (edge.start < run.length && frame.opens?.(run.charAt(edge.start)) === true)
									edge.start += 1
							if (offset + run.length === barred.length)
								while (edge.end > 0 && frame.closes?.(run.charAt(edge.end - 1)) === true)
									edge.end -= 1
							const last = run.lastIndexOf('\n')
							return run.replace(/\s/g, (character, index: number) =>
								index < edge.start ||
								index >= edge.end ||
								character === '\r' ||
								(character === '\n' && (frame.cell || index !== last)) ||
								(!frame.cell &&
									(character === ' ' || character === '\t') &&
									(run[index - 1] === '\n' || run[index + 1] === '\n'))
									? `&#${character.charCodeAt(0)};`
									: character,
							)
						})
					: frame.cell
						? barred.replaceAll('\n', '&#10;')
						: barred
			// A letter beside a marker that faces punctuation leaves the marker unpaired.
			const headed =
				frame.follows && !capped
					? spaced.replace(
							/^[^\s\p{P}\p{S}]/u,
							(character) => `&#${character.codePointAt(0) ?? 0};`,
						)
					: spaced
			const escaped =
				frame.precedes && !capped
					? headed.replace(
							/[^\s\p{P}\p{S}]$/u,
							(character) => `&#${character.codePointAt(0) ?? 0};`,
						)
					: headed
			if (capped) {
				const definitions = walkMarkdownNodes(current)
					.filter(isDefinitionNode)
					.map((definition) => renderMarkdownNode(definition, [], '', 0))
				values.push([escaped, ...definitions].filter(isNonEmptyString).join('\n\n'))
				continue
			}
			const groups: Array<readonly MarkdownNode[]> = []
			const adjacent: boolean[] = []
			const depth = frame.depth + (current.element === 'table' ? 2 : 1)
			switch (current.element) {
				case 'document':
				case 'blockquote':
				case 'entry':
					groups.push(current.children)
					adjacent.push(false)
					break
				case 'heading':
				case 'paragraph':
				case 'emphasis':
				case 'strike':
				case 'link':
				case 'image':
					groups.push(current.children)
					adjacent.push(true)
					break
				case 'list':
					groups.push(current.items)
					adjacent.push(false)
					break
				case 'table':
					for (const cell of current.header)
						if (cell !== undefined) {
							groups.push(cell)
							adjacent.push(true)
						}
					for (const row of current.rows) {
						if (row === undefined) continue
						for (const column of current.header.keys()) {
							const cell = row[column]
							if (cell !== undefined) {
								groups.push(cell)
								adjacent.push(true)
							}
						}
					}
					break
			}
			const children: MarkdownNode[] = []
			const escapeBangs: boolean[] = []
			const closings: boolean[] = []
			const emphasis = current.element === 'emphasis' ? frame.emphasis + 1 : frame.emphasis
			const edges: Array<
				readonly [
					opens: ((character: string) => boolean) | undefined,
					closes: ((character: string) => boolean) | undefined,
					follows: boolean,
					precedes: boolean,
				]
			> = []
			const alternates: boolean[] = []
			const levels: number[] = []
			// The white space the reader strips, or refuses beside an emphasis marker, at each end.
			const bound =
				current.element === 'link' || current.element === 'image'
					? undefined
					: current.element === 'emphasis' || current.element === 'strike'
						? isCommonMarkWhitespace
						: current.element === 'table'
							? isBlankLine
							: isFlankingWhitespace
			for (const groupIndex of groups.keys()) {
				const group = groups[groupIndex]
				if (group === undefined) continue
				const siblings = group.filter((child) => child !== undefined)
				const listState: {
					previousOrdered: boolean | undefined
					previousAlternate: boolean
				} = { previousOrdered: undefined, previousAlternate: false }
				const run = { level: emphasis }
				for (const position of siblings.keys()) {
					const child = siblings[position]
					if (child === undefined) continue
					const following = adjacent[groupIndex] === true ? siblings[position + 1] : undefined
					const escapeBang = following?.element === 'link'
					// The list an item opens with takes the other bullet, or the markers read as a rule. An
					// entry carries that bullet to it.
					const alternate =
						current.element === 'list'
							? !current.ordered && !frame.alternateList
							: child.element === 'list' &&
								(current.element === 'entry' && position === 0
									? !child.ordered && frame.alternateList
									: listState.previousOrdered === child.ordered && !listState.previousAlternate)
					if (adjacent[groupIndex] !== true) {
						if (child.element === 'list') {
							listState.previousOrdered = child.ordered
							listState.previousAlternate = alternate
						} else {
							listState.previousOrdered = undefined
							listState.previousAlternate = false
						}
					}
					children.push(child)
					escapeBangs.push(escapeBang)
					const [before, after] = [siblings[position - 1], siblings[position + 1]]
					// An emphasis right after another one takes the other marker, or the two runs join.
					const underlined = before?.element === 'emphasis' && run.level % 2 === 1
					run.level =
						child.element === 'emphasis' && before?.element === 'emphasis'
							? run.level + 1
							: emphasis
					levels.push(run.level)
					// A letter keeps a marker `_` beside it from pairing.
					const underlines =
						after?.element === 'emphasis' &&
						(child.element === 'emphasis' ? run.level + 1 : emphasis) % 2 === 1
					// A text, or an emphasis marker `_`, continues the domain that the end of a text cuts.
					const continued =
						after === undefined
							? current.element === 'emphasis' && frame.emphasis % 2 === 1
							: after.element === 'text' || underlines || matchesMarkerEdge(after, false)
					closings.push(!continued)
					edges.push([
						before === undefined
							? bound
							: before.element === 'break'
								? isFlankingWhitespace
								: undefined,
						after === undefined
							? bound
							: after.element === 'break'
								? isFlankingWhitespace
								: undefined,
						underlined || matchesMarkerEdge(before, true),
						underlines || matchesMarkerEdge(after, false),
					])
					alternates.push(alternate)
				}
			}
			stack.push({ ...frame, expanded: true, count: children.length, escaped })
			const strike = current.element === 'strike' ? frame.strike + 1 : frame.strike
			const loose = current.element === 'list' && matchesLooseList(current)
			for (let index = children.length - 1; index >= 0; index -= 1) {
				const child = children[index]
				if (child !== undefined)
					stack.push({
						node: child,
						depth,
						expanded: false,
						count: 0,
						escaped: '',
						escapeBang: escapeBangs[index] === true && depth < MARKDOWN_MAX_DEPTH,
						opens: edges[index]?.[0],
						closes: edges[index]?.[1],
						follows: edges[index]?.[2] === true,
						precedes: edges[index]?.[3] === true,
						cell: frame.cell || current.element === 'table',
						linked: frame.linked || current.element === 'link' || current.element === 'image',
						closed: closings[index] === true,
						emphasis: levels[index] ?? emphasis,
						strike,
						alternateList: alternates[index] === true,
						loose,
					})
			}
			continue
		}
		const children =
			frame.count === 0 ? [] : values.splice(values.length - frame.count, frame.count)
		const blocks =
			(current.element === 'document' ||
				current.element === 'blockquote' ||
				current.element === 'entry') &&
			frame.depth + 1 < MARKDOWN_MAX_DEPTH
				? current.children.filter((child) => child !== undefined)
				: []
		// An indented block stays outside a list only when the content of each item starts past it.
		for (let index = children.length - 2; index >= 0; index -= 1)
			if (blocks[index]?.element === 'list' && children[index + 1]?.startsWith('  ') === true)
				children[index] = children[index]?.replace(/(^|\n)(?!\n|$)/g, '$1   ') ?? ''
		const value = renderMarkdownNode(
			current,
			children,
			frame.escaped,
			frame.emphasis,
			frame.alternateList,
			frame.strike,
			frame.loose,
		)
		if (stack.length === 0) return value
		values.push(value)
	}
	return ''
}

/**
 * Checks whether the written marker at one end of struck text or of an emphasis faces punctuation
 * that a parsed document can put there, so a letter on its other side keeps it from pairing.
 *
 * @param node - The node beside a text, or `undefined` when none stands there
 * @param last - If `true`, reads the end of the node; if `false`, reads its start
 * @returns True for a strike or an emphasis whose edge is no letter; false otherwise
 *
 * @example
 * ```ts
 * matchesMarkerEdge({ element: 'strike', children: [{ element: 'code', value: 'a' }] }, false) // true
 * matchesMarkerEdge({ element: 'strike', children: [{ element: 'text', value: 'a' }] }, false) // false
 * ```
 */
export function matchesMarkerEdge(node: MarkdownNode | undefined, last: boolean): boolean {
	if (node?.element !== 'strike' && node?.element !== 'emphasis') return false
	const children = listChildren(node)
	const edge = children.at(last ? -1 : 0)
	if (edge === undefined) return false
	if (edge.element !== 'text') return true
	// A marker on the inner side of a lone letter can turn that letter into a character reference.
	if (children.length > 1 && Array.from(edge.value.slice(0, 3)).length === 1) return true
	const character = Array.from(last ? edge.value.slice(-2) : edge.value.slice(0, 2)).at(
		last ? -1 : 0,
	)
	return isCommonMarkWhitespace(character) || isCommonMarkPunctuation(character)
}

/**
 * Renders a link address and its title so both parse back to the same text.
 *
 * @param resource - The address and the optional title
 * @returns The address bare or in angle brackets, then the title in double quotes
 *
 * @example
 * ```ts
 * renderLinkResource({ href: 'a b', title: 'c' }) // '<a b> "c"'
 * ```
 */
export function renderLinkResource(resource: LinkResource): string {
	const { href, title } = resource
	const wrapped =
		href === '' ? title !== undefined : href.startsWith('<') || /[\0- \x7f]/.test(href)
	const address = href.replace(
		wrapped ? /[\\<>`\r\n]|&(?=#?[0-9A-Za-z]+;)/g : /[\\()<`]|&(?=#?[0-9A-Za-z]+;)/g,
		(character) => (character === '\n' ? '&#10;' : character === '\r' ? '&#13;' : `\\${character}`),
	)
	const destination = wrapped ? `<${address}>` : address
	if (title === undefined) return destination
	const text = title.replace(/[\\"<`\r\n]|&(?=#?[0-9A-Za-z]+;)/g, (character) =>
		character === '\n' ? '&#10;' : character === '\r' ? '&#13;' : `\\${character}`,
	)
	return `${destination} "${text}"`
}

/**
 * Renders one markdown node from its rendered children and escaped literal text.
 *
 * @example
 * ```ts
 * renderMarkdownNode({ element: 'rule' }, [], '', 0) // '---'
 * ```
 */
export function renderMarkdownNode(
	current: MarkdownNode,
	children: readonly string[],
	literal: string,
	emphasis: number,
	alternateList = false,
	strike = 0,
	loose = false,
): string {
	switch (current.element) {
		case 'fence':
		case 'code': {
			const body = current.element === 'fence' ? current.code : current.value
			const longest = Iterator.from(body.matchAll(/`+/g)).reduce(
				(maximum, match) => Math.max(maximum, match[0].length),
				0,
			)
			const fence = '`'.repeat(Math.max(current.element === 'fence' ? 3 : 1, longest + 1))
			if (current.element === 'fence') {
				const info = [current.lang, current.meta]
					.filter(isNonEmptyString)
					.map(escapeFenceText)
					.join(' ')
				if (!info.includes('`')) return `${fence}${info}\n${current.code}\n${fence}`
				// An info string that holds a backtick can stand only after a tilde fence.
				const widest = Iterator.from(current.code.matchAll(/~+/g)).reduce(
					(maximum, match) => Math.max(maximum, match[0].length),
					0,
				)
				const tildes = '~'.repeat(Math.max(3, widest + 1))
				const gap = info.startsWith('~') ? ' ' : ''
				return `${tildes}${gap}${info}\n${current.code}\n${tildes}`
			}
			const { value } = current
			const pad =
				/^`|`$/.test(value) || (value.startsWith(' ') && value.endsWith(' ') && /[^ ]/.test(value))
					? ' '
					: ''
			return `${fence}${pad}${value}${pad}${fence}`
		}
		case 'break':
			return '  \n'
		case 'document':
			return children.join('\n\n')
		case 'heading':
		case 'paragraph': {
			const content = children.join('')
			const text =
				current.element === 'paragraph' || !content.includes('\n')
					? content
					: content
							.split('\n')
							.map((line, index, rows) => {
								const next = rows[index + 1]
								if (next === undefined) return line
								// Two spaces before the line feed make it a hard break.
								const referenced =
									!line.endsWith('  ') &&
									(current.level > 2 || isBlankLine(line) || isBlankLine(next))
								return referenced ? `${line}&#10;` : `${line}\n`
							})
							.join('')
			if (current.element === 'paragraph' || (current.level < 3 && text.includes('\n'))) {
				const tagged = text.includes('<')
				// The reader takes such a line for a blank line, a quote, or a table delimiter.
				const lines: string[] = []
				for (const line of text.split('\n'))
					lines.push(
						/^[^\S \t]/.test(line) &&
							(isBlankLine(line) ||
								((lines.length === 0 || !tagged) &&
									(isQuote(line) || isTableStart(lines.at(-1) ?? '', line))))
							? `&#${line.charCodeAt(0)};${line.slice(1)}`
							: line,
					)
				// Four spaces keep a line of a raw tag from starting a block.
				const alone =
					lines.length > 1 &&
					!(lines[0] ?? '').endsWith('  ') &&
					extractHTMLCondition(lines[0] ?? '') === 'complete'
				// A reference keeps the first line from holding one tag alone.
				if (alone) lines.splice(0, 2, `${lines[0] ?? ''}&#10;${lines[1] ?? ''}`)
				const body = !tagged
					? lines.join('\n')
					: lines
							.map((line, index) =>
								(
									index === 0
										? extractHTMLCondition(line) !== undefined
										: startsBlock([line], 0) ||
											extractSetextLevel(line) !== undefined ||
											isTableStart(lines[index - 1] ?? '', line)
								)
									? `    ${line}`
									: line,
							)
							.join('\n')
				if (current.element === 'paragraph') return body
				if (current.level === 1) return `${body}\n===`
				const last = body.lastIndexOf('\n') + 1
				if (!isTableStart(body.slice(last), '---')) return `${body}\n---`
				const { codes, tags } = collectInlineBounds(body, 0, body.length)
				const held = [
					...Array.from(codes, ([from, code]) => [from, code.end] as const),
					...tags,
				].toSorted(([left], [right]) => left - right)
				const state = { held: 0 }
				const barred = body.replace(/\\[^\n]|\|/g, (match, offset: number) => {
					while ((held[state.held]?.[1] ?? body.length) <= offset) state.held += 1
					return offset < last ||
						!match.endsWith('|') ||
						offset >= (held[state.held]?.[0] ?? body.length)
						? match
						: '&#124;'
				})
				return `${barred}\n---`
			}
			let start = text.length
			for (let index = text.length - 1; text.charCodeAt(index) === 35; index -= 1) start = index
			// A backslash before the run escapes its first marker, so the inserted one takes the next.
			const at = start > 0 && text.charCodeAt(start - 1) === 92 ? start + 1 : start
			const escaped = at < text.length ? `${text.slice(0, at)}\\${text.slice(at)}` : text
			return `${'#'.repeat(current.level)} ${escaped}`
		}
		case 'html':
		case 'tag':
			return current.value
		case 'rule':
			return '---'
		case 'blockquote':
			return children
				.join('\n\n')
				.split('\n')
				.map((line) => (line === '' ? '>' : `> ${line}`))
				.join('\n')
		case 'list': {
			const items = children.map((content, position) => {
				const marker = current.ordered
					? `${Math.min(current.start + position, 999_999_999)}${alternateList ? ')' : '.'} `
					: alternateList
						? '* '
						: '- '
				const pad = ' '.repeat(marker.length)
				const leading = current.items[position]?.children[0]?.element
				// Underscores keep the rule of an item apart from the item's marker.
				const body = leading === 'rule' ? content.replace(/^---/, '___') : content
				const lines = body.split('\n')
				const apart =
					leading === 'table' ||
					((leading === 'html' || leading === 'list') && body.startsWith(' ')) ||
					(lines[1] !== undefined && isTableStart(marker + (lines[0] ?? ''), pad + lines[1]))
				const opener = apart ? `${marker}\n${pad}` : marker
				return lines
					.map((line, index) => (index === 0 ? opener + line : line === '' ? '' : pad + line))
					.join('\n')
			})
			if (matchesLooseList(current)) return items.join('\n\n')
			// A tight list has no blank line to keep the last line of one item and the hyphen of the next
			// from a table.
			const joined = items.some((item, position) => {
				const next = items[position + 1]?.split('\n', 1)[0]
				return next !== undefined && isTableStart(item.slice(item.lastIndexOf('\n') + 1), next)
			})
			return items.map((item) => (joined ? item.replace(/^-/, '+') : item)).join('\n')
		}
		case 'entry': {
			const marker = matchesTaskItem(current) ? `[${current.checked === true ? 'x' : ' '}] ` : ''
			if (loose) return marker + children.join('\n\n')
			// A row of hyphens underlines the paragraph right before it, and the hyphen of a list can
			// delimit a table under it.
			const present = current.children.filter((child) => child !== undefined)
			const written = children.map((content, index) => {
				const before = children[index - 1]
				if (before === undefined) return content
				if (present[index]?.element === 'rule') return content.replace(/^---/, '___')
				return present[index]?.element === 'list' &&
					isTableStart(before.slice(before.lastIndexOf('\n') + 1), content.split('\n', 1)[0] ?? '')
					? content.replace(/^-(?= )/gm, '+')
					: content
			})
			return marker + written.join('\n')
		}
		case 'table': {
			const outputs = children.values()
			const header: string[] = []
			for (const cell of current.header) {
				if (cell === undefined) {
					header.push('')
					continue
				}
				const count = Iterator.from(cell)
					.filter((child) => child !== undefined)
					.reduce((sum) => sum + 1, 0)
				header.push(outputs.take(count).toArray().join('').replace(/\|/g, '\\|'))
			}
			const delimiter = current.align.map((align) => {
				if (align === null) return '---'
				if (align === 'left') return ':---'
				if (align === 'right') return '---:'
				if (align === 'center') return ':---:'
				return '---'
			})
			const rows: string[] = []
			for (const row of current.rows) {
				const cells: string[] = []
				for (const column of current.header.keys()) {
					const cell = row[column]
					if (cell === undefined) {
						cells.push('')
						continue
					}
					const count = Iterator.from(cell)
						.filter((child) => child !== undefined)
						.reduce((sum) => sum + 1, 0)
					cells.push(outputs.take(count).toArray().join('').replace(/\|/g, '\\|'))
				}
				rows.push(`| ${cells.join(' | ')} |`)
			}
			return [`| ${header.join(' | ')} |`, `| ${delimiter.join(' | ')} |`, ...rows].join('\n')
		}
		case 'text':
			return literal
		case 'emphasis': {
			const marker =
				emphasis % 2 === 0 ? (current.strong ? '**' : '*') : current.strong ? '__' : '_'
			return `${marker}${children.join('')}${marker}`
		}
		case 'strike': {
			const marker = strike % 2 === 0 ? '~~' : '~'
			return `${marker}${children.join('')}${marker}`
		}
		case 'link':
		case 'image': {
			const href = current.element === 'link' ? current.href : current.src
			const resource = renderLinkResource({ href, ...pickDefined({ title: current.title }) })
			const prefix = current.element === 'image' ? '!' : ''
			return `${prefix}[${children.join('')}](${resource})`
		}
		case 'definition':
			return `[${current.label.replaceAll('\n', '\n    ')}]: ${renderLinkResource(current) || '<>'}`
		default:
			return ''
	}
}

//  Projection (HTML AST → Markdown AST)
//
// The inverse of {@link markdownToHTML}, and the reason markdown owns both
// directions: what an HTML subtree becomes is markdown-format knowledge, not HTML
// knowledge. The engine is `@orkestrel/html`'s own `foldNode` catamorphism — it
// already owns depth capping, cycle safety, and bottom-up folding — so this file
// contributes only the projection: five pure leaves over {@link MarkdownProjection}
// values ({@link trimInlines}, {@link normalizeInlines}, {@link mergeProjections},
// {@link projectionToBlocks}, {@link projectionToInlines}), the two handlers that
// map HTML to markdown ({@link projectHTMLLeaf}, {@link projectHTMLNode}), and the one
// entry point that folds them ({@link htmlToMarkdown}). HTML is richer than
// markdown, so the projection is lossy by construction; what it must never be is
// wrong, which is what the round-trip anchor law pins down. {@link createProjection}
// builds those values: it constructs a plain record under an invariant rather than an
// entity, so it is a leaf here and not a factory.

/**
 * Builds an HTML-to-markdown projection with absent fields defaulted from
 * {@link EMPTY_PROJECTION} and the block/inline exclusivity invariant enforced.
 *
 * @remarks
 * A block-bearing projection cannot also expose inline content. Callers may provide
 * both views, but `inlines` is flushed whenever `blocks` is non-empty.
 *
 * @param parts - The projection fields to provide
 * @returns A complete invariant-preserving projection
 *
 * @example
 * ```ts
 * createProjection({
 *   blocks: [{ element: 'rule' }],
 *   inlines: [{ element: 'text', value: 'discarded' }],
 * })
 * // { blocks: [{ element: 'rule' }], inlines: [], text: '', cells: [], rows: [] }
 * ```
 */
export function createProjection(parts: Partial<MarkdownProjection> = {}): MarkdownProjection {
	const blocks = parts.blocks ?? EMPTY_PROJECTION.blocks
	return {
		blocks,
		inlines: blocks.length === 0 ? (parts.inlines ?? EMPTY_PROJECTION.inlines) : [],
		text: parts.text ?? EMPTY_PROJECTION.text,
		cells: parts.cells ?? EMPTY_PROJECTION.cells,
		rows: parts.rows ?? EMPTY_PROJECTION.rows,
		...pickDefined({ slots: parts.slots, spaced: parts.spaced }),
	}
}

/**
 * Trims the whitespace at the two ends of an inline run — the leading whitespace of a
 * leading text node and the trailing whitespace of a trailing one — dropping either
 * node when nothing survives.
 *
 * @remarks
 * Markdown trims every line of a paragraph, a heading's text, and a table cell, so an
 * untrimmed run would come back from a re-parse a different AST. Expects a coalesced
 * run (see {@link coalesceText}): only the outermost node on each side is examined.
 *
 * @param nodes - The inline run to trim
 * @returns The run with its edge whitespace removed
 *
 * @example
 * ```ts
 * trimInlines([{ element: 'text', value: ' a ' }]) // [{ element: 'text', value: 'a' }]
 * ```
 */
export function trimInlines(nodes: readonly InlineNode[]): readonly InlineNode[] {
	return trimTrailing(trimLeading(nodes))
}

/**
 * Collapses each run of ASCII white space as HTML reads it, and keeps one line feed for a run that
 * holds one.
 *
 * @param text - The text to collapse
 * @returns The text with one space or one line feed for each run, and every other space as written
 *
 * @example
 * ```ts
 * collapseSpaceWithinLines('a \n\t b  c\u00a0') // 'a\nb c\u00a0'
 * ```
 */
export function collapseSpaceWithinLines(text: string): string {
	return text.replace(/[\t\n\f\r ]+/g, (run) => (run.includes('\n') ? '\n' : ' '))
}

/**
 * Rewrites inline content for a place that holds one line: each soft break becomes a space, and each
 * hard break becomes a raw `<br>`, at every depth.
 *
 * @param nodes - The inline run to rewrite
 * @returns The run without a line feed in its text and without a break node
 *
 * @example
 * ```ts
 * joinInlineLines([{ element: 'text', value: 'a\nb' }, { element: 'break' }])
 * // [{ element: 'text', value: 'a b' }, { element: 'tag', value: '<br>' }]
 * ```
 */
export function joinInlineLines(nodes: readonly InlineNode[]): readonly InlineNode[] {
	const [document] = rewriteMarkdownDocument(
		{ element: 'document', children: [{ element: 'paragraph', children: nodes }] },
		(node) =>
			node.element === 'break'
				? { element: 'tag', value: '<br>' }
				: node.element === 'text' && node.value.includes('\n')
					? { element: 'text', value: node.value.replaceAll('\n', ' ') }
					: node,
	)
	return document.children.flatMap((block) => (block.element === 'paragraph' ? block.children : []))
}

/**
 * Reduces an inline run to the shape markdown can actually write back: adjacent text
 * coalesced, empty text dropped, ASCII white space collapsed as HTML reads it, and every hard
 * break either kept as a real line ending or written as a raw `<br>`.
 *
 * @remarks
 * A hard break is `  \n` in markdown source, so it survives a re-parse only between
 * two lines of content and only with no white space touching it. A leading or trailing
 * break has no line to end and is dropped. In a run of breaks the first one ends the line and each
 * later one is a raw `<br>`, because an empty line ends the paragraph. Where no line can end at
 * all — a table cell, and a heading of level 3 to 6 — every break is a raw `<br>` and every line
 * feed is a space. A no-break space and every other Unicode space stay as written.
 *
 * @param nodes - The inline run to normalize
 * @param breaks - If `true`, a line can end inside the run; if `false`, the run stays on one line
 * @returns The normalized run
 *
 * @example
 * ```ts
 * normalizeInlines([{ element: 'break' }, { element: 'text', value: 'a' }], true)
 * // [{ element: 'text', value: 'a' }] - a leading break has no line to end
 * ```
 */
export function normalizeInlines(
	nodes: readonly InlineNode[],
	breaks: boolean,
): readonly InlineNode[] {
	const segments: InlineNode[][] = [[]]
	for (const node of nodes) {
		if (node === undefined || (node.element === 'text' && isEmptyString(node.value))) continue
		if (node.element === 'break') segments.push([])
		else segments.at(-1)?.push(node)
	}
	const runs = segments.map((segment) =>
		coalesceText(breaks ? segment : joinInlineLines(segment)).map((node): InlineNode =>
			node.element === 'text'
				? { element: 'text', value: collapseSpaceWithinLines(node.value) }
				: node,
		),
	)
	const state: { last: number | undefined } = { last: undefined }
	const output: InlineNode[] = []
	for (const [index, run] of runs.entries()) {
		const lead = state.last === undefined ? run : trimLeading(run)
		const kept = index === runs.length - 1 ? lead : trimTrailing(lead)
		if (kept.length === 0) continue
		if (state.last !== undefined) {
			const count = index - state.last
			for (let position = 0; position < count; position += 1)
				output.push(
					breaks && position === 0 ? { element: 'break' } : { element: 'tag', value: '<br>' },
				)
		}
		for (const node of kept) output.push(node)
		state.last = index
	}
	return output
}

/**
 * Normalizes the inline run of a paragraph or a heading, so its first line never reads as a raw HTML
 * block.
 *
 * @remarks
 * A line that holds one tag alone opens a raw HTML block. After a tag that opens the run, a hard
 * break becomes a raw `<br>`.
 *
 * @param nodes - The inline run to normalize
 * @param breaks - If `true`, a line can end inside the run; if `false`, the run stays on one line
 * @returns The normalized run without white space at its ends
 *
 * @example
 * ```ts
 * normalizeBlockInlines(
 * 	[{ element: 'tag', value: '<br>' }, { element: 'break' }, { element: 'text', value: 'a ' }],
 * 	true,
 * )
 * // [{ element: 'tag', value: '<br>' }, { element: 'tag', value: '<br>' }, { element: 'text', value: 'a' }]
 * ```
 */
export function normalizeBlockInlines(
	nodes: readonly InlineNode[],
	breaks: boolean,
): readonly InlineNode[] {
	const run = trimInlines(normalizeInlines(nodes, breaks))
	const [first, second, ...rest] = run
	return first?.element === 'tag' && second?.element === 'break'
		? [first, { element: 'tag', value: '<br>' }, ...rest]
		: run
}

/**
 * Restores the hard break that {@link normalizeBlockInlines} wrote as a raw `<br>`, for a run that opens no
 * block.
 *
 * @param nodes - The children of the paragraph
 * @returns The run with its break
 *
 * @example
 * ```ts
 * restoreLeadingBreak([{ element: 'tag', value: '<kbd>' }, { element: 'tag', value: '<br>' }])
 * // [{ element: 'tag', value: '<kbd>' }, { element: 'break' }]
 * ```
 */
export function restoreLeadingBreak(nodes: readonly InlineNode[]): readonly InlineNode[] {
	const [first, second, ...rest] = nodes
	return first?.element === 'tag' && second?.element === 'tag' && second.value === '<br>'
		? [first, { element: 'break' }, ...rest]
		: nodes
}

/**
 * Joins adjacent raw blocks that each hold one void tag into one paragraph, because a page shows
 * them on one line.
 *
 * @param blocks - The blocks to read
 * @returns The blocks without such neighbors
 *
 * @example
 * ```ts
 * mergeVoidTagBlocks([{ element: 'html', value: '<br>' }, { element: 'html', value: '<br>' }]).length // 1
 * ```
 */
export function mergeVoidTagBlocks(blocks: readonly BlockNode[]): readonly BlockNode[] {
	const runs: BlockNode[][] = []
	for (const block of blocks) {
		const lone = block.element === 'html' && HTML_VOID_PATTERN.test(block.value)
		const before = lone ? runs.at(-1)?.[0] : undefined
		if (before?.element === 'html' && HTML_VOID_PATTERN.test(before.value)) runs.at(-1)?.push(block)
		else runs.push([block])
	}
	return runs.flatMap((run): readonly BlockNode[] => {
		if (run.length < 2) return run
		const nodes = run.flatMap((block): readonly InlineNode[] =>
			block.element === 'html' ? [{ element: 'tag', value: block.value }] : [],
		)
		return [{ element: 'paragraph', children: nodes }]
	})
}

/**
 * Reads a bare inline run as the block that holds it: a paragraph, or a raw HTML block for one tag
 * alone.
 *
 * @param nodes - The inline run to read
 * @returns The block, or `undefined` for a run with no content
 *
 * @example
 * ```ts
 * inlinesToBlock([{ element: 'text', value: ' a ' }])
 * // { element: 'paragraph', children: [{ element: 'text', value: 'a' }] }
 * inlinesToBlock([{ element: 'tag', value: '<br>' }]) // { element: 'html', value: '<br>' }
 * ```
 */
export function inlinesToBlock(nodes: readonly InlineNode[]): BlockNode | undefined {
	const children = normalizeBlockInlines(mergeCodeAndStrike(nodes), true)
	const first = children[0]
	if (first === undefined) return undefined
	return children.length === 1 && first.element === 'tag'
		? { element: 'html', value: first.value }
		: { element: 'paragraph', children }
}

/**
 * Concatenates the words of a node without its raw HTML — the plain text a table heuristic and a
 * flattened cell read.
 *
 * @remarks
 * A raw `<br>` counts as one space, and a raw HTML block counts as the text a page shows for it.
 * {@link flattenText} counts raw HTML as written instead.
 *
 * @param node - The node to read
 * @returns The words, with the white space of each text as written
 *
 * @example
 * ```ts
 * flattenVisibleText({ element: 'html', value: '<dt>Berth <b>4</b></dt>' }) // 'Berth 4'
 * ```
 */
export function flattenVisibleText(node: MarkdownNode): string {
	const parts: string[] = []
	for (const current of walkMarkdownNodes(node)) {
		if (current.element === 'fence') parts.push(current.code)
		else if (current.element === 'text' || current.element === 'code') parts.push(current.value)
		else if (current.element === 'tag' && /^<br\b/i.test(current.value)) parts.push(' ')
		else if (current.element === 'html') parts.push(renderText(parseHTMLDocument(current.value)))
	}
	return parts.join('')
}

/**
 * Renders the start tag of an element, with the attributes a rendered page can carry.
 *
 * @remarks
 * `sanitizeAttributes` of `@orkestrel/html` filters the attributes under {@link MARKDOWN_ATTRIBUTES}.
 * A checkbox is written as `sanitize` writes it: its type, its state, and `disabled`. Each line feed
 * of a value is a character reference, so the tag stays on one line.
 *
 * @param element - The element to write; its children are not read
 * @returns The start tag, which is the whole element for a void element
 *
 * @example
 * ```ts
 * renderStartTag({
 * 	category: 'element',
 * 	name: 'abbr',
 * 	attributes: [{ name: 'title', value: 'Berth' }, { name: 'onclick', value: 'x()' }],
 * 	children: [],
 * }) // '<abbr title="Berth">'
 * ```
 */
export function renderStartTag(element: ElementNode): string {
	const name = lowercaseASCII(element.name)
	const checked = element.attributes.some(
		(attribute) => lowercaseASCII(attribute.name) === 'checked',
	)
	const attributes = matchesCheckboxElement(element)
		? [
				{ name: 'type', value: 'checkbox' },
				...(checked ? [{ name: 'checked' }] : []),
				{ name: 'disabled' },
			]
		: sanitizeAttributes(element, MARKDOWN_ATTRIBUTES, SAFE_URL_SCHEMES)
	const text = renderHTMLDocument({ category: 'element', name, attributes, children: [] })
	const end = `</${name}>`
	// An attribute value can hold the end tag too.
	return (text.endsWith(end) ? text.slice(0, -end.length) : text).replaceAll('\n', '&#10;')
}

/**
 * Renders blocks as HTML text that fits in one raw block, with each paragraph outside a raw element
 * as its inline content alone.
 *
 * @remarks
 * An empty line ends a raw block, so the line feed that would make one is a character reference.
 *
 * @param blocks - The blocks to render
 * @returns The HTML text
 *
 * @example
 * ```ts
 * const words: ParagraphNode = { element: 'paragraph', children: [{ element: 'text', value: 'a' }] }
 * renderTightHTML([words]) // 'a'
 * renderTightHTML([{ element: 'html', value: '<dd>' }, words, { element: 'html', value: '</dd>' }])
 * // '<dd><p>a</p></dd>'
 * ```
 */
export function renderTightHTML(blocks: readonly BlockNode[]): string {
	const [, levels] = collectMarkup(blocks)
	return blocks
		.map((block, index) => {
			if (block.element === 'html') return block.value
			const { children } = markdownToHTML(block)
			return renderHTMLDocument({
				category: 'document',
				children:
					block.element === 'paragraph' && levels[index] === 0
						? children.flatMap((child) => (child.category === 'element' ? child.children : [child]))
						: children,
			})
		})
		.join('')
		.replace(/\n(?=[^\S\n]*\n)/g, '&#10;')
}

/**
 * Projects an element that Markdown has no syntax for as raw HTML around its content.
 *
 * @remarks
 * Inline content stands in one raw block between the two tags. Any other content stays Markdown
 * between a block that holds the start tag and a block that holds the end tag, so the state of a
 * task list inside a `details` survives.
 *
 * @param element - The element to project
 * @param blocks - Its projected content
 * @param tight - If `true`, one paragraph is inline content; if `false`, it stands in a `p`
 * @returns The raw blocks and the content between them
 *
 * @example
 * ```ts
 * const element: ElementNode = { category: 'element', name: 'dt', attributes: [], children: [] }
 * const words: ParagraphNode = { element: 'paragraph', children: [{ element: 'text', value: 'a' }] }
 * projectHTMLBlock(element, [words], true) // [{ element: 'html', value: '<dt>a</dt>' }]
 * ```
 */
export function projectHTMLBlock(
	element: ElementNode,
	blocks: readonly BlockNode[],
	tight: boolean,
): readonly BlockNode[] {
	const start = renderStartTag(element)
	const end = `</${lowercaseASCII(element.name)}>`
	const first = blocks[0]
	if (first === undefined) return [{ element: 'html', value: `${start}${end}` }]
	if (!tight || blocks.length > 1 || first.element !== 'paragraph')
		return [{ element: 'html', value: start }, ...blocks, { element: 'html', value: end }]
	return [{ element: 'html', value: `${start}${renderTightHTML([first])}${end}` }]
}

/**
 * Rewrites the items of a tight list so that its raw blocks need no blank line: in each item, the
 * first raw block and every block after it become one raw block.
 *
 * @remarks
 * The items return as they are when no blank line is needed, when no item holds a paragraph of its
 * own, which a loose list would write in a `p`, and when the list stays loose for another reason.
 *
 * @param items - The items of the list
 * @returns The items
 *
 * @example
 * ```ts
 * const words: ParagraphNode = { element: 'paragraph', children: [{ element: 'text', value: 'a' }] }
 * const terms: readonly BlockNode[] = [
 * 	{ element: 'html', value: '<dl>' },
 * 	{ element: 'html', value: '<dt>b</dt>' },
 * 	{ element: 'html', value: '</dl>' },
 * ]
 * tightenItems([{ element: 'entry', children: [words, ...terms] }])
 * // [{ element: 'entry', children: [words, { element: 'html', value: '<dl><dt>b</dt></dl>' }] }]
 * ```
 */
export function tightenItems(items: readonly ListItemNode[]): readonly ListItemNode[] {
	if (!items.some(matchesLooseItem)) return items
	const worded = items.some((item) => {
		const [, levels] = collectMarkup(item.children)
		return item.children.some(
			(block, index) => block.element === 'paragraph' && levels[index] === 0,
		)
	})
	if (!worded) return items
	const tight = items.map((item) => {
		const start = item.children.findIndex(
			(block) =>
				block.element === 'html' &&
				extractHTMLCondition(block.value.split('\n', 1)[0] ?? '') === 'block',
		)
		if (start === -1) return item
		const raw: BlockNode = { element: 'html', value: renderTightHTML(item.children.slice(start)) }
		return { ...item, children: [...item.children.slice(0, start), raw] }
	})
	return tight.some(matchesLooseItem) ? items : tight
}

/**
 * Extracts the checkbox that opens an item, and the blocks without it.
 *
 * @remarks
 * A checkbox alone in a `p` marks no later paragraph, so it stays raw HTML.
 *
 * @param blocks - The projected blocks of the item
 * @returns The state and the remaining blocks, or `undefined` when no checkbox opens the item
 *
 * @example
 * ```ts
 * extractCheckbox([{ element: 'html', value: '<input type="checkbox" checked disabled>' }]) // [true, []]
 * extractCheckbox([{ element: 'rule' }]) // undefined
 * ```
 */
export function extractCheckbox(
	blocks: readonly BlockNode[],
): readonly [checked: boolean, blocks: readonly BlockNode[]] | undefined {
	const [first, ...rest] = blocks
	const mark = first?.element === 'paragraph' ? first.children[0] : first
	if (mark?.element !== 'tag' && mark?.element !== 'html') return undefined
	if (!mark.value.startsWith('<input type="checkbox"')) return undefined
	const words = first?.element === 'paragraph' ? trimLeading(first.children.slice(1)) : []
	const [next, ...others] = rest
	const remaining: readonly BlockNode[] =
		words.length > 0
			? [{ element: 'paragraph', children: words }, ...rest]
			: next?.element === 'paragraph'
				? [{ element: 'paragraph', children: restoreLeadingBreak(next.children) }, ...others]
				: rest
	return [mark.value.includes(' checked'), remaining]
}

/**
 * Joins adjacent code spans, and adjacent struck runs, into one.
 *
 * @remarks
 * Markdown cannot write two of them side by side, because their markers join into one run.
 *
 * @param nodes - The inline run to read
 * @returns The run without such neighbors
 *
 * @example
 * ```ts
 * mergeCodeAndStrike([{ element: 'code', value: 'a' }, { element: 'code', value: 'b' }])
 * // [{ element: 'code', value: 'ab' }]
 * ```
 */
export function mergeCodeAndStrike(nodes: readonly InlineNode[]): readonly InlineNode[] {
	const runs: InlineNode[][] = []
	for (const node of coalesceText(nodes)) {
		const run = runs.at(-1)
		const joined =
			(node.element === 'code' || node.element === 'strike') && run?.[0]?.element === node.element
		if (joined) run?.push(node)
		else runs.push([node])
	}
	return runs.flatMap((run): readonly InlineNode[] => {
		if (run.length < 2) return run
		return run[0]?.element === 'code'
			? [{ element: 'code', value: run.map(flattenText).join('') }]
			: [
					{
						element: 'strike',
						children: mergeCodeAndStrike(
							run.flatMap((node) => (node.element === 'strike' ? node.children : [])),
						),
					},
				]
	})
}

/**
 * Determines whether a table has the one shape that Markdown writes: a `thead` of one row of `th`,
 * then at most one `tbody` of rows of `td`, every row as wide as the first, and no cell that spans.
 *
 * @param table - The `table` element to read
 * @returns True if every row and cell is written as Markdown writes it; false otherwise
 *
 * @example
 * ```ts
 * const page = parseDocument('<table><tr><td>a</td></tr></table>').children[0]
 * page?.category === 'element' ? matchesPlainTable(page) : false // false
 * ```
 */
export function matchesPlainTable(table: ElementNode): boolean {
	const [head, body, ...others] = listElements(table)
	if (head?.name !== 'thead' || (body !== undefined && body.name !== 'tbody')) return false
	const heads = listElements(head)
	const width = heads[0] === undefined ? 0 : listElements(heads[0]).length
	if (others.length > 0 || heads.length !== 1 || width === 0) return false
	return [...heads, ...(body === undefined ? [] : listElements(body))].every((row, index) => {
		const cells = listElements(row)
		return (
			row.name === 'tr' &&
			cells.length === width &&
			cells.every(
				(cell) =>
					cell.name === (index === 0 ? 'th' : 'td') &&
					findAttribute(cell, 'colspan') === undefined &&
					findAttribute(cell, 'rowspan') === undefined,
			)
		)
	})
}

/**
 * Lists the element children of an HTML node.
 *
 * @param node - The element or document to read
 * @returns Its element children, in order
 *
 * @example
 * ```ts
 * listElements(parseDocument('a<b>c</b>')).map(({ name }) => name) // ['b']
 * ```
 */
export function listElements(node: ElementNode | HTMLDocument): readonly ElementNode[] {
	return node.children.filter((child) => child?.category === 'element')
}

/**
 * Keeps the content of adjacent block elements apart where each one unwraps to inline content.
 *
 * @param element - The element or document that holds the children
 * @param children - The projection of each child, at the same index
 * @returns The projections, with the inline content of a block element as a paragraph beside other
 *   content
 *
 * @example
 * ```ts
 * const page = parseDocument('<div>a</div><div>b</div>')
 * const words = createProjection({ inlines: [{ element: 'text', value: 'a' }], text: 'a' })
 * separateBlocks(page, [words, words]).map(({ blocks }) => blocks.length) // [1, 1]
 * ```
 */
export function separateBlocks(
	element: ElementNode | HTMLDocument,
	children: readonly MarkdownProjection[],
): readonly MarkdownProjection[] {
	const filled = children.filter(
		(child) =>
			child !== undefined &&
			(child.blocks.length > 0 ||
				!isBlankLine(child.text) ||
				child.inlines.some((node) => node.element !== 'text')),
	)
	if (filled.length < 2) return children
	return children.map((child, index) => {
		const source = element.children[index]
		return child !== undefined &&
			source?.category === 'element' &&
			matchesBlockElement(source.name) &&
			child.inlines.length > 0
			? createProjection({ ...child, blocks: projectionToBlocks(child), cells: [], rows: [] })
			: child
	})
}

/**
 * Combines the projections of one node's children into the projection of that node —
 * the single place inline runs become paragraphs, so no ancestor has to decide it
 * twice.
 *
 * @remarks
 * A child is either inline or block, never both, so merging preserves source order
 * exactly: an inline run is held pending until a block arrives, then written out as a
 * paragraph before it. That is what keeps `<div>lead<p>a</p></div>` two paragraphs in
 * the order they were written rather than two lists that lost their interleaving. A
 * pending run carrying no text is dropped rather than becoming a blank paragraph.
 * Direct cells become one row before a later row, while cells/rows before a block
 * materialize as paragraphs at that exact source position.
 *
 * @param children - The children's projections, in source order
 * @returns Their combined projection
 *
 * @example
 * ```ts
 * mergeProjections([
 *   createProjection({ inlines: [{ element: 'text', value: 'a' }], text: 'a' }),
 *   createProjection({ blocks: [{ element: 'rule' }] }),
 * ]).blocks
 * // [{ element: 'paragraph', children: [...] }, { element: 'rule' }]
 * ```
 */
export function mergeProjections(children: readonly MarkdownProjection[]): MarkdownProjection {
	const blocks: BlockNode[] = []
	const text: string[] = []
	const [tail, remainingCells, remainingRows] = Iterator.from(children).reduce<
		readonly [InlineNode[], MarkdownCell[], Array<readonly MarkdownCell[]>]
	>(
		([pending, cells, rows], child) => {
			if (child === undefined) return [pending, cells, rows]
			text.push(child.text)
			if (isNonEmptyArray(child.blocks)) {
				const flushed = [pending, ...[...rows.flat(), ...cells].map((cell) => cell?.inlines ?? [])]
				for (const run of flushed) {
					const block = inlinesToBlock(run)
					if (block !== undefined) blocks.push(block)
				}
				for (const block of projectionToBlocks(child)) blocks.push(block)
				return [[], [], []]
			}
			const rowed = isNonEmptyArray<readonly MarkdownCell[]>(child.rows)
			if (rowed) {
				if (isNonEmptyArray<MarkdownCell>(cells)) rows.push(cells)
				for (const row of child.rows) if (row !== undefined) rows.push(row)
			}
			const nextCells = rowed ? [] : cells
			for (const cell of child.cells) if (cell !== undefined) nextCells.push(cell)
			for (const inline of child.inlines) if (inline !== undefined) pending.push(inline)
			return [pending, nextCells, rows]
		},
		[[], [], []],
	)
	const rowed =
		isNonEmptyArray<readonly MarkdownCell[]>(remainingRows) &&
		isNonEmptyArray<MarkdownCell>(remainingCells)
	const finalRows = rowed ? [...remainingRows, [...remainingCells]] : remainingRows
	const finalCells = rowed ? [] : remainingCells
	if (!isNonEmptyArray(blocks))
		return createProjection({
			inlines: mergeCodeAndStrike(tail),
			text: text.join(''),
			cells: finalCells,
			rows: finalRows,
		})
	const flushed = inlinesToBlock(tail)
	if (flushed !== undefined) blocks.push(flushed)
	return createProjection({
		blocks: mergeVoidTagBlocks(blocks),
		text: text.join(''),
		cells: finalCells,
		rows: finalRows,
		...pickDefined({ spaced: children.some((child) => child?.spaced === true) || undefined }),
	})
}

/**
 * Reads a projection as block content — the view a document, a blockquote, and a list
 * item each need.
 *
 * @remarks
 * A bare inline run becomes one block through {@link inlinesToBlock}, and a run carrying no text
 * becomes nothing at all, because a blank paragraph is unwritable in markdown. A cell or a row that
 * never reached a table is unwrapped here rather than dropped: a stray `<td>` is still
 * someone's content.
 *
 * @param projection - The projection to read
 * @returns Its block content
 *
 * @example
 * ```ts
 * projectionToBlocks(createProjection({ inlines: [{ element: 'text', value: 'a' }], text: 'a' }))
 * // [{ element: 'paragraph', children: [{ element: 'text', value: 'a' }] }]
 * ```
 */
export function projectionToBlocks(projection: MarkdownProjection): readonly BlockNode[] {
	const blocks: BlockNode[] = []
	for (const block of projection.blocks) if (block !== undefined) blocks.push(block)
	const cells = [...projection.rows.flat(), ...projection.cells].map((cell) => cell?.inlines ?? [])
	for (const run of [...cells, projection.inlines]) {
		const block = inlinesToBlock(run)
		if (block !== undefined) blocks.push(block)
	}
	return blocks
}

/**
 * Reads a projection as inline content — the view a link, an emphasis, and a table cell
 * each need.
 *
 * @remarks
 * Inline content passes through as itself. Block content cannot: markdown has no way to
 * put a paragraph inside a table cell. Paragraphs alone give their inline content, joined by
 * spaces, and any other block content flattens to one text node of its own words as
 * {@link flattenVisibleText} reads them, joined and whitespace-collapsed. Content that carries no text flattens to nothing
 * rather than to an empty text node, which is a shape the parser never produces.
 *
 * @param projection - The projection to read
 * @returns Its inline content
 *
 * @example
 * ```ts
 * projectionToInlines(createProjection({ inlines: [{ element: 'break' }] }))
 * // [{ element: 'break' }]
 * ```
 */
export function projectionToInlines(projection: MarkdownProjection): readonly InlineNode[] {
	if (
		!isNonEmptyArray(projection.blocks) &&
		!isNonEmptyArray(projection.cells) &&
		!isNonEmptyArray(projection.rows)
	) {
		return coalesceText(projection.inlines)
	}
	const blocks = projectionToBlocks(projection)
	if (blocks.every((block) => block.element === 'paragraph'))
		return trimInlines(
			normalizeInlines(
				blocks.flatMap((block): readonly InlineNode[] => [
					{ element: 'text', value: ' ' },
					...(block.element === 'paragraph' ? restoreLeadingBreak(block.children) : []),
				]),
				true,
			),
		)
	const value = collapseSpace(blocks.map(flattenVisibleText).join(' '))
	return isEmptyString(value) ? [] : [{ element: 'text', value }]
}

/**
 * Extracts the marker of a task item — `[ ]`, `[x]`, or `[X]`, then white space — from the start
 * of a paragraph's text.
 *
 * @param text - The paragraph text
 * @returns The state and the start of the content, or `undefined` without a marker or content
 *
 * @example
 * ```ts
 * extractTaskMarker('[x] Weigh') // { checked: true, end: 4 }
 * extractTaskMarker('[x]') // undefined
 * ```
 */
export function extractTaskMarker(text: string): TaskMarkerMatch | undefined {
	const match = /^\[([ \txX])\][\t-\r ]+(?=[^\t-\r ])/.exec(text)
	if (match === null) return undefined
	return { checked: match[1] === 'x' || match[1] === 'X', end: match[0].length }
}

/**
 * Determines whether an item is written as a task item — it holds `checked`, and its first block
 * is a paragraph with content.
 *
 * @param item - The list item to test
 * @returns True if a box stands before the content of the item; false otherwise
 *
 * @example
 * ```ts
 * const words: ParagraphNode = { element: 'paragraph', children: [{ element: 'text', value: 'a' }] }
 * matchesTaskItem({ element: 'entry', checked: false, children: [words] }) // true
 * matchesTaskItem({ element: 'entry', checked: false, children: [] }) // false
 * ```
 */
export function matchesTaskItem(item: ListItemNode): boolean {
	const first = item.children[0]
	return (
		item.checked !== undefined &&
		first?.element === 'paragraph' &&
		first.children.some(
			(child) => child !== undefined && (child.element !== 'text' || child.value !== ''),
		)
	)
}

/**
 * Determines whether a blank line must stand between two blocks of one list item.
 *
 * @remarks
 * Without it the second block continues the first one, for this parser or for a reader that keeps
 * the lazy lines of CommonMark 0.31.2 section 5.1 in a quote.
 *
 * @param before - The first block
 * @param after - The block that follows it
 * @returns True if the two blocks read apart only with a blank line between them; false otherwise
 *
 * @example
 * ```ts
 * const words: ParagraphNode = { element: 'paragraph', children: [{ element: 'text', value: 'a' }] }
 * matchesBlockGap(words, words) // true
 * matchesBlockGap(words, { element: 'rule' }) // false
 * ```
 */
export function matchesBlockGap(before: BlockNode, after: BlockNode): boolean {
	if (before.element === 'heading' || before.element === 'rule' || before.element === 'fence')
		return false
	if (before.element === 'html') {
		const lines = before.value.split('\n')
		const condition = extractHTMLCondition(lines[0] ?? '')
		return (
			condition === undefined ||
			condition === 'block' ||
			condition === 'complete' ||
			!matchesHTMLClose(lines.at(-1) ?? '', condition)
		)
	}
	switch (after.element) {
		case 'paragraph':
		case 'definition':
			return before.element !== 'definition'
		case 'heading':
			return (
				before.element !== 'definition' &&
				after.level < 3 &&
				walkMarkdownNodes(after).some(
					(node) =>
						node.element === 'break' || (node.element === 'text' && node.value.includes('\n')),
				)
			)
		case 'list': {
			if (before.element !== 'paragraph' && before.element !== 'definition') return false
			const first = after.items[0]?.children[0]
			return (
				(after.ordered && after.start !== 1) || first === undefined || first.element === 'table'
			)
		}
		case 'html': {
			const condition = extractHTMLCondition(after.value.split('\n', 1)[0] ?? '')
			return condition === undefined || condition === 'complete'
		}
		case 'table':
			return before.element !== 'paragraph' && before.element !== 'definition'
		case 'blockquote':
			return before.element === 'blockquote'
		case 'rule':
		case 'fence':
			return false
	}
}

/**
 * Determines whether an item makes its list loose — two of its blocks need a blank line between
 * them, as {@link matchesBlockGap} reports.
 *
 * @param item - The list item to test
 * @returns True if the item cannot stand in a tight list; false otherwise
 *
 * @example
 * ```ts
 * const words: ParagraphNode = { element: 'paragraph', children: [{ element: 'text', value: 'a' }] }
 * matchesLooseItem({ element: 'entry', children: [words, words] }) // true
 * matchesLooseItem({ element: 'entry', children: [words] }) // false
 * ```
 */
export function matchesLooseItem(item: ListItemNode): boolean {
	const blocks = item.children.filter((child) => child !== undefined)
	return blocks.some((after, index) => {
		const before = blocks[index - 1]
		return before !== undefined && matchesBlockGap(before, after)
	})
}

/**
 * Determines whether a list is written as a loose list — it holds `loose`, or one of its items
 * makes it loose.
 *
 * @param list - The list to test
 * @returns True if the list is written loose; false otherwise
 *
 * @example
 * ```ts
 * matchesLooseList({ element: 'list', ordered: false, start: 1, loose: true, items: [] }) // true
 * matchesLooseList({ element: 'list', ordered: false, start: 1, items: [] }) // false
 * ```
 */
export function matchesLooseList(list: ListNode): boolean {
	return (
		list.loose === true || list.items.some((item) => item !== undefined && matchesLooseItem(item))
	)
}

/**
 * Projects one HTML leaf — a text node, a comment, or a doctype — to its
 * {@link MarkdownProjection}.
 *
 * @remarks
 * Text collapses each run of ASCII white space as {@link collapseSpaceWithinLines} does: to one line feed when
 * the run holds one, which a page shows as a space, and to one space otherwise. A no-break space
 * stays as written. The raw value travels on in `text` for the two
 * places that need it verbatim, a code span and a `pre > code` body. A comment and a
 * doctype carry nothing into markdown and project to nothing.
 *
 * @param leaf - The leaf node to project
 * @returns Its projection
 *
 * @example
 * ```ts
 * projectHTMLLeaf({ category: 'text', value: 'a\n  b' }).inlines
 * // [{ element: 'text', value: 'a\nb' }]
 * ```
 */
export function projectHTMLLeaf(
	leaf: CommentNode | DoctypeNode | HTMLTextNode,
): MarkdownProjection {
	if (leaf.category !== 'text') return createProjection()
	const value = collapseSpaceWithinLines(leaf.value)
	return createProjection({
		inlines: isEmptyString(value) ? [] : [{ element: 'text', value }],
		text: leaf.value,
	})
}

/**
 * Extracts collapsed plain text for one HTML table grid slot from a precomputed cell cache.
 *
 * @param slot - Grid cell entry, or undefined when empty
 * @param cellCache - Precomputed map of HTML cell elements to projected Markdown cells
 * @returns Whitespace-collapsed cell text, or empty string when missing
 *
 * @example
 * ```ts
 * extractGridCellText(undefined, new Map()) // ''
 * ```
 */
export function extractGridCellText(
	slot: HTMLTableGridCell | undefined,
	cellCache: ReadonlyMap<ElementNode, MarkdownCell>,
): string {
	if (slot === undefined) return ''
	const cell = cellCache.get(slot.node)
	return cell === undefined ? '' : collapseSpace(cell.inlines.map(flattenVisibleText).join(''))
}

/**
 * Reports whether every slot in an HTML table grid row projects to blank text.
 *
 * @param row - HTML table grid row, or undefined
 * @param cellCache - Precomputed map of HTML cell elements to projected Markdown cells
 * @returns True if `row` is missing or all of its slots are blank; false otherwise
 *
 * @example
 * ```ts
 * isGridRowBlank(undefined, new Map()) // true
 * ```
 */
export function isGridRowBlank(
	row: ReadonlyArray<HTMLTableGridCell | undefined> | undefined,
	cellCache: ReadonlyMap<ElementNode, MarkdownCell>,
): boolean {
	if (row === undefined) return true
	return !row.some((slot) => extractGridCellText(slot, cellCache) !== '')
}

/**
 * Reports whether an HTML table's leading row is a single parenthetical metadata banner across
 * at least three grid columns.
 *
 * @param row - Leading HTML table grid row
 * @param cellCache - Precomputed map of HTML cell elements to projected Markdown cells
 * @param columnCount - Total grid column count
 * @returns True if only column 0 (or one spanned node starting at column 0) carries parenthetical text; false otherwise
 *
 * @example
 * ```ts
 * isLeadingParentheticalBannerRow(undefined, new Map(), 3) // false
 * ```
 */
export function isLeadingParentheticalBannerRow(
	row: ReadonlyArray<HTMLTableGridCell | undefined> | undefined,
	cellCache: ReadonlyMap<ElementNode, MarkdownCell>,
	columnCount: number,
): boolean {
	if (row === undefined || columnCount < 3) return false
	const firstSlot = row[0]
	if (firstSlot === undefined) return false
	const bannerText = extractGridCellText(firstSlot, cellCache)
	if (!/^\([^()\r\n]{1,120}\)(?:\s*\([^()\r\n]{1,60}\))*$/u.test(bannerText)) return false
	return row
		.slice(1)
		.every(
			(slot) =>
				slot === undefined ||
				slot.node === firstSlot.node ||
				extractGridCellText(slot, cellCache) === '',
		)
}

/**
 * Computes the zero-based header row indices for a normalized HTML table grid.
 *
 * @param rows - Normalized HTML table grid rows
 * @param hasExplicitRows - Whether any explicit `<tr>` rows were projected
 * @returns Set of row indices belonging to the table header block
 *
 * @example
 * ```ts
 * computeTableHeaderIndices([], false).size // 0
 * ```
 */
export function computeTableHeaderIndices(
	rows: ReadonlyArray<ReadonlyArray<HTMLTableGridCell | undefined>>,
	hasExplicitRows: boolean,
): ReadonlySet<number> {
	const firstHeadingIdx = hasExplicitRows
		? rows.findIndex((row) => row?.some((slot) => slot?.heading === true) ?? false)
		: -1
	const row0AllHeading =
		firstHeadingIdx === 0 && (rows[0]?.every((slot) => slot === undefined || slot.heading) ?? false)
	const firstBodyAfterHeading = row0AllHeading
		? rows.findIndex(
				(row, idx) =>
					idx > 0 && (row?.some((slot) => slot !== undefined && !slot.heading) ?? false),
			)
		: -1
	const headerEnd = row0AllHeading
		? firstBodyAfterHeading <= 0
			? 0
			: firstBodyAfterHeading - 1
		: firstHeadingIdx === -1
			? hasExplicitRows
				? 0
				: -1
			: firstHeadingIdx
	const headerIndexSet = new Set<number>()
	if (row0AllHeading && headerEnd >= 0) {
		for (let idx = 0; idx <= headerEnd; idx += 1) headerIndexSet.add(idx)
	} else if (headerEnd >= 0) {
		headerIndexSet.add(headerEnd)
	}
	return headerIndexSet
}

/**
 * Reports whether an adjacent right table cell is a standalone unit or unclosed-paren suffix for
 * the numeric left cell.
 *
 * @param leftText - Collapsed text of the numeric cell to the left
 * @param rightText - Collapsed text of the adjacent cell to the right
 * @returns True if `rightText` merges onto `leftText` as a suffix; false otherwise
 *
 * @example
 * ```ts
 * isStandaloneSuffixCell('(3,660', ')') // true
 * isStandaloneSuffixCell('38', ')') // false
 * ```
 */
export function isStandaloneSuffixCell(leftText: string, rightText: string): boolean {
	if (!/\d/.test(leftText)) return false
	if (rightText === '%' || rightText === '\u2030') return true
	return /^(?:\)|%\)|\)%)$/u.test(rightText) && leftText.includes('(') && !leftText.includes(')')
}

/**
 * Projects one HTML container — the document root or an element — from its children's
 * already-computed projections. The element mapping, and the only place that decides
 * what an HTML tag becomes in markdown.
 *
 * @remarks
 * `h1`-`h6` become headings; `p` a paragraph; `strong` / `b` and `em` / `i` emphasis;
 * `del` / `s` / `strike` struck text around inline content, and their content alone around a block;
 * `code` a code span; `pre` a code block, verbatim through a first `code` element child
 * (its `language-` class naming the language, its `data-meta` the rest of the info string) and
 * through `renderText` otherwise; `a`
 * and `img` a link and an image, each destination re-sanitized, an `a` around another `a`
 * its content alone, and an `img` that holds a size a raw tag; `br` and `hr` a hard
 * break and a thematic break; `blockquote` and `li` their block content, with bare
 * inline runs wrapped in paragraphs; `ul` / `ol` a list, ordered from the tag,
 * numbered from `start`, and loose when a paragraph of an item stands in a `p`; `th` / `td`,
 * `tr`, and `table` a GFM table whose column alignment comes from the `text-align` style or the
 * `align` attribute of each header-position cell. An `ol` that is reversed, lettered, or numbered
 * past what Markdown writes, and every member of {@link HTML_CARRIED_NAMES}, is raw HTML around its
 * Markdown content, and so is a checkbox that opens no item. Every other
 * `UNSAFE_ELEMENTS` subtree contributes nothing at all, text included. Every other
 * element unwraps to its children, so wrapper soup melts while its content keeps its
 * shape — `<div><p>a</p><p>b</p></div>` stays two paragraphs.
 *
 * Three mappings read their own node rather than only their children's projections,
 * because HTML puts the fact in a position rather than in a value: a `pre` takes its
 * body from its `code` child's raw text, and a list takes one item per `li` child — so
 * an empty `<li>` is still an item, while the whitespace between two of them is not.
 * A `tr` accepts only its own direct cells, and a table derives the first `th`-bearing
 * row from its own source structure.
 *
 * @param node - The document root or element to project
 * @param children - Its children's projections, in source order
 * @returns Its projection
 *
 * @example
 * ```ts
 * projectHTMLNode({ category: 'element', name: 'hr', attributes: [], children: [] }, []).blocks
 * // [{ element: 'rule' }]
 * ```
 */
export function projectHTMLNode(
	node: ElementNode | HTMLDocument,
	children: readonly MarkdownProjection[],
): MarkdownProjection {
	if (node.category === 'document') return mergeProjections(separateBlocks(node, children))
	const projection = projectHTMLElement(node, children)
	if (node.name === 'table' || node.name === 'th' || node.name === 'td') return projection
	const slots = collectTableSlots(node, children)
	return slots.length === 0 ? projection : { ...projection, slots }
}

/**
 * Pairs each table cell under an element with the cell that its handler gave.
 *
 * @param element - The element that holds the children
 * @param children - The projection of each child, at the same index
 * @returns Each `th` and `td` outside a nested table with its cell, in source order
 *
 * @example
 * ```ts
 * const [row] = listElements(parseDocument('<tr><td></td></tr>'))
 * const cell: MarkdownCell = { align: undefined, inlines: [{ element: 'text', value: 'a' }] }
 * row === undefined ? [] : collectTableSlots(row, [createProjection({ cells: [cell] })])
 * // [[row.children[0], cell]]
 * ```
 */
export function collectTableSlots(
	element: ElementNode,
	children: readonly MarkdownProjection[],
): ReadonlyArray<readonly [element: ElementNode, cell: MarkdownCell]> {
	return children.flatMap((child, index) => {
		const source = element.children[index]
		if (child === undefined || source?.category !== 'element') return []
		if (source.name !== 'th' && source.name !== 'td') return child.slots ?? []
		const [cell] = child.cells
		return cell === undefined ? [] : [[source, cell] as const]
	})
}

/**
 * Projects one HTML element from its children's projections, by the element mapping that
 * {@link projectHTMLNode} documents.
 *
 * @param node - The element to project
 * @param children - Its children's projections, in source order
 * @returns Its projection, without the `slots` that {@link projectHTMLNode} adds
 *
 * @example
 * ```ts
 * projectHTMLElement({ category: 'element', name: 'hr', attributes: [], children: [] }, []).blocks
 * // [{ element: 'rule' }]
 * ```
 */
export function projectHTMLElement(
	node: ElementNode,
	children: readonly MarkdownProjection[],
): MarkdownProjection {
	if (matchesHiddenElement(node)) return createProjection()
	if (matchesCheckboxElement(node))
		return createProjection({ inlines: [{ element: 'tag', value: renderStartTag(node) }] })
	if (UNSAFE_ELEMENTS.includes(node.name)) return createProjection()
	const celled = node.name === 'th' || node.name === 'td'
	const merged = mergeProjections(celled ? children : separateBlocks(node, children))
	const stacked = [merged.blocks, merged.cells, merged.rows].some((part) => part.length > 0)
	const level = /^h([1-6])$/.exec(node.name)
	if (level !== null) {
		const rank = parseInteger(level[1]) ?? 1
		// Only an underlined heading holds several lines, and Markdown underlines levels 1 and 2.
		return createProjection({
			blocks: [
				{
					element: 'heading',
					level: rank,
					children: normalizeBlockInlines(projectionToInlines(merged), rank < 3),
				},
			],
			text: merged.text,
		})
	}
	if (HTML_CARRIED_NAMES.includes(node.name)) {
		const held = projectionToBlocks(merged)
		const [only] = held
		// Content that stood behind a wrapper can close these elements on a page.
		const closable =
			Object.hasOwn(IMPLIED_CLOSERS, node.name) || HTML_BLOCKLESS_PATTERN.test(node.name)
		const lone =
			stacked && held.length < 2 && only?.element === 'html' && HTML_VOID_PATTERN.test(only.value)
		if (HTML_BLOCK_NAMES.includes(node.name) || (stacked && held.length > 0 && !lone)) {
			const holder = node.name === 'details' || node.name === 'dl' || node.name === 'figure'
			const blocks = projectHTMLBlock(node, held, !stacked && !holder)
			return createProjection({
				blocks: closable && !collectMarkup(blocks)[0].has(0) ? held : blocks,
				text: merged.text,
			})
		}
		const run: readonly InlineNode[] = lone
			? [{ element: 'tag', value: only.value }]
			: stacked
				? []
				: merged.inlines
		const inlines: readonly InlineNode[] = [
			{ element: 'tag', value: renderStartTag(node) },
			...run,
			{ element: 'tag', value: `</${node.name}>` },
		]
		const empty = run.every(
			(child) =>
				child.element === 'break' ||
				(child.element === 'text' && isEmptyString(collapseSpaceWithinLines(child.value).trim())),
		)
		return createProjection({
			inlines: empty || (closable && !collectMarkup(inlines)[0].has(0)) ? run : inlines,
			text: merged.text,
		})
	}
	switch (node.name) {
		case 'p': {
			const blocks = projectionToBlocks(merged)
			const [only] = blocks
			// A lone tag opens a raw HTML block, which writes no `p` of its own.
			return createProjection({
				blocks:
					!stacked && only?.element === 'html'
						? [{ element: 'html', value: `<p>${only.value}</p>` }]
						: blocks,
				text: merged.text,
				...pickDefined({
					spaced: blocks.some(({ element }) => element === 'paragraph') || undefined,
				}),
			})
		}
		case 'li':
			return createProjection({
				...merged,
				blocks: projectionToBlocks(merged),
				cells: [],
				rows: [],
			})
		case 'blockquote':
			return createProjection({
				blocks: [{ element: 'blockquote', children: projectionToBlocks(merged) }],
				text: merged.text,
			})
		case 'hr':
			return createProjection({
				blocks: [{ element: 'rule' }],
				text: '',
			})
		case 'br':
			return createProjection({ inlines: [{ element: 'break' }], text: '\n' })
		case 'strong':
		case 'b':
		case 'em':
		case 'i':
		case 'del':
		case 's':
		case 'strike': {
			const struck = node.name === 'del' || node.name === 's' || node.name === 'strike'
			// Struck text is inline, so a struck block keeps its shape and loses the strike.
			if (struck && stacked) return merged
			const content = projectionToInlines(merged)
			const inner = trimInlines(normalizeInlines(content, true))
			if (!isNonEmptyArray(inner)) return createProjection({ inlines: content, text: merged.text })
			// Markdown refuses emphasis padded with whitespace (`* x *` is literal), so the
			// padding moves outside the marker rather than being lost with the word boundary.
			const first = content[0]
			const last = content[content.length - 1]
			const inlines: InlineNode[] = []
			if (first?.element === 'text' && /^[\t\n\f\r ]/.test(first.value))
				inlines.push({ element: 'text', value: ' ' })
			inlines.push(
				struck
					? {
							element: 'strike',
							// The tildes of a strike directly inside another would join into one run.
							children: mergeCodeAndStrike(
								inner.flatMap((child) => (child.element === 'strike' ? child.children : [child])),
							),
						}
					: {
							element: 'emphasis',
							strong: node.name === 'strong' || node.name === 'b',
							children: inner,
						},
			)
			if (last?.element === 'text' && /[\t\n\f\r ]$/.test(last.value))
				inlines.push({ element: 'text', value: ' ' })
			return createProjection({ inlines, text: merged.text })
		}
		case 'code': {
			const value = merged.text
				.replace(/\r\n?/g, '\n')
				.replace(/[\t\n\f ]+/g, (run) => (run.includes('\n') ? ' ' : run))
			return createProjection({
				inlines: isEmptyString(value) ? [] : [{ element: 'code', value }],
				text: merged.text,
			})
		}
		case 'pre': {
			const position = node.children
				.entries()
				.find(([, child]) => child?.category === 'element')?.[0]
			const source = position === undefined ? undefined : node.children[position]
			const projected = position === undefined ? undefined : children[position]
			if (source?.category === 'element' && source.name === 'code' && projected !== undefined) {
				const lang = (findAttribute(source, 'class') ?? '')
					.split(/[\t\n\f\r ]+/)
					.find((token) => token.startsWith('language-') && token.length > 9)
					?.slice(9)
				const meta = (findAttribute(source, 'data-meta') ?? '').replace(
					/^[\t\n\f\r ]+|(?<![\t\n\f\r ])[\t\n\f\r ]+$/g,
					'',
				)
				const code = projected.text.replace(/\r\n?/g, '\n')
				// An info string without a language has no place for the rest of it.
				const tag = renderStartTag({ ...source, attributes: [{ name: 'data-meta', value: meta }] })
				return createProjection({
					blocks: [
						lang === undefined && meta !== ''
							? { element: 'html', value: `<pre>${tag}${encodeText(code)}</code></pre>` }
							: {
									element: 'fence',
									...pickDefined({ lang }),
									...(meta === '' ? {} : { meta }),
									code,
								},
					],
					text: merged.text,
				})
			}
			return createProjection({
				blocks: [{ element: 'fence', code: renderText(node).replace(/\r\n?/g, '\n') }],
				text: merged.text,
			})
		}
		case 'a': {
			const title = findAttribute(node, 'title')
			const inlines = projectionToInlines(merged)
			// A link holds no other link.
			if (
				inlines.some((child) => walkMarkdownNodes(child).some(({ element }) => element === 'link'))
			)
				return createProjection({ inlines, text: merged.text })
			return createProjection({
				inlines: [
					{
						element: 'link',
						href: sanitizeURL(
							(findAttribute(node, 'href') ?? '')
								.replace(/^[\t\n\f\r ]+|(?<![\t\n\f\r ])[\t\n\f\r ]+$/g, '')
								.replaceAll(' ', '%20'),
							SAFE_URL_SCHEMES,
						),
						...(isNonEmptyString(title) ? { title } : {}),
						children: normalizeInlines(inlines, true),
					},
				],
				text: merged.text,
			})
		}
		case 'img': {
			// Raw HTML is the one way to write the size of an image.
			if (['width', 'height'].some((name) => isNonEmptyString(findAttribute(node, name))))
				return createProjection({ inlines: [{ element: 'tag', value: renderStartTag(node) }] })
			const title = findAttribute(node, 'title')
			const alt = trimInlines([
				{ element: 'text', value: collapseSpaceWithinLines(findAttribute(node, 'alt') ?? '') },
			])
			return createProjection({
				inlines: [
					{
						element: 'image',
						src: sanitizeURL(
							(findAttribute(node, 'src') ?? '')
								.replace(/^[\t\n\f\r ]+|(?<![\t\n\f\r ])[\t\n\f\r ]+$/g, '')
								.replaceAll(' ', '%20'),
							SAFE_URL_SCHEMES,
						),
						...(isNonEmptyString(title) ? { title } : {}),
						children: alt,
					},
				],
				text: '',
			})
		}
		case 'th':
		case 'td': {
			// html's set is the gate; the union is the bridge — an alignment markdown has no
			// delimiter for stays absent rather than becoming a decorative label.
			const style = /^(?:.*;)?\s*text-align\s*:\s*([a-z]+)/is.exec(
				findAttribute(node, 'style') ?? '',
			)
			const declared = (style?.[1] ?? findAttribute(node, 'align') ?? '').trim().toLowerCase()
			const align =
				TABLE_ALIGNMENTS.includes(declared) &&
				(declared === 'left' || declared === 'right' || declared === 'center')
					? declared
					: undefined
			return createProjection({
				text: merged.text,
				cells: [
					{
						align,
						inlines: trimInlines(normalizeInlines(projectionToInlines(merged), true)),
					},
				],
			})
		}
		case 'tr': {
			const cells: MarkdownCell[] = []
			for (const [index, child] of children.entries()) {
				const source = node.children[index]
				if (
					source?.category !== 'element' ||
					(source.name !== 'th' && source.name !== 'td') ||
					child === undefined
				) {
					continue
				}
				for (const cell of child.cells) if (cell !== undefined) cells.push(cell)
			}
			return createProjection({ text: merged.text, rows: [cells] })
		}
		case 'ul':
		case 'ol': {
			const ordered = node.name === 'ol'
			const declared = parseInteger(findAttribute(node, 'start'))
			// Markdown writes an ordinal of 1 to 9 digits.
			const writable = declared === undefined || (declared >= 0 && declared <= 999_999_999)
			const elements = node.children.map((child) =>
				child?.category === 'element' && child.name === 'li' ? child : undefined,
			)
			const stated =
				ordered &&
				(!writable ||
					findAttribute(node, 'reversed') !== undefined ||
					/^[aAiI]$/.test(findAttribute(node, 'type') ?? '') ||
					elements.some(
						(item) =>
							item !== undefined && parseInteger(findAttribute(item, 'value')) !== undefined,
					))
			const contents: Array<readonly BlockNode[]> = []
			const items: ListItemNode[] = []
			for (const [index, child] of children.entries()) {
				if (child === undefined) continue
				const source = elements[index]
				const blocks = projectionToBlocks(child)
				if (source === undefined && !isNonEmptyArray(blocks)) continue
				if (stated) {
					contents.push(
						source === undefined ? blocks : projectHTMLBlock(source, blocks, child.spaced !== true),
					)
					continue
				}
				const box = extractCheckbox(blocks)
				const item: ListItemNode | undefined =
					box === undefined ? undefined : { element: 'entry', checked: box[0], children: box[1] }
				items.push(
					item !== undefined && matchesTaskItem(item)
						? item
						: { element: 'entry', children: blocks },
				)
			}
			if (stated)
				return createProjection({
					blocks: projectHTMLBlock(node, mergeVoidTagBlocks(contents.flat()), false),
					text: merged.text,
				})
			if (!isNonEmptyArray(items)) return createProjection({ text: merged.text })
			// One item of one block has no place for the blank line that makes a list loose.
			const gapped = items.length > 1 || items.some((item) => item.children.length > 1)
			const spaced = gapped && children.some((child) => child?.spaced === true)
			const entries = spaced ? items : tightenItems(items)
			const loose = spaced || entries.some(matchesLooseItem)
			return createProjection({
				blocks: [
					{
						element: 'list',
						ordered,
						start: ordered && declared !== undefined ? declared : 1,
						...(loose ? { loose } : {}),
						items: entries,
					},
				],
				text: merged.text,
			})
		}
		case 'caption':
			return createProjection({
				blocks: projectionToBlocks(merged),
				text: merged.text,
			})
		case 'table': {
			const [heads, ...rows] = merged.rows.map((row) =>
				row.map((cell) => ({ ...cell, inlines: normalizeInlines(cell.inlines, false) })),
			)
			// A table of the shape that Markdown writes holds no layout to interpret.
			if (heads !== undefined && matchesPlainTable(node))
				return createProjection({
					blocks: [
						{
							element: 'table',
							header: heads.map((cell) => cell.inlines),
							rows: rows.map((row) => row.map((cell) => cell.inlines)),
							align: heads.map((cell) => cell.align ?? null),
						},
					],
					text: merged.text,
				})
			const captionBlocks: BlockNode[] = []
			for (const [index, child] of node.children.entries()) {
				if (child?.category === 'element' && lowercaseASCII(child.name) === 'caption') {
					const projected = children[index]
					if (projected !== undefined) {
						for (const block of projected.blocks) {
							if (block !== undefined) captionBlocks.push(block)
						}
					}
				}
			}
			const grid = extractHTMLTableGrid(node)
			if (grid.columns === 0) {
				return createProjection({
					blocks: projectionToBlocks(merged),
					text: merged.text,
				})
			}
			const firstDirectCellIdx = node.children.findIndex(
				(child) =>
					child?.category === 'element' &&
					(lowercaseASCII(child.name) === 'td' || lowercaseASCII(child.name) === 'th'),
			)
			const firstRowContainerIdx = node.children.findIndex((child) => {
				if (child?.category !== 'element') return false
				const n = lowercaseASCII(child.name)
				return n === 'tr' || n === 'thead' || n === 'tbody' || n === 'tfoot'
			})
			const hasDirectBeforeRows =
				firstDirectCellIdx >= 0 &&
				firstRowContainerIdx >= 0 &&
				firstDirectCellIdx < firstRowContainerIdx
			const hasExplicitRows = isNonEmptyArray(merged.rows)
			const lastGridRow =
				hasDirectBeforeRows && grid.rows.length > 1 ? grid.rows[grid.rows.length - 1] : undefined
			const rawGridRows: ReadonlyArray<ReadonlyArray<HTMLTableGridCell | undefined>> =
				lastGridRow !== undefined ? [lastGridRow, ...grid.rows.slice(0, -1)] : grid.rows
			const slots = new Map(collectTableSlots(node, children))
			const cellCache = new Map<ElementNode, MarkdownCell>()
			const handlers: {
				readonly document: typeof projectHTMLNode
				readonly element: typeof projectHTMLNode
				readonly text: typeof projectHTMLLeaf
				readonly comment: typeof projectHTMLLeaf
				readonly doctype: typeof projectHTMLLeaf
			} = {
				document: projectHTMLNode,
				element: projectHTMLNode,
				text: projectHTMLLeaf,
				comment: projectHTMLLeaf,
				doctype: projectHTMLLeaf,
			}
			for (const gridRow of rawGridRows) {
				if (gridRow === undefined) continue
				for (const slot of gridRow) {
					if (slot === undefined || cellCache.has(slot.node)) continue
					// A caller's own handler can leave the slots out.
					const cell =
						slots.get(slot.node) ?? foldHTMLNode<MarkdownProjection>(slot.node, handlers).cells[0]
					cellCache.set(slot.node, {
						align: cell?.align,
						inlines: normalizeInlines(cell?.inlines ?? [], false),
					})
				}
			}
			const firstNonEmptyRow = rawGridRows.findIndex(
				(gridRow) => !isGridRowBlank(gridRow, cellCache),
			)
			const trimmedGridRows =
				firstNonEmptyRow > 0 ? rawGridRows.slice(firstNonEmptyRow) : rawGridRows
			const initialHeadingIdx = hasExplicitRows
				? trimmedGridRows.findIndex((row) => row?.some((slot) => slot?.heading === true) ?? false)
				: -1
			const bannerRelIdx =
				initialHeadingIdx === -1 &&
				hasExplicitRows &&
				trimmedGridRows.length >= 4 &&
				isLeadingParentheticalBannerRow(trimmedGridRows[0], cellCache, grid.columns) &&
				isGridRowBlank(trimmedGridRows[1], cellCache)
					? trimmedGridRows
							.slice(2, Math.min(5, trimmedGridRows.length))
							.findIndex((row) => !isGridRowBlank(row, cellCache))
					: -1
			const bannerCandidateIdx = bannerRelIdx >= 0 ? bannerRelIdx + 2 : -1
			const bannerCandidate =
				bannerCandidateIdx >= 2 ? trimmedGridRows[bannerCandidateIdx] : undefined
			const bannerDistinctDataCells =
				bannerCandidate === undefined
					? 0
					: new Set(
							bannerCandidate
								.slice(1)
								.filter((slot) => extractGridCellText(slot, cellCache) !== '')
								.map((slot) => slot?.node),
						).size
			const bannerPromoteIndex =
				bannerCandidateIdx >= 2 &&
				bannerDistinctDataCells >= 2 &&
				trimmedGridRows.slice(bannerCandidateIdx + 1).some((row) => !isGridRowBlank(row, cellCache))
					? bannerCandidateIdx
					: -1
			const effectiveGridRows =
				bannerPromoteIndex >= 2 ? trimmedGridRows.slice(bannerPromoteIndex) : trimmedGridRows
			if (bannerPromoteIndex >= 2) {
				const bannerSlot = trimmedGridRows[0]?.[0]
				const bannerCell = bannerSlot === undefined ? undefined : cellCache.get(bannerSlot.node)
				const bannerInlines = trimInlines(
					normalizeInlines(coalesceText([...(bannerCell?.inlines ?? [])]), false),
				)
				if (bannerInlines.length > 0) {
					captionBlocks.push({ element: 'paragraph', children: bannerInlines })
				}
			}
			const headerIndexSet = new Set<number>(
				computeTableHeaderIndices(effectiveGridRows, hasExplicitRows),
			)
			const skippedBannerSpacers = new Set<number>()
			if (
				headerIndexSet.size === 1 &&
				headerIndexSet.has(0) &&
				hasExplicitRows &&
				effectiveGridRows.length >= 3
			) {
				const r0 = effectiveGridRows[0]
				const r0Col0Text = extractGridCellText(r0?.[0], cellCache)
				const r0HasSpannedBanner =
					r0?.some(
						(slot) =>
							slot !== undefined && slot.colspan > 1 && extractGridCellText(slot, cellCache) !== '',
					) ?? false
				if (r0Col0Text === '' && r0HasSpannedBanner) {
					const maxTierIdx = Math.min(3, effectiveGridRows.length - 1)
					for (let idx = 1; idx <= maxTierIdx; idx += 1) {
						const rNext = effectiveGridRows[idx]
						if (isGridRowBlank(rNext, cellCache)) continue
						const rNextCol0Text = extractGridCellText(rNext?.[0], cellCache)
						const bodyHasCol0Content = effectiveGridRows
							.slice(idx + 1)
							.some((row) => extractGridCellText(row?.[0], cellCache) !== '')
						if (rNextCol0Text === '' && bodyHasCol0Content) {
							headerIndexSet.add(idx)
							for (const [spacerIdx] of effectiveGridRows.entries()) {
								if (spacerIdx >= 1 && spacerIdx < idx) skippedBannerSpacers.add(spacerIdx)
							}
						}
						break
					}
				}
			}
			const headerRowIndices = Array.from(headerIndexSet).sort((a, b) => a - b)
			const headerColBound = { max: -1 }
			for (const rIdx of headerRowIndices) {
				const hRow = effectiveGridRows[rIdx]
				if (hRow === undefined) continue
				for (let col = hRow.length - 1; col >= 0; col -= 1) {
					if (hRow[col] !== undefined) {
						headerColBound.max = Math.max(headerColBound.max, col)
						break
					}
				}
			}
			const columnCount =
				headerIndexSet.size > 0 && headerColBound.max >= 0 ? headerColBound.max + 1 : grid.columns
			const rawHeader: Array<readonly InlineNode[]> = []
			const rawAlign: Array<TableAlign | null> = []
			for (let column = 0; column < columnCount; column += 1) {
				if (headerRowIndices.length === 0) {
					rawHeader.push([])
					rawAlign.push(null)
					continue
				}
				if (headerRowIndices.length === 1) {
					const onlyRow = effectiveGridRows[headerRowIndices[0] ?? 0]
					const slot = onlyRow?.[column]
					const cell = slot === undefined ? undefined : cellCache.get(slot.node)
					rawHeader.push(cell?.inlines ?? [])
					rawAlign.push(cell?.align ?? null)
					continue
				}
				const seenHeaderNodes = new Set<ElementNode>()
				const columnParts: InlineNode[] = []
				const columnAligns: TableAlign[] = []
				for (const rIdx of headerRowIndices) {
					const slot = effectiveGridRows[rIdx]?.[column]
					if (slot === undefined || seenHeaderNodes.has(slot.node)) continue
					seenHeaderNodes.add(slot.node)
					const cell = cellCache.get(slot.node)
					if (cell === undefined) continue
					if (cell.align !== undefined) columnAligns.push(cell.align)
					if (cell.inlines.length === 0) continue
					if (columnParts.length > 0) columnParts.push({ element: 'text', value: ' ' })
					for (const inline of cell.inlines) columnParts.push(inline)
				}
				rawHeader.push(trimInlines(normalizeInlines(coalesceText(columnParts), false)))
				rawAlign.push(columnAligns[0] ?? null)
			}
			const rawBody: Array<Array<readonly InlineNode[]>> = []
			for (const [rIdx, gridRow] of effectiveGridRows.entries()) {
				if (gridRow === undefined || headerIndexSet.has(rIdx) || skippedBannerSpacers.has(rIdx)) {
					continue
				}
				const cells: Array<readonly InlineNode[]> = []
				for (let column = 0; column < columnCount; column += 1) {
					const slot = gridRow[column]
					if (slot === undefined) {
						cells.push([])
						continue
					}
					const cell = cellCache.get(slot.node)
					if (cell === undefined) {
						cells.push([])
						continue
					}
					if (slot.origin) {
						cells.push(cell.inlines)
						continue
					}
					if (column > 0 && gridRow[column - 1]?.node === slot.node) {
						cells.push([])
						continue
					}
					const text = collapseSpace(cell.inlines.map(flattenVisibleText).join(''))
					cells.push(/\d/.test(text) ? [] : cell.inlines)
				}
				rawBody.push(cells)
			}
			const prunedCols: number[] = []
			if (rawBody.length > 0 && columnCount > 0) {
				const hasBodyContent = Array.from({ length: columnCount }, (_, col) =>
					rawBody.some(
						(row) => collapseSpace((row[col] ?? []).map(flattenVisibleText).join('')) !== '',
					),
				)
				for (let col = 0; col < columnCount; col += 1) {
					if (hasBodyContent[col] === true) {
						prunedCols.push(col)
						continue
					}
					const hText = collapseSpace((rawHeader[col] ?? []).map(flattenVisibleText).join(''))
					if (hText === '') continue
					const isRedundantSpannedHeader = headerRowIndices.every((rIdx) => {
						const hNode = effectiveGridRows[rIdx]?.[col]?.node
						if (hNode === undefined) return true
						for (let other = 0; other < columnCount; other += 1) {
							if (other === col) continue
							const otherNode = effectiveGridRows[rIdx]?.[other]?.node
							if (
								otherNode === hNode &&
								(hasBodyContent[other] === true || prunedCols.includes(other))
							) {
								return true
							}
						}
						return false
					})
					if (!isRedundantSpannedHeader) {
						prunedCols.push(col)
					}
				}
			}
			const effectiveCols =
				prunedCols.length > 0 ? prunedCols : Array.from({ length: columnCount }, (_, col) => col)
			const activeHeader = effectiveCols.map((col) => rawHeader[col] ?? [])
			const activeAlign = effectiveCols.map((col) => rawAlign[col] ?? null)
			const activeBody = rawBody.map((row) => effectiveCols.map((col) => row[col] ?? []))
			const absorbedCurrencyColumns = new Set<number>()
			if (activeBody.length > 0 && activeHeader.length >= 2) {
				for (let col = 0; col < activeHeader.length - 1; col += 1) {
					if (absorbedCurrencyColumns.has(col)) continue
					const leftHeader = collapseSpace(
						(activeHeader[col] ?? []).map(flattenVisibleText).join(''),
					)
					const rightHeader = collapseSpace(
						(activeHeader[col + 1] ?? []).map(flattenVisibleText).join(''),
					)
					if (leftHeader !== '' && leftHeader !== rightHeader && rightHeader !== '') continue
					const sawCurrencyWithNumber = activeBody.some((row) => {
						const leftText = collapseSpace((row[col] ?? []).map(flattenVisibleText).join(''))
						const rightText = collapseSpace((row[col + 1] ?? []).map(flattenVisibleText).join(''))
						return /^[$€£¥]$/.test(leftText) && /^[\d(+-]/.test(rightText)
					})
					const allRowsValidForPrefixMerge = activeBody.every((row) => {
						const leftText = collapseSpace((row[col] ?? []).map(flattenVisibleText).join(''))
						const rightText = collapseSpace((row[col + 1] ?? []).map(flattenVisibleText).join(''))
						return leftText === '' || /^[$€£¥]$/.test(leftText) || rightText === ''
					})
					if (!sawCurrencyWithNumber || !allRowsValidForPrefixMerge) continue
					absorbedCurrencyColumns.add(col)
					if (rightHeader === '' && leftHeader !== '') {
						activeHeader[col + 1] = activeHeader[col] ?? []
					}
					for (const row of activeBody) {
						const leftInlines = row[col] ?? []
						const rightInlines = row[col + 1] ?? []
						const leftText = collapseSpace(leftInlines.map(flattenVisibleText).join(''))
						if (/^[$€£¥]$/.test(leftText) && rightInlines.length > 0) {
							row[col + 1] = coalesceText([{ element: 'text', value: leftText }, ...rightInlines])
						} else if (leftInlines.length > 0 && rightInlines.length === 0) {
							row[col + 1] = leftInlines
						}
					}
				}
			}
			const afterCurrencyCols = Array.from({ length: activeHeader.length }, (_, col) => col).filter(
				(col) => !absorbedCurrencyColumns.has(col),
			)
			const remHeader = afterCurrencyCols.map((col) => activeHeader[col] ?? [])
			const remAlign = afterCurrencyCols.map((col) => activeAlign[col] ?? null)
			const remBody = activeBody.map((row) => afterCurrencyCols.map((col) => row[col] ?? []))
			const absorbedSuffixColumns = new Set<number>()
			if (remBody.length > 0 && remHeader.length >= 2) {
				for (let col = 0; col < remHeader.length - 1; col += 1) {
					if (absorbedSuffixColumns.has(col)) continue
					const leftHeader = collapseSpace((remHeader[col] ?? []).map(flattenVisibleText).join(''))
					const rightHeader = collapseSpace(
						(remHeader[col + 1] ?? []).map(flattenVisibleText).join(''),
					)
					if (rightHeader !== '' && leftHeader !== rightHeader) continue
					const allRightSuffixOrBlank = remBody.every((row) => {
						const leftText = collapseSpace((row[col] ?? []).map(flattenVisibleText).join(''))
						const rightText = collapseSpace((row[col + 1] ?? []).map(flattenVisibleText).join(''))
						return rightText === '' || isStandaloneSuffixCell(leftText, rightText)
					})
					const sawSuffixWithDigit = remBody.some((row) => {
						const leftText = collapseSpace((row[col] ?? []).map(flattenVisibleText).join(''))
						const rightText = collapseSpace((row[col + 1] ?? []).map(flattenVisibleText).join(''))
						return isStandaloneSuffixCell(leftText, rightText)
					})
					if (!allRightSuffixOrBlank || !sawSuffixWithDigit) continue
					absorbedSuffixColumns.add(col + 1)
					for (const row of remBody) {
						const leftInlines = row[col] ?? []
						const rightInlines = row[col + 1] ?? []
						const leftText = collapseSpace(leftInlines.map(flattenVisibleText).join(''))
						const rightText = collapseSpace(rightInlines.map(flattenVisibleText).join(''))
						if (isStandaloneSuffixCell(leftText, rightText)) {
							row[col] = coalesceText([...leftInlines, { element: 'text', value: rightText }])
						}
					}
				}
			}
			const finalCols = Array.from({ length: remHeader.length }, (_, col) => col).filter(
				(col) => !absorbedSuffixColumns.has(col),
			)
			const header = finalCols.map((col) => remHeader[col] ?? [])
			const align = finalCols.map((col) => remAlign[col] ?? null)
			const body = remBody.map((row) => finalCols.map((col) => row[col] ?? []))
			return createProjection({
				blocks: [...captionBlocks, { element: 'table', header, rows: body, align }],
				text: merged.text,
			})
		}
	}
	return merged
}

/**
 * Projects an `@orkestrel/html` {@link HTMLNode} into a {@link MarkdownDocument} — the
 * HTML→markdown direction, and the inverse of {@link markdownToHTML}.
 *
 * @remarks
 * **Engine.** One total handler table — {@link projectHTMLNode} for the containers,
 * {@link projectHTMLLeaf} for the leaves — folded by `@orkestrel/html`'s own `foldNode`, so
 * depth capping, cycle safety, and bottom-up ordering are inherited rather than
 * rebuilt. Total: untrusted, cyclic, and pathologically deep input degrades instead of
 * throwing.
 *
 * **Composed depth.** Both packages cap recursion at {@link MARKDOWN_MAX_DEPTH}, and html's cap is reached
 * first: a document nested past it projects to a chain bounded by that cap, with the
 * deeper content truncated before markdown ever sees it. Because the projected chain
 * can be a level or two deeper than {@link MARKDOWN_MAX_DEPTH}, the serializer's own cap can
 * then truncate again — so the anchor law that follows is a law within the depth budget, and
 * beyond it only totality is promised.
 *
 * **Safety.** Every `href` and `src` is re-sanitized through
 * `sanitizeURL(value, SAFE_URL_SCHEMES)` whether or not the AST was ever sanitized,
 * because a hand-built one never was. A refused destination empties to `''` and the
 * link or image is kept — `[text]()` — because a bad URL is no reason to lose the words
 * around it. An `UNSAFE_ELEMENTS` subtree contributes nothing at all, text included, so
 * a `script` body can never resurface as prose.
 *
 * **The anchor law.** HTML→markdown is lossy, so the fixpoint that matters is the
 * projected AST, not the input bytes:
 * `parseMarkdown(renderMarkdown(htmlToMarkdown(x)))` deep-equals `htmlToMarkdown(x)`.
 * The projection therefore emits canonical markdown shapes rather than literal
 * translations — whitespace collapsed, edges trimmed, a blank paragraph dropped, a hard
 * break only where a line can end — because a shape markdown cannot write back is a
 * shape this projection has no business producing.
 *
 * @param node - The HTML document or bare node to project
 * @returns The projected markdown document
 *
 * @example
 * ```ts
 * import { parseDocument } from '@orkestrel/html'
 *
 * htmlToMarkdown(parseDocument('<h1>Title</h1>'))
 * // { element: 'document', children: [{ element: 'heading', level: 1, children: [...] }] }
 * ```
 */
export function htmlToMarkdown(node: HTMLNode): MarkdownDocument {
	return {
		element: 'document',
		children: projectionToBlocks(
			foldHTMLNode<MarkdownProjection>(node, {
				document: projectHTMLNode,
				element: projectHTMLNode,
				text: projectHTMLLeaf,
				comment: projectHTMLLeaf,
				doctype: projectHTMLLeaf,
			}),
		),
	}
}

/**
 * Walks a {@link MarkdownNode} depth-first, pre-order, root-inclusive — yields
 * the node itself, then recurses into its children (block children, list items,
 * image/link inline children, table header/row cells' inline nodes) in walk order.
 *
 * @remarks
 * Total: never throws, at any depth. A node that contains itself is yielded again where it
 * recurs, without its children.
 *
 * @param node - The AST node to walk (a full document, or any sub-node)
 * @returns A generator yielding every visited node, pre-order
 *
 * @example
 * ```ts
 * const doc = { element: 'document', children: [{ element: 'rule' }] } as const
 * [...walkMarkdownNodes(doc)].map((node) => node.element) // ['document', 'rule']
 * ```
 */
export function* walkMarkdownNodes(node: MarkdownNode): Generator<MarkdownNode> {
	const stack: Array<{ readonly node: MarkdownNode; readonly expanded: boolean }> = [
		{ node, expanded: false },
	]
	const path = new Set<MarkdownNode>()
	while (stack.length > 0) {
		const frame = stack.pop()
		if (frame === undefined) continue
		if (frame.expanded) {
			path.delete(frame.node)
			continue
		}
		yield frame.node
		if (path.has(frame.node)) continue
		const children = listChildren(frame.node)
		if (children.length === 0) continue
		path.add(frame.node)
		stack.push({ node: frame.node, expanded: true })
		for (let index = children.length - 1; index >= 0; index -= 1) {
			const child = children[index]
			if (child !== undefined) stack.push({ node: child, expanded: false })
		}
	}
}

/**
 * Folds a {@link MarkdownNode} into a `T` through a total catamorphism — children are
 * folded first (post-order), then the node's own {@link MarkdownHandler} is invoked
 * with the already-folded children.
 *
 * @remarks
 * **Table contract.** A {@link TableNode} has no single `children` array — its cells
 * live in `header` (one inline-node list per column) and `rows` (a list of such
 * rows). The `table` handler receives one folded `T` per inline node, flattened in
 * walk order across all cells — every header cell's inline nodes (column order), then
 * every body row's cells' inline nodes (row order, then column order) — and reads
 * `node.header[c].length` / `node.rows[r][c].length` off the table node itself to
 * recover cell boundaries within the flat list.
 *
 * Total: never throws, at any depth. Where a node that contains itself recurs, its handler
 * is invoked with an empty children list.
 *
 * @param node - The AST node to fold
 * @param handlers - The total {@link MarkdownHandlerMap} table, one handler per element
 * @returns The folded `T`
 *
 * @example
 * ```ts
 * const countHandlers: MarkdownHandlerMap<number> = {
 *   document: (_, children) => children.reduce((a, b) => a + b, 1),
 *   // ...one handler per element, each summing its folded children
 * }
 * foldMarkdownTree(document, countHandlers) // total node count
 * ```
 */
export function foldMarkdownTree<T>(node: MarkdownNode, handlers: MarkdownHandlerMap<T>): T {
	const stack: Array<{
		readonly node: MarkdownNode
		readonly expanded: boolean
		readonly count: number
	}> = [{ node, expanded: false, count: 0 }]
	const path = new Set<MarkdownNode>()
	const values: T[] = []
	while (stack.length > 0) {
		const frame = stack.pop()
		if (frame === undefined) continue
		if (!frame.expanded) {
			const children = path.has(frame.node) ? [] : listChildren(frame.node)
			if (children.length > 0) path.add(frame.node)
			stack.push({ node: frame.node, expanded: true, count: children.length })
			for (let index = children.length - 1; index >= 0; index -= 1) {
				const child = children[index]
				if (child !== undefined) stack.push({ node: child, expanded: false, count: 0 })
			}
			continue
		}
		if (frame.count > 0) path.delete(frame.node)
		const children =
			frame.count === 0 ? [] : values.splice(values.length - frame.count, frame.count)
		const value = foldMarkdownNode(frame.node, handlers, children)
		if (stack.length === 0) return value
		values.push(value)
	}
	return foldMarkdownNode(node, handlers, [])
}

/**
 * Dispatches one markdown node and its folded children to the matching handler.
 *
 * @example
 * ```ts
 * foldMarkdownNode({ element: 'text', value: 'hi' }, countHandlers, []) // 1
 * ```
 */
export function foldMarkdownNode<T>(
	node: MarkdownNode,
	handlers: MarkdownHandlerMap<T>,
	children: readonly T[],
): T {
	switch (node.element) {
		case 'definition':
			return handlers.definition(node, children)
		case 'html':
			return handlers.html(node, children)
		case 'tag':
			return handlers.tag(node, children)
		case 'document':
			return handlers.document(node, children)
		case 'heading':
			return handlers.heading(node, children)
		case 'paragraph':
			return handlers.paragraph(node, children)
		case 'rule':
			return handlers.rule(node, children)
		case 'blockquote':
			return handlers.blockquote(node, children)
		case 'fence':
			return handlers.fence(node, children)
		case 'list':
			return handlers.list(node, children)
		case 'entry':
			return handlers.entry(node, children)
		case 'table':
			return handlers.table(node, children)
		case 'text':
			return handlers.text(node, children)
		case 'emphasis':
			return handlers.emphasis(node, children)
		case 'strike':
			return handlers.strike(node, children)
		case 'code':
			return handlers.code(node, children)
		case 'break':
			return handlers.break(node, children)
		case 'link':
			return handlers.link(node, children)
		case 'image':
			return handlers.image(node, children)
	}
}

/**
 * Rewrites a {@link MarkdownDocument} bottom-up (copy-on-write) — each node's children
 * are rewritten first (post-order), then `rewrite` is applied to the node itself; the
 * document root is never passed to `rewrite` (the `element: 'document'` invariant
 * always holds). A table's inline cells and a list's items are rewritten too.
 *
 * @remarks
 * Never mutates `document`. An unchanged subtree keeps its input identity. A parent
 * is rebuilt only when an accepted child changes, and the returned derivation map
 * associates each rebuilt output with its input node. When `rewrite` returns a node
 * whose `element` does not fit the slot it was called for (a block slot handed a
 * non-{@link BlockNode}, an inline slot handed a non-{@link InlineNode}, a list-item
 * slot handed a non-`entry`), the ill-fitting result is discarded and the accepted
 * input child is reused — `rewriteMarkdownDocument` stays total and never produces a
 * structurally invalid document.
 *
 * Descent is capped at {@link MARKDOWN_MAX_DEPTH}, a bound {@link walkMarkdownNodes} and
 * {@link foldMarkdownTree} do not have: at `depth >= MARKDOWN_MAX_DEPTH` the subtree is passed through
 * unchanged (by reference, not rebuilt, and `rewrite` is not invoked on it) instead of
 * recursing further, so a pathologically deep adopted document cannot exhaust the
 * call stack. {@link MarkdownInterface.map} inherits this cap because it delegates here.
 *
 * @param document - The document AST to rewrite
 * @param rewrite - The bottom-up {@link MarkdownRewriteHandler}
 * @returns The rewritten document and its output-to-input derivations
 *
 * @example
 * ```ts
 * const [rewritten, derivations] = rewriteMarkdownDocument(document, (node) =>
 *   node.element === 'text' ? { element: 'text', value: node.value.toUpperCase() } : node,
 * )
 * ```
 */
export function rewriteMarkdownDocument(
	document: MarkdownDocument,
	rewrite: MarkdownRewriteHandler,
): MarkdownDerivation<MarkdownDocument> {
	const stack: Array<{
		readonly node: MarkdownNode
		readonly depth: number
		readonly expanded: boolean
		readonly count: number
	}> = [{ node: document, depth: -1, expanded: false, count: 0 }]
	const values: MarkdownNode[] = []
	const derivations: Array<readonly [MarkdownNode, MarkdownNode, boolean]> = []
	while (stack.length > 0) {
		const frame = stack.pop()
		if (frame === undefined) continue
		const current = frame.node
		if (!frame.expanded) {
			if (current.element !== 'document' && frame.depth >= MARKDOWN_MAX_DEPTH) {
				values.push(current)
				continue
			}
			const children: MarkdownNode[] = []
			switch (current.element) {
				case 'document':
				case 'heading':
				case 'paragraph':
				case 'blockquote':
				case 'entry':
				case 'emphasis':
				case 'strike':
				case 'link':
				case 'image':
					for (const child of current.children) if (child !== undefined) children.push(child)
					break
				case 'list':
					for (const child of current.items) if (child !== undefined) children.push(child)
					break
				case 'table':
					for (const cell of current.header)
						if (cell !== undefined)
							for (const child of cell) if (child !== undefined) children.push(child)
					for (const row of current.rows)
						if (row !== undefined)
							for (const cell of row)
								if (cell !== undefined)
									for (const child of cell) if (child !== undefined) children.push(child)
					break
			}
			stack.push({ ...frame, expanded: true, count: children.length })
			const depth = current.element === 'document' ? 0 : frame.depth + 1
			for (let index = children.length - 1; index >= 0; index -= 1) {
				const child = children[index]
				if (child !== undefined) stack.push({ node: child, depth, expanded: false, count: 0 })
			}
			continue
		}
		const children =
			frame.count === 0 ? [] : values.splice(values.length - frame.count, frame.count)
		const rebuilt = rebuildMarkdownNode(current, children)
		if (rebuilt !== current) derivations.push([rebuilt, current, true])
		if (current.element === 'document') {
			const result = rebuilt.element === 'document' ? rebuilt : current
			const output = new Set(walkMarkdownNodes(result))
			const retained = new Map(
				Map.groupBy(derivations, ([node]) => node)
					.entries()
					.filter(([node]) => output.has(node))
					.map(([node, steps]): readonly [MarkdownNode, MarkdownNode | undefined] => [
						node,
						steps.reduce<MarkdownNode | undefined>(
							(source, [, input, direct], index) =>
								index === 0 || direct || source === input ? input : undefined,
							undefined,
						),
					]),
			)
			return [result, retained]
		}
		const result = rewrite(rebuilt)
		const accepted = acceptMarkdownNode(current, rebuilt, result)
		if (accepted !== rebuilt && accepted !== current) derivations.push([accepted, current, false])
		values.push(accepted)
	}
	return [document, new Map()]
}

/**
 * Rebuilds one markdown node when accepted child replacements change its identity.
 *
 * @example
 * ```ts
 * const original: ParagraphNode = { element: 'paragraph', children: [] }
 * rebuildMarkdownNode(original, []) === original // true
 * ```
 */
export function rebuildMarkdownNode(
	current: MarkdownNode,
	children: readonly MarkdownNode[],
): MarkdownNode {
	const outputs = children.values()
	switch (current.element) {
		case 'document':
		case 'blockquote':
		case 'entry': {
			const pairs = Iterator.from(current.children)
				.filter((child) => child !== undefined)
				.map((block): readonly [BlockNode, BlockNode] => {
					const child = outputs.next().value
					return [block, child !== undefined && isBlockNode(child) ? child : block]
				})
				.toArray()
			if (!pairs.some(([input, output]) => input !== output)) return current
			const blocks = pairs.map(([, output]) => output)
			return { ...current, children: blocks }
		}
		case 'heading':
		case 'paragraph':
		case 'emphasis':
		case 'strike':
		case 'link':
		case 'image': {
			const pairs = Iterator.from(current.children)
				.filter((child) => child !== undefined)
				.map((inline): readonly [InlineNode, InlineNode] => {
					const child = outputs.next().value
					return [inline, child !== undefined && isInlineNode(child) ? child : inline]
				})
				.toArray()
			return pairs.some(([input, output]) => input !== output)
				? { ...current, children: pairs.map(([, output]) => output) }
				: current
		}
		case 'list': {
			const pairs = Iterator.from(current.items)
				.filter((item) => item !== undefined)
				.map((item): readonly [ListItemNode, ListItemNode] => {
					const child = outputs.next().value
					return [item, child?.element === 'entry' ? child : item]
				})
				.toArray()
			return pairs.some(([input, output]) => input !== output)
				? { ...current, items: pairs.map(([, output]) => output) }
				: current
		}
		case 'table': {
			const pairs: Array<readonly [InlineNode, InlineNode]> = []
			const header = Iterator.from(current.header)
				.filter((cell) => cell !== undefined)
				.map((cell) => rebuildMarkdownCell(cell, outputs, pairs))
				.toArray()
			const rows = Iterator.from(current.rows)
				.filter((row) => row !== undefined)
				.map((row) =>
					Iterator.from(row)
						.filter((cell) => cell !== undefined)
						.map((cell) => rebuildMarkdownCell(cell, outputs, pairs))
						.toArray(),
				)
				.toArray()
			return pairs.some(([input, output]) => input !== output)
				? { ...current, header, rows }
				: current
		}
	}
	return current
}

/**
 * Rebuilds a table cell and records each input and accepted output pair.
 *
 * @example
 * ```ts
 * rebuildMarkdownCell([], [].values(), []) // []
 * ```
 */
export function rebuildMarkdownCell(
	cell: readonly InlineNode[],
	outputs: Iterator<MarkdownNode, undefined>,
	pairs: Array<readonly [InlineNode, InlineNode]>,
): readonly InlineNode[] {
	return Iterator.from(cell)
		.filter((inline) => inline !== undefined)
		.map((inline) => {
			const child = outputs.next().value
			const accepted = child !== undefined && isInlineNode(child) ? child : inline
			pairs.push([inline, accepted])
			return accepted
		})
		.toArray()
}

/**
 * Accepts a rewritten node only when it fits the original node slot.
 *
 * @example
 * ```ts
 * const original: TextRun = { element: 'text', value: 'hi' }
 * acceptMarkdownNode(original, original, { element: 'rule' }) === original // true
 * ```
 */
export function acceptMarkdownNode(
	current: MarkdownNode,
	rebuilt: MarkdownNode,
	result: MarkdownNode,
): MarkdownNode {
	switch (current.element) {
		case 'text':
		case 'emphasis':
		case 'strike':
		case 'code':
		case 'break':
		case 'link':
		case 'image':
		case 'tag':
			return isInlineNode(result) ? result : rebuilt
		case 'heading':
		case 'paragraph':
		case 'list':
		case 'table':
		case 'fence':
		case 'blockquote':
		case 'rule':
		case 'definition':
		case 'html':
			return isBlockNode(result) ? result : rebuilt
		case 'entry':
			return result.element === 'entry' ? result : rebuilt
	}
	return rebuilt
}

/**
 * Concatenates the `value` / `code` content of every descendant text / code-span /
 * code-block / raw HTML node under `node`, including image alternative content, in walk order —
 * the plain-text projection of an AST (search indexing, word counts, a text-only
 * preview).
 *
 * @remarks
 * Total: never throws, at any depth.
 *
 * @param node - The AST node to flatten (a full document, or any sub-node)
 * @returns The concatenated text content
 *
 * @example
 * ```ts
 * flattenText({ element: 'paragraph', children: [
 *   { element: 'text', value: 'a ' },
 *   { element: 'code', value: 'b' },
 * ] })
 * // 'a b'
 * ```
 */
export function flattenText(node: MarkdownNode): string {
	const parts: string[] = []
	for (const current of walkMarkdownNodes(node)) {
		if (current.element === 'fence') parts.push(current.code)
		else if (
			current.element === 'text' ||
			current.element === 'code' ||
			current.element === 'html' ||
			current.element === 'tag'
		)
			parts.push(current.value)
	}
	return parts.join('')
}

/**
 * Yields UTF-16 offsets and characters within a markdown scan window.
 *
 * @example
 * ```ts
 * Array.from(walkMarkdownCharacters('ab', 0, 2)) // [[0, 'a'], [1, 'b']]
 * ```
 */
export function* walkMarkdownCharacters(
	source: string,
	from: number,
	to: number,
): Generator<readonly [number, string], void, unknown> {
	const positions = Array.prototype.keys.call({ length: Math.max(0, Math.ceil(to - from)) })
	for (const position of positions) {
		const index = from + position
		yield [index, source[index] ?? '']
	}
}

/**
 * Counts consecutive copies of the character at the start of a scan window.
 *
 * @example
 * ```ts
 * countMarkdownRun('***x', 0, 4) // 3
 * ```
 */
export function countMarkdownRun(source: string, start: number, to: number): number {
	const limit = Math.min(source.length, Math.ceil(to))
	if (start >= limit) return 0
	const code = source.charCodeAt(start)
	const state = { count: 1 }
	for (let index = start + 1; index < limit && source.charCodeAt(index) === code; index += 1) {
		state.count += 1
	}
	return state.count
}

/**
 * Finds the next defined markdown node at or after an array offset.
 *
 * @example
 * ```ts
 * findFollowingNode([], 0) // undefined
 * ```
 */
export function findFollowingNode(
	nodes: readonly MarkdownNode[],
	start: number,
): MarkdownNode | undefined {
	const found = nodes
		.keys()
		.drop(start)
		.map((index) => nodes[index])
		.find((node) => node !== undefined)
	return found ?? nodes[Math.max(start, nodes.length)]
}

/**
 * Escapes literal text so markdown syntax remains literal when rendered.
 *
 * @remarks
 * Text that reads as a bare address gains a backslash before the `:` of its scheme, the `.` of its
 * `www.`, or its `@`, unless `linked` is true, because a link and an image keep an address as text.
 * An `@` before a domain whose last segment starts with a digit gains none. Where that domain ends
 * the text, this holds only when `closed` is true, because the text written next can continue it.
 *
 * @example
 * ```ts
 * escapeMarkdownText('*hi*', false) // '\\*hi\\*'
 * escapeMarkdownText('see www.x.dev', false) // 'see www\\.x.dev'
 * ```
 */
export function escapeMarkdownText(
	value: string,
	bang: boolean,
	linked = false,
	closed = false,
): string {
	const parts: string[] = []
	const state = { index: 0, literalStart: 0 }
	// Each `_` gains a backslash of its own, so a written domain ends before it. A sibling can
	// continue a domain that the end of this text cuts.
	const domain = closed
		? /[\p{L}\p{N}\p{M}-]+\.(?:[\p{L}\p{N}\p{M}-]|$)|$/uy
		: /[\p{L}\p{N}\p{M}-]+\.(?:[\p{L}\p{N}\p{M}-]|$)|[\p{L}\p{N}\p{M}-]*$/uy
	const mailbox = closed
		? /[A-Za-z0-9-]+\.(?:[A-Za-z0-9-]|$)|$/y
		: /[A-Za-z0-9-]+\.(?:[A-Za-z0-9-]|$)|[A-Za-z0-9-]*$/y
	const numbered = closed
		? /[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[0-9][A-Za-z0-9-]*(?![A-Za-z0-9-]|\.[A-Za-z0-9-])/y
		: /[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[0-9][A-Za-z0-9-]*(?![A-Za-z0-9-]|\.[A-Za-z0-9-]|\.?$)/y
	while (state.index < value.length) {
		const character = value[state.index] ?? ''
		if (!linked && 'hHw'.includes(character) && matchesAddressStart(value, state.index)) {
			const bare = character === 'w'
			const mark = value.indexOf(bare ? '.' : ':', state.index)
			domain.lastIndex = mark + (bare ? 1 : 3)
			if (domain.test(value)) {
				parts.push(value.slice(state.literalStart, mark), `\\${value[mark] ?? ''}`)
				state.index = mark + 1
				state.literalStart = state.index
				continue
			}
		}
		if (!linked && character === '@' && /^[A-Za-z0-9._+-]?$/.test(value[state.index - 1] ?? '')) {
			mailbox.lastIndex = state.index + 1
			numbered.lastIndex = state.index + 1
			if (mailbox.test(value) && !numbered.test(value)) {
				parts.push(value.slice(state.literalStart, state.index), '\\@')
				state.index += 1
				state.literalStart = state.index
				continue
			}
		}
		const atLineStart = state.index === 0 || value[state.index - 1] === '\n'
		if (character === '!' && state.index === value.length - 1 && bang) {
			if (state.literalStart < state.index) parts.push(value.slice(state.literalStart, state.index))
			parts.push('\\!')
			state.index += 1
			state.literalStart = state.index
			continue
		}
		if (atLineStart && '=-:|'.includes(character)) {
			const lineEnd = value.indexOf('\n', state.index)
			const line = lineEnd === -1 ? value.slice(state.index) : value.slice(state.index, lineEnd)
			if (
				extractSetextLevel(line) !== undefined ||
				isThematicBreak(line) ||
				(line.includes('-') && !/[^|\-:\s]/.test(line))
			) {
				if (state.literalStart < state.index)
					parts.push(value.slice(state.literalStart, state.index))
				parts.push('\\' + character)
				state.index += 1
				state.literalStart = state.index
				continue
			}
		}
		if (
			'\\*_~`[]'.includes(character) ||
			(character === '<' && !isCommonMarkWhitespace(value[state.index + 1])) ||
			(character === '&' &&
				MARKDOWN_ENTITY_PATTERN.exec(value.slice(state.index, state.index + 36))?.index === 0) ||
			(atLineStart && (character === '#' || character === '>')) ||
			(atLineStart &&
				character === '-' &&
				value[state.index + 1] === character &&
				value[state.index + 2] === character) ||
			(atLineStart &&
				(character === '-' || character === '+') &&
				/^[ \t\r\n]?$/.test(value[state.index + 1] ?? ''))
		) {
			if (state.literalStart < state.index) parts.push(value.slice(state.literalStart, state.index))
			parts.push('\\' + character)
			state.index += 1
			state.literalStart = state.index
			continue
		}
		if (atLineStart && /[0-9]/.test(character)) {
			const end = state.index + (/^[0-9]+/.exec(value.slice(state.index))?.[0].length ?? 0)
			const marker = value[end]
			if ((marker === '.' || marker === ')') && /^[ \t\r\n]?$/.test(value[end + 1] ?? '')) {
				if (state.literalStart < state.index)
					parts.push(value.slice(state.literalStart, state.index))
				parts.push(value.slice(state.index, end) + '\\' + marker)
				state.index = end + 1
				state.literalStart = state.index
				continue
			}
		}
		state.index += 1
	}
	if (state.literalStart < value.length) parts.push(value.slice(state.literalStart))
	return parts.join('')
}

/**
 * Escapes one part of a fence's info string so it parses back to the same text.
 *
 * @param text - The language tag or the rest of the info string
 * @returns The text with `\` and `&` backslash-escaped and each line ending as a character reference
 *
 * @example
 * ```ts
 * escapeFenceText('a&b') // 'a\\&b'
 * ```
 */
export function escapeFenceText(text: string): string {
	return text.replace(/[\\&\n\r]/g, (character) =>
		character === '\n' ? '&#10;' : character === '\r' ? '&#13;' : `\\${character}`,
	)
}

/**
 * Appends a nonempty text node and optionally records its original source span.
 *
 * @example
 * ```ts
 * const nodes: InlineNode[] = []
 * recordMarkdownText({ text: 'a', segments: [] }, 'a', 0, 1, new Map(), nodes)
 * nodes // [{ element: 'text', value: 'a' }]
 * ```
 */
export function recordMarkdownText(
	source: MarkdownSource,
	value: string,
	start: number,
	end: number,
	spans: Map<MarkdownNode, MarkdownSpan> | undefined,
	nodes: InlineNode[],
): void {
	if (value.length === 0) return
	const node: InlineNode = { element: 'text', value }
	if (spans !== undefined) {
		const span = projectMarkdownSpan(source, start, end)
		if (span !== undefined) spans.set(node, span)
	}
	nodes.push(node)
}

/**
 * Scans one inline construct and optionally records the spans of its nested children.
 *
 * @example
 * ```ts
 * scanMarkdownInline({ text: '`x`', segments: [] }, 0, 3, new Map(), 0)?.end // 3
 * ```
 */
export function scanMarkdownInline(
	source: MarkdownSource,
	index: number,
	to: number,
	spans: Map<MarkdownNode, MarkdownSpan> | undefined,
	depth: number,
	emphasisBounds?: ReadonlyMap<number, EmphasisBounds>,
	bounds?: InlineBounds,
): MarkdownInlineScan | undefined {
	const character = source.text[index] ?? ''
	if (character === ' ' || character === '\t') {
		const gap = /[ \t]+/y
		gap.lastIndex = index
		gap.test(source.text)
		const end = Math.min(gap.lastIndex, to)
		if (end - index >= 2 && source.text[end] === '\n' && source.text.startsWith('  ', end - 2))
			return { node: { element: 'break' }, end: end + 1 }
	}
	const located = bounds ?? collectInlineBounds(source.text, index, to)
	const address = located.addresses.get(index)
	if (address !== undefined) {
		const { href, end } = address
		const child: InlineNode = { element: 'text', value: source.text.slice(index, end) }
		const span = spans === undefined ? undefined : projectMarkdownSpan(source, index, end)
		if (span !== undefined) spans?.set(child, span)
		return { node: { element: 'link', href, children: [child] }, end }
	}
	const code = located.codes.get(index)
	if (code !== undefined) return { node: { element: 'code', value: code.value }, end: code.end }
	const tag = located.tags.get(index)
	if (tag !== undefined)
		return { node: { element: 'tag', value: source.text.slice(index, tag) }, end: tag }
	const link = located.links.get(index)
	if (link !== undefined) {
		const { href, title, close, end } = link
		if (character === '<') {
			const child: InlineNode = { element: 'text', value: source.text.slice(index + 1, close) }
			const span = spans === undefined ? undefined : projectMarkdownSpan(source, index + 1, close)
			if (span !== undefined) spans?.set(child, span)
			return { node: { element: 'link', href, children: [child] }, end }
		}
		const open = character === '!' ? index + 2 : index + 1
		const children = coalesceText(
			scanInlineSource(source, open, close, spans, depth + 1, undefined, undefined, located),
			spans,
		)
		const rest = { ...pickDefined({ title }), children }
		return character === '!'
			? { node: { element: 'image', src: href, ...rest }, end }
			: { node: { element: 'link', href, ...rest }, end }
	}
	if (character === '*' || character === '_' || character === '~') {
		const emphasis = (emphasisBounds ?? collectEmphasisBounds(source.text, index, to, located)).get(
			index,
		)
		if (emphasis !== undefined) {
			const { strong, open, close, end } = emphasis
			const children = coalesceText(
				scanInlineSource(source, open, close, spans, depth + 1, emphasisBounds, undefined, located),
				spans,
			)
			return character === '~'
				? { node: { element: 'strike', children }, end }
				: { node: { element: 'emphasis', strong, children }, end }
		}
	}
	return undefined
}

/**
 * Yields line offsets through a closable markdown scan iterator.
 *
 * @example
 * ```ts
 * Array.from(walkMarkdownLines(splitLines('a\nb'), 1)) // [1]
 * ```
 */
export function* walkMarkdownLines(
	lines: readonly MarkdownSource[],
	start: number,
): Generator<number, void, unknown> {
	const positions = Array.prototype.keys.call({
		get length(): number {
			return Math.max(0, Math.ceil(lines.length - start))
		},
	})
	for (const position of positions) yield start + position
}

/**
 * Splits inline nodes into adjacent text runs and singleton non-text runs.
 *
 * @param nodes - The inline nodes in source order
 * @returns The runs with their original node identities
 *
 * @example
 * ```ts
 * splitTextRuns([{ element: 'text', value: 'a' }]).length // 1
 * ```
 */
export function splitTextRuns(nodes: readonly InlineNode[]): ReadonlyArray<readonly InlineNode[]> {
	const starts = nodes
		.entries()
		.flatMap(([index, node]) =>
			index === 0 || node.element !== 'text' || nodes[index - 1]?.element !== 'text' ? [index] : [],
		)
		.toArray()
	return starts.map((start, index) => nodes.slice(start, starts[index + 1]))
}

/**
 * Lists the direct children of a markdown node in traversal order.
 *
 * @param node - The node whose direct children to list
 * @returns The children, with table cells flattened in header then body order
 *
 * @example
 * ```ts
 * listChildren({ element: 'document', children: [] }) // []
 * ```
 */
export function listChildren(node: MarkdownNode): readonly MarkdownNode[] {
	switch (node.element) {
		case 'document':
		case 'heading':
		case 'paragraph':
		case 'blockquote':
		case 'entry':
		case 'emphasis':
		case 'strike':
		case 'link':
		case 'image':
			return Iterator.from<MarkdownNode>(node.children)
				.filter((child) => child !== undefined)
				.toArray()
		case 'list':
			return Iterator.from(node.items)
				.filter((child) => child !== undefined)
				.toArray()
		case 'table':
			return [
				...Iterator.from(node.header)
					.filter((cell) => cell !== undefined)
					.flatMap((cell) => Iterator.from(cell).filter((child) => child !== undefined)),
				...Iterator.from(node.rows)
					.filter((row) => row !== undefined)
					.flatMap((row) => Iterator.from(row).filter((cell) => cell !== undefined))
					.flatMap((cell) => Iterator.from(cell).filter((child) => child !== undefined)),
			]
		default:
			return []
	}
}

/**
 * Trims leading whitespace when an inline run starts with a text node.
 *
 * @param nodes - The inline run to trim
 * @returns The run with its leading text trimmed or removed when empty
 *
 * @example
 * ```ts
 * trimLeading([{ element: 'text', value: ' a ' }]) // [{ element: 'text', value: 'a ' }]
 * ```
 */
export function trimLeading(nodes: readonly InlineNode[]): readonly InlineNode[] {
	const present = Iterator.from(nodes)
		.filter((node) => node !== undefined)
		.toArray()
	const first = present[0]
	if (first?.element !== 'text') return present
	const value = first.value.replace(/^\s+/, '')
	return isEmptyString(value) ? present.slice(1) : [{ element: 'text', value }, ...present.slice(1)]
}

/**
 * Trims trailing whitespace when an inline run ends with a text node.
 *
 * @param nodes - The inline run to trim
 * @returns The run with its trailing text trimmed or removed when empty
 *
 * @example
 * ```ts
 * trimTrailing([{ element: 'text', value: ' a ' }]) // [{ element: 'text', value: ' a' }]
 * ```
 */
export function trimTrailing(nodes: readonly InlineNode[]): readonly InlineNode[] {
	const present = Iterator.from(nodes)
		.filter((node) => node !== undefined)
		.toArray()
	const last = present.at(-1)
	if (last?.element !== 'text') return present
	const value = last.value.trimEnd()
	return isEmptyString(value)
		? present.slice(0, -1)
		: [...present.slice(0, -1), { element: 'text', value }]
}

//  Plain-text / PDF layout primitives

/**
 * Parses a canonical Roman numeral token into its 1-based ordinal (1–3999), returning
 * `undefined` for non-Roman strings or single non-`I`/`V`/`X` letters ambiguous with alpha markers.
 *
 * @param token - Candidate Roman numeral token
 * @returns The positive integer ordinal, or `undefined`
 *
 * @example
 * ```ts
 * extractRomanOrdinal('IV') // 4
 * extractRomanOrdinal('c') // undefined
 * ```
 */
export function extractRomanOrdinal(token: string): number | undefined {
	if (token.length === 0) return undefined
	const upper = token.toUpperCase()
	const lower = token.toLowerCase()
	if (token !== upper && token !== lower) return undefined
	if (upper.length === 1 && upper !== 'I' && upper !== 'V' && upper !== 'X') return undefined
	if (!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(upper)) return undefined
	const values: Record<string, number> = {
		I: 1,
		V: 5,
		X: 10,
		L: 50,
		C: 100,
		D: 500,
		M: 1000,
	}
	const state = { total: 0 }
	for (let index = 0; index < upper.length; index += 1) {
		const ch = upper[index]
		const next = upper[index + 1]
		const curVal = ch === undefined ? 0 : (values[ch] ?? 0)
		const nextVal = next === undefined ? 0 : (values[next] ?? 0)
		state.total += curVal < nextVal ? -curVal : curVal
	}
	return state.total > 0 ? state.total : undefined
}

/**
 * Joins wrapped layout line sources into a single paragraph source while merging soft-hyphen
 * or trailing-hyphen word breaks and keeping original UTF-16 `MarkdownSegment` provenance.
 *
 * @param sources - Consecutive line sources forming one flowing block
 * @returns An unwrapped single-line source mapped back to the original input
 *
 * @example
 * ```ts
 * unwrapLayoutSources(splitLines('speci-\nfication')).text // 'specification'
 * ```
 */
export function unwrapLayoutSources(sources: readonly MarkdownSource[]): MarkdownSource {
	if (sources.length === 0) return { text: '', segments: [] }
	const trimmedLines: MarkdownSource[] = []
	for (const source of sources) {
		const normalized = trimSource(source)
		if (normalized.text.length > 0) trimmedLines.push(normalized)
	}
	if (trimmedLines.length === 0) return { text: '', segments: [] }
	if (trimmedLines.length === 1 && trimmedLines[0] !== undefined) return trimmedLines[0]
	const state: { current: MarkdownSource } = {
		current: trimmedLines[0] ?? { text: '', segments: [] },
	}
	for (let index = 1; index < trimmedLines.length; index += 1) {
		const next = trimmedLines[index]
		if (next === undefined) continue
		const prevText = state.current.text
		const lastCode = prevText.charCodeAt(prevText.length - 1)
		const beforeHyphen = prevText.length >= 2 ? prevText.charCodeAt(prevText.length - 2) : 0
		const nextFirst = next.text.charCodeAt(0)
		const isLetterBefore =
			(beforeHyphen >= 65 && beforeHyphen <= 90) || (beforeHyphen >= 97 && beforeHyphen <= 122)
		const isLowerNext = nextFirst >= 97 && nextFirst <= 122
		const isSoftHyphen = lastCode === 173 && prevText.length >= 2
		const isWordHyphen = lastCode === 45 && isLetterBefore && isLowerNext
		if (isSoftHyphen || isWordHyphen) {
			const stripped = sliceSource(state.current, 0, prevText.length - 1)
			state.current = joinSources([stripped, next], '')
			continue
		}
		state.current = joinSources([state.current, next], ' ')
	}
	return state.current
}

/**
 * Counts the parts `text` splits into on whitespace runs, including the empty part before a
 * leading run and after a trailing run.
 *
 * @param text - The text to measure
 * @returns The part count, which is `1` for text without whitespace
 *
 * @example
 * ```ts
 * countWhitespaceParts('peak  flow rate') // 3
 * ```
 */
export function countWhitespaceParts(text: string): number {
	const state = { count: 1, spaced: false }
	for (let index = 0; index < text.length; index += 1) {
		const code = text.charCodeAt(index)
		if (code >= 128) return text.split(/\s+/).length
		const spaced = code === 32 || (code >= 9 && code <= 13)
		if (spaced && !state.spaced) state.count += 1
		state.spaced = spaced
	}
	return state.count
}

/**
 * Checks whether the last character of `text` is one of `characters`.
 *
 * @param text - The text whose last character to test
 * @param characters - The accepted characters
 * @returns True if `text` ends with an accepted character; false otherwise
 *
 * @example
 * ```ts
 * matchesFinalCharacter('Ready.', '.?!') // true
 * matchesFinalCharacter('', '.?!') // false
 * ```
 */
export function matchesFinalCharacter(text: string, characters: string): boolean {
	return text.length > 0 && characters.includes(text.charAt(text.length - 1))
}

/**
 * Checks whether `line` holds a column gutter of at least two spaces or tabs between visible
 * characters.
 *
 * @param line - The candidate line
 * @returns True if the line holds an inner gutter; false otherwise
 *
 * @example
 * ```ts
 * matchesLayoutGutter('Name    Value') // true
 * matchesLayoutGutter('Name Value') // false
 * ```
 */
export function matchesLayoutGutter(line: string): boolean {
	return (line.includes('  ') || line.includes('\t')) && LAYOUT_GUTTER_PATTERN.test(line)
}

/**
 * Checks whether `line` is a concise non-sentence layout label candidate (no URLs, no colon/dash
 * pair separators, and no sentence-ending punctuation).
 *
 * @param line - Candidate trimmed line text
 * @returns True when `line` shapes cleanly as a compact standalone or stacked label
 *
 * @example
 * ```ts
 * isLayoutLabel('Peak Latency') // true
 * isLayoutLabel('Measured across all runs.') // false
 * ```
 */
export function isLayoutLabel(line: string): boolean {
	const trimmed = line.trim()
	if (trimmed.length === 0 || trimmed.length > 48) return false
	if (matchesFinalCharacter(trimmed, '.?!;,:') || trimmed.includes(': ')) return false
	if (trimmed.includes('=') && (trimmed.includes(' => ') || trimmed.includes(' = '))) return false
	if (
		trimmed.includes('-') &&
		(trimmed.includes(' -- ') || trimmed.includes(' - ') || trimmed.includes(' -> '))
	) {
		return false
	}
	const firstCode = trimmed.charCodeAt(0)
	const opensLetter = (firstCode >= 65 && firstCode <= 90) || (firstCode >= 97 && firstCode <= 122)
	if (!opensLetter && LAYOUT_QUANTITY_PATTERN.test(trimmed)) return false
	if (trimmed.includes('/') && LAYOUT_RATIO_PATTERN.test(trimmed)) return false
	return countWhitespaceParts(trimmed) <= 5
}

/**
 * Extracts a syntactic outline marker (`-`, `*`, `+`, `•`, `1.`, `1)`, `(1)`, `[1]`, Roman, or
 * alphabetic) from the start of a layout line along with its expanded column indent, exact
 * marker UTF-16 span, optional 1-based ordinal, and remaining content source.
 *
 * @param source - Offset-bearing line source
 * @param tab - Tab-stop width in columns (defaults to {@link DEFAULT_LAYOUT_TAB})
 * @returns Extracted marker and remaining content, or `undefined` when not an outline line
 *
 * @example
 * ```ts
 * extractOutlineMarker(splitLines('  (2) Details')[0])?.marker.ordinal // 2
 * ```
 */
export function extractOutlineMarker(
	source: MarkdownSource,
	tab = DEFAULT_LAYOUT_TAB,
): { readonly marker: OutlineMarker; readonly content: MarkdownSource } | undefined {
	const line = source.text
	const lead = { offset: countIndent(line) }
	if (lead.offset >= line.length) return undefined
	const firstCode = line.charCodeAt(lead.offset)
	const opensBullet = firstCode === 45 || firstCode === 42 || firstCode === 43 || firstCode === 8226
	const opensWrapped = firstCode === 40 || firstCode === 91
	if (opensBullet) {
		const nextCode = line.charCodeAt(lead.offset + 1)
		if (lead.offset + 1 < line.length && nextCode !== 32 && nextCode !== 9) return undefined
	} else if (!opensWrapped) {
		const opensToken =
			(firstCode >= 48 && firstCode <= 57) ||
			(firstCode >= 65 && firstCode <= 90) ||
			(firstCode >= 97 && firstCode <= 122)
		if (!opensToken) return undefined
		// A token holds at most nine characters, so its closing delimiter sits inside this prefix.
		const prefix = line.slice(lead.offset + 1, lead.offset + 10)
		if (!prefix.includes('.') && !prefix.includes(')')) return undefined
	}
	const indent = computeColumnIndent(line, tab)
	const rest = line.slice(lead.offset)
	const bulletMatch = opensBullet ? OUTLINE_BULLET_PATTERN.exec(rest) : null
	if (bulletMatch !== null && bulletMatch[1] !== undefined) {
		const rawSymbol = bulletMatch[1]
		const delimiter: OutlineDelimiter =
			rawSymbol === '*' ? '*' : rawSymbol === '+' ? '+' : rawSymbol === '•' ? '•' : '-'
		const markerEnd = lead.offset + 1
		const contentOffset =
			bulletMatch[2] === undefined ? line.length : line.length - bulletMatch[2].length
		const span = projectMarkdownSpan(source, lead.offset, markerEnd) ?? {
			start: lead.offset,
			end: markerEnd,
		}
		return {
			marker: {
				text: rawSymbol,
				format: 'bullet',
				delimiter,
				indent,
				span,
			},
			content: sliceSource(source, contentOffset, line.length),
		}
	}
	const wrappedMatch = opensWrapped ? OUTLINE_WRAPPED_PATTERN.exec(rest) : null
	if (wrappedMatch !== null) {
		const parenToken = wrappedMatch[1]
		const bracketToken = wrappedMatch[2]
		const token = parenToken ?? bracketToken
		if (token === undefined) return undefined
		const delimiter: OutlineDelimiter = parenToken !== undefined ? '()' : '[]'
		const markerText = delimiter === '()' ? `(${token})` : `[${token}]`
		const markerEnd = lead.offset + markerText.length
		const contentOffset =
			wrappedMatch[3] === undefined ? line.length : line.length - wrappedMatch[3].length
		const span = projectMarkdownSpan(source, lead.offset, markerEnd) ?? {
			start: lead.offset,
			end: markerEnd,
		}
		const content = sliceSource(source, contentOffset, line.length)
		if (token.charCodeAt(0) <= 57) {
			const ordinal = parseInteger(token)
			if (ordinal === undefined || ordinal <= 0) return undefined
			return {
				marker: { text: markerText, format: 'decimal', delimiter, ordinal, indent, span },
				content,
			}
		}
		const roman = extractRomanOrdinal(token)
		if (roman !== undefined) {
			const format: OutlineFormat = token === token.toLowerCase() ? 'lowerRoman' : 'upperRoman'
			return {
				marker: { text: markerText, format, delimiter, ordinal: roman, indent, span },
				content,
			}
		}
		if (token.length === 1) {
			const lowerCode = token.toLowerCase().charCodeAt(0) - 96
			const format: OutlineFormat = token === token.toLowerCase() ? 'lowerAlpha' : 'upperAlpha'
			return {
				marker: { text: markerText, format, delimiter, ordinal: lowerCode, indent, span },
				content,
			}
		}
		return undefined
	}
	const suffixedMatch = OUTLINE_SUFFIXED_PATTERN.exec(rest)
	if (suffixedMatch !== null && suffixedMatch[1] !== undefined && suffixedMatch[2] !== undefined) {
		const token = suffixedMatch[1]
		const delimiter: OutlineDelimiter = suffixedMatch[2] === ')' ? ')' : '.'
		const markerText = `${token}${delimiter}`
		const markerEnd = lead.offset + markerText.length
		const contentOffset =
			suffixedMatch[3] === undefined ? line.length : line.length - suffixedMatch[3].length
		const span = projectMarkdownSpan(source, lead.offset, markerEnd) ?? {
			start: lead.offset,
			end: markerEnd,
		}
		const content = sliceSource(source, contentOffset, line.length)
		if (token.charCodeAt(0) <= 57) {
			const ordinal = parseInteger(token)
			if (ordinal === undefined || ordinal <= 0) return undefined
			return {
				marker: { text: markerText, format: 'decimal', delimiter, ordinal, indent, span },
				content,
			}
		}
		const roman = extractRomanOrdinal(token)
		if (roman !== undefined) {
			const format: OutlineFormat = token === token.toLowerCase() ? 'lowerRoman' : 'upperRoman'
			return {
				marker: { text: markerText, format, delimiter, ordinal: roman, indent, span },
				content,
			}
		}
		if (token.length === 1) {
			const lowerCode = token.toLowerCase().charCodeAt(0) - 96
			const format: OutlineFormat = token === token.toLowerCase() ? 'lowerAlpha' : 'upperAlpha'
			return {
				marker: { text: markerText, format, delimiter, ordinal: lowerCode, indent, span },
				content,
			}
		}
	}
	return undefined
}

/**
 * Extracts an ATX, Setext, dotted numeric, or structural division (`Part`/`Section`/`Chapter`/`Appendix`)
 * section header from `source` (and optional underline `next`).
 *
 * @param source - Candidate header line source
 * @param next - Optional immediately following line source for Setext underline detection
 * @param tab - Tab-stop width in columns (defaults to {@link DEFAULT_LAYOUT_TAB})
 * @returns Normalized heading level, optional prefix marker, title source, and consumed line count
 *
 * @example
 * ```ts
 * extractSectionHeader(splitLines('## Scope')[0])?.level // 2
 * ```
 */
export function extractSectionHeader(
	source: MarkdownSource,
	next?: MarkdownSource,
	tab = DEFAULT_LAYOUT_TAB,
):
	| {
			readonly level: number
			readonly marker?: MarkdownSource
			readonly title: MarkdownSource
			readonly consumed: 1 | 2
	  }
	| undefined {
	if (computeColumnIndent(source.text, tab) >= 4) return undefined
	const leadState = { pos: 0 }
	while (
		leadState.pos < source.text.length &&
		(source.text.charCodeAt(leadState.pos) === 32 || source.text.charCodeAt(leadState.pos) === 9)
	) {
		leadState.pos += 1
	}
	const firstCode = source.text.charCodeAt(leadState.pos)
	const atx = firstCode === 35 ? extractHeading(source.text) : undefined
	if (atx !== undefined) {
		const trimmedStart = source.text.length - source.text.trimStart().length
		const marker = sliceSource(source, trimmedStart, trimmedStart + atx.level)
		const title = trimSource(sliceSource(source, atx.offset, atx.offset + atx.text.length))
		return { level: atx.level, marker, title, consumed: 1 }
	}
	const opensDivision = firstCode === 80 || firstCode === 67 || firstCode === 83 || firstCode === 65
	const divisionMatch = opensDivision ? DIVISION_HEADER_PATTERN.exec(source.text) : null
	if (divisionMatch !== null && divisionMatch[1] !== undefined) {
		const rawMarker = divisionMatch[1]
		const lead = source.text.length - source.text.trimStart().length
		const marker = sliceSource(source, lead, lead + rawMarker.length)
		const keyword = rawMarker.split(/[ \t]+/)[0]?.toLowerCase()
		const level = keyword === 'section' ? 2 : 1
		const rawTitle = divisionMatch[2]
		const title =
			rawTitle !== undefined
				? trimSource(sliceSource(source, source.text.length - rawTitle.length, source.text.length))
				: marker
		return { level, marker, title, consumed: 1 }
	}
	const dottedMatch =
		firstCode >= 48 && firstCode <= 57 && source.text.includes('.')
			? DOTTED_HEADER_PATTERN.exec(source.text)
			: null
	if (dottedMatch !== null && dottedMatch[1] !== undefined && dottedMatch[2] !== undefined) {
		const rawMarker = dottedMatch[1]
		const body = dottedMatch[2].trim()
		const cleanMarker = rawMarker.replace(/[.)]$/, '')
		const parts = cleanMarker.split('.')
		const invalidIndex =
			parts[0] === '0' ||
			parts.some((part) => part.length > 3 || (part.length > 1 && part.startsWith('0')))
		const delimited = rawMarker.endsWith('.') || rawMarker.endsWith(')')
		const words = body.split(/\s+/)
		const firstWord = words[0] ?? ''
		const validBareTwoPart =
			delimited ||
			parts.length >= 3 ||
			(/^\p{Lu}/u.test(firstWord) &&
				!/[.,;:]$/.test(firstWord) &&
				(words.length > 1 || /^\p{Lu}\p{Ll}{2,}$/u.test(firstWord)))
		if (
			body.length > 0 &&
			body.length <= 100 &&
			!matchesFinalCharacter(body, '.?!;') &&
			!body.includes(' -- ') &&
			!invalidIndex &&
			validBareTwoPart &&
			extractLayoutPair(source) === undefined
		) {
			const lead = source.text.length - source.text.trimStart().length
			const level = Math.min(6, Math.max(1, parts.length))
			return {
				level,
				marker: sliceSource(source, lead, lead + rawMarker.length),
				title: trimSource(
					sliceSource(source, source.text.length - dottedMatch[2].length, source.text.length),
				),
				consumed: 1,
			}
		}
	}
	if (next !== undefined) {
		const setext = extractSetextLevel(next.text)
		if (
			setext !== undefined &&
			!isBlankLine(source.text) &&
			extractFence(source.text) === undefined &&
			!isQuote(source.text) &&
			!isThematicBreak(source.text) &&
			extractOutlineMarker(source, tab) === undefined
		) {
			return { level: setext, title: trimSource(source), consumed: 2 }
		}
	}
	return undefined
}

/**
 * Extracts an explicit inline key-value `LayoutPair` (`label: value`, `label :: value`, or
 * `[label] => value` forward; `value -- label` rotated) while preserving exact UTF-16
 * `MarkdownSegment` provenance on both `label` and `value`.
 *
 * @param source - Single line source to inspect
 * @returns Extracted `LayoutPair`, or `undefined` when the line is not an explicit pair
 *
 * @example
 * ```ts
 * extractLayoutPair(splitLines('Target -- Metric')[0])?.direction // 'rotated'
 * ```
 */
export function extractLayoutPair(source: MarkdownSource): LayoutPair | undefined {
	const raw = source.text
	const hasColon = raw.includes(':')
	const rotIndex = raw.indexOf(' -- ')
	const hasArrow = raw.includes(' => ')
	if (!hasColon && rotIndex <= 0 && !hasArrow) return undefined
	const hasDoubleColon = hasColon && !hasArrow && raw.includes(' :: ')
	const colonIndex = hasColon ? raw.indexOf(': ') : -1
	if (rotIndex <= 0 && !hasArrow && !hasDoubleColon && colonIndex <= 0) {
		return undefined
	}
	if (rotIndex > 0 && raw.indexOf(' -- ', rotIndex + 4) === -1) {
		const leftStr = raw.slice(0, rotIndex).trim()
		const rightStr = raw.slice(rotIndex + 4).trim()
		if (leftStr.length > 0 && leftStr.length <= 80 && isLayoutLabel(rightStr)) {
			return {
				structure: 'pair',
				direction: 'rotated',
				label: trimSource(sliceSource(source, rotIndex + 4, raw.length)),
				value: trimSource(sliceSource(source, 0, rotIndex)),
			}
		}
	}
	if ((hasArrow || hasDoubleColon) && !raw.includes('|') && !raw.includes(';')) {
		const arrowIndex = hasArrow ? raw.indexOf(' => ') : -1
		const dcIndex = arrowIndex > 0 ? -1 : raw.indexOf(' :: ')
		const sepIndex = arrowIndex > 0 ? arrowIndex : dcIndex
		if (sepIndex > 0 && raw.indexOf(arrowIndex > 0 ? ' => ' : ' :: ', sepIndex + 4) === -1) {
			const leftRawText = raw.slice(0, sepIndex).trim()
			const rightText = raw.slice(sepIndex + 4).trim()
			const innerBracket =
				arrowIndex > 0 &&
				leftRawText.startsWith('[') &&
				leftRawText.endsWith(']') &&
				!leftRawText.slice(1, -1).includes('[') &&
				!leftRawText.slice(1, -1).includes(']')
			const leftText = innerBracket ? leftRawText.slice(1, -1).trim() : leftRawText
			const leftCode = leftText.charCodeAt(0)
			if (
				rightText.length > 0 &&
				!rightText.endsWith(':') &&
				leftText.length <= 64 &&
				((leftCode >= 65 && leftCode <= 90) || (leftCode >= 97 && leftCode <= 122)) &&
				!matchesFinalCharacter(leftText, '?!.,;') &&
				!leftText.includes('://') &&
				!leftText.includes(' - ') &&
				!leftText.includes(' -- ') &&
				!leftText.includes(' = ') &&
				!leftText.includes(' -> ') &&
				countWhitespaceParts(leftText) <= 7 &&
				!LAYOUT_CLAUSE_PATTERN.test(leftText) &&
				!(
					LAYOUT_SENTENCE_PATTERN.test(rightText) &&
					(rightText.includes(':') || !matchesFinalCharacter(rightText, '.?!;'))
				)
			) {
				const leftRaw = trimSource(sliceSource(source, 0, sepIndex))
				const right = trimSource(sliceSource(source, sepIndex + 4, raw.length))
				const left = innerBracket
					? trimSource(sliceSource(leftRaw, 1, leftRaw.text.length - 1))
					: leftRaw
				return { structure: 'pair', direction: 'forward', label: left, value: right }
			}
		}
	}
	if (colonIndex > 0 && raw[colonIndex - 1] !== ':') {
		const schemePrefix = raw.slice(0, colonIndex + 3)
		if (schemePrefix.includes('://')) return undefined
		const leftText = raw.slice(0, colonIndex).trim()
		if (
			leftText.length === 0 ||
			leftText.length > 64 ||
			'[>`#*'.includes(leftText.charAt(0)) ||
			matchesFinalCharacter(leftText, ':?!.,;') ||
			leftText.includes(' - ') ||
			leftText.includes(' -- ') ||
			leftText.includes(' = ') ||
			leftText.includes(' -> ') ||
			countWhitespaceParts(leftText) > 7 ||
			LAYOUT_CLAUSE_PATTERN.test(leftText)
		) {
			return undefined
		}
		const rightText = raw.slice(colonIndex + 2).trim()
		if (
			rightText.length > 0 &&
			!rightText.endsWith(':') &&
			!(
				LAYOUT_SENTENCE_PATTERN.test(rightText) &&
				(rightText.includes(':') || !matchesFinalCharacter(rightText, '.?!;'))
			)
		) {
			return {
				structure: 'pair',
				direction: 'forward',
				label: trimSource(sliceSource(source, 0, colonIndex)),
				value: trimSource(sliceSource(source, colonIndex + 2, raw.length)),
			}
		}
	}
	return undefined
}

/**
 * Collects a whitespace-aligned multi-column table starting at `start`, returning the `LayoutTable`
 * and next unconsumed line index when at least two contiguous rows share aligned `>= 2`-space gutters.
 *
 * @param lines - Document line sources
 * @param start - Candidate header row index
 * @param tab - Tab-stop width in columns (defaults to {@link DEFAULT_LAYOUT_TAB})
 * @returns Parsed whitespace table and next index, or `undefined`
 *
 * @example
 * ```ts
 * collectLayoutWhitespaceTable(splitLines('Name    Value\nAlpha   10\nBeta    20'), 0)?.table.rows.length // 2
 * ```
 */
export function collectLayoutWhitespaceTable(
	lines: readonly MarkdownSource[],
	start: number,
	tab = DEFAULT_LAYOUT_TAB,
): { readonly table: LayoutTable; readonly next: number } | undefined {
	const firstLine = lines[start]
	if (firstLine === undefined || !matchesLayoutGutter(firstLine.text)) return undefined
	const rawLines: MarkdownSource[] = []
	const scanState = { cursor: start }
	for (; scanState.cursor < lines.length; scanState.cursor += 1) {
		const line = lines[scanState.cursor]
		if (line === undefined || isBlankLine(line.text)) break
		if (
			extractFence(line.text) !== undefined ||
			isQuote(line.text) ||
			isThematicBreak(line.text) ||
			extractOutlineMarker(line, tab)?.marker.format === 'bullet' ||
			extractLayoutPair(line) !== undefined
		) {
			break
		}
		if (!matchesLayoutGutter(line.text)) {
			const nextLine = lines[scanState.cursor + 1]
			const trimmedLead = line.text.trim()
			if (
				rawLines.length >= 1 &&
				nextLine !== undefined &&
				!isBlankLine(nextLine.text) &&
				extractHeading(line.text) === undefined &&
				trimmedLead.length > 0 &&
				trimmedLead.length <= 40 &&
				trimmedLead.split(/\s+/u).length <= 4 &&
				!/[.?!;:]$/u.test(trimmedLead) &&
				matchesLayoutGutter(nextLine.text) &&
				/^[ \t]*\p{Ll}/u.test(nextLine.text) &&
				extractFence(nextLine.text) === undefined &&
				!isQuote(nextLine.text) &&
				!isThematicBreak(nextLine.text) &&
				extractLayoutPair(nextLine) === undefined
			) {
				rawLines.push(joinSources([trimSource(line), nextLine], ' '))
				scanState.cursor += 1
				continue
			}
			break
		}
		rawLines.push(line)
	}
	const spanState = { next: scanState.cursor }
	if (rawLines.length === 1) {
		const probe = { index: scanState.cursor }
		while (probe.index < lines.length) {
			while (probe.index < lines.length && isBlankLine(lines[probe.index]?.text ?? '')) {
				probe.index += 1
			}
			const candidate = lines[probe.index]
			if (
				candidate === undefined ||
				extractFence(candidate.text) !== undefined ||
				isQuote(candidate.text) ||
				isThematicBreak(candidate.text) ||
				extractOutlineMarker(candidate, tab)?.marker.format === 'bullet' ||
				extractLayoutPair(candidate) !== undefined ||
				!matchesLayoutGutter(candidate.text)
			) {
				break
			}
			const after = lines[probe.index + 1]
			if (after !== undefined && !isBlankLine(after.text)) break
			rawLines.push(candidate)
			spanState.next = probe.index + 1
			probe.index += 1
		}
	}
	if (rawLines.length < 2) return undefined
	const widthState = { maxCols: 0 }
	const expandedRows = rawLines.map((line) => {
		const colOffsets: number[] = []
		const col = { value: 0 }
		const width = tab >= 1 ? Math.floor(tab) : DEFAULT_LAYOUT_TAB
		for (let i = 0; i < line.text.length; i += 1) {
			colOffsets[col.value] = i
			if (line.text.charCodeAt(i) === 9) {
				const step = width - (col.value % width)
				for (let k = 1; k < step; k += 1) colOffsets[col.value + k] = i
				col.value += step
			} else {
				col.value += 1
			}
		}
		if (col.value > widthState.maxCols) widthState.maxCols = col.value
		return { line, colOffsets, totalCols: col.value }
	})
	if (widthState.maxCols < 4) return undefined
	const occupied = new Uint8Array(widthState.maxCols)
	for (const row of expandedRows) {
		const text = row.line.text
		const col = { value: 0 }
		const width = tab >= 1 ? Math.floor(tab) : DEFAULT_LAYOUT_TAB
		for (let i = 0; i < text.length; i += 1) {
			const code = text.charCodeAt(i)
			if (code === 9) {
				col.value += width - (col.value % width)
				continue
			}
			if (code !== 32 && col.value < occupied.length) occupied[col.value] = 1
			col.value += 1
		}
	}
	const gutters: Array<readonly [number, number]> = []
	const scan = { gapStart: -1 }
	for (let col = 0; col <= widthState.maxCols; col += 1) {
		const busy = col < widthState.maxCols && occupied[col] === 1
		if (!busy && scan.gapStart === -1) {
			scan.gapStart = col
		} else if ((busy || col === widthState.maxCols) && scan.gapStart !== -1) {
			const gapEnd = col
			if (scan.gapStart > 0 && gapEnd < widthState.maxCols && gapEnd - scan.gapStart >= 2) {
				gutters.push([scan.gapStart, gapEnd])
			}
			scan.gapStart = -1
		}
	}
	if (gutters.length === 0) return undefined
	const colRanges: Array<readonly [number, number]> = []
	const bound = { prev: 0 }
	for (const [gStart, gEnd] of gutters) {
		colRanges.push([bound.prev, gStart])
		bound.prev = gEnd
	}
	colRanges.push([bound.prev, widthState.maxCols])
	const parsedRows: Array<readonly MarkdownSource[]> = expandedRows.map((row) =>
		colRanges.map(([cStart, cEnd]) => {
			const from = cStart >= row.totalCols ? row.line.text.length : (row.colOffsets[cStart] ?? 0)
			const to =
				cEnd >= row.totalCols
					? row.line.text.length
					: (row.colOffsets[cEnd] ?? row.line.text.length)
			return trimSource(sliceSource(row.line, from, to))
		}),
	)
	if (colRanges.length === 2) {
		const prosePairRows = parsedRows.filter((row) => {
			const left = row[0]?.text.trim() ?? ''
			const right = row[1]?.text.trim() ?? ''
			return (
				left.length > 0 &&
				right.length > 0 &&
				(/[.?!]$/.test(left) || left.includes(': ')) &&
				(/[.?!]$/.test(right) || right.includes(': '))
			)
		}).length
		if (prosePairRows >= 2) return undefined
	}
	const header = parsedRows[0]
	if (header === undefined || header.filter((c) => c.text.length > 0).length < 2) return undefined
	const secondRowText = parsedRows[1]?.map((c) => c.text).join('') ?? ''
	const hasRule =
		parsedRows.length >= 3 && /^[-\s=_]+$/.test(secondRowText) && secondRowText.includes('-')
	const bodyRows = parsedRows.slice(hasRule ? 2 : 1)
	if (bodyRows.length === 0) return undefined
	const multiColumnRows = bodyRows.filter((row) => row.filter((c) => c.text.length > 0).length >= 2)
	if (multiColumnRows.length === 0) return undefined
	return {
		table: {
			structure: 'table',
			format: 'whitespace',
			header,
			rows: bodyRows,
			align: Array.from({ length: colRanges.length }, () => null),
		},
		next: spanState.next,
	}
}

/**
 * Collects a vertical stacked header/value block (`LayoutStacked`), recording `interrupted: true`
 * when label lines span across an interjected prose sentence.
 *
 * @param lines - Document line sources
 * @param start - Candidate start line index
 * @returns Parsed `LayoutStacked` and next unconsumed index, or `undefined`
 *
 * @example
 * ```ts
 * collectLayoutStacked(splitLines('Alpha\nBeta\n\n10\n20'), 0)?.stacked.interrupted // false
 * ```
 */
export function collectLayoutStacked(
	lines: readonly MarkdownSource[],
	start: number,
): { readonly stacked: LayoutStacked; readonly next: number } | undefined {
	const first = lines[start]
	if (first === undefined || !isLayoutLabel(first.text)) return undefined
	if (collectLayoutWhitespaceTable(lines, start) !== undefined) return undefined
	return scanLayoutStacked(lines, start)
}

/**
 * Scans a vertical stacked header/value block at `start`, a line already known to open no
 * whitespace table.
 *
 * @param lines - Document line sources
 * @param start - Candidate start line index
 * @returns Parsed `LayoutStacked` and next unconsumed index, or `undefined`
 *
 * @example
 * ```ts
 * scanLayoutStacked(splitLines('Alpha\nBeta\n\n10\n20'), 0)?.stacked.entries.length // 2
 * ```
 */
export function scanLayoutStacked(
	lines: readonly MarkdownSource[],
	start: number,
): { readonly stacked: LayoutStacked; readonly next: number } | undefined {
	const first = lines[start]
	if (first === undefined || !isLayoutLabel(first.text)) return undefined
	const labels: MarkdownSource[] = []
	const cursor = { index: start }
	while (cursor.index < lines.length && labels.length < 16) {
		const line = lines[cursor.index]
		if (line === undefined || isBlankLine(line.text)) break
		if (
			!isLayoutLabel(line.text) ||
			LAYOUT_OPERATOR_PATTERN.test(line.text.trim()) ||
			extractSectionHeader(line, lines[cursor.index + 1]) !== undefined ||
			extractOutlineMarker(line) !== undefined ||
			extractLayoutPair(line) !== undefined ||
			extractFence(line.text) !== undefined ||
			isQuote(line.text) ||
			isThematicBreak(line.text)
		) {
			break
		}
		labels.push(trimSource(line))
		cursor.index += 1
	}
	if (labels.length >= 2) {
		const k = labels.length
		const probe = { index: cursor.index }
		while (probe.index < lines.length && isBlankLine(lines[probe.index]?.text ?? '')) {
			probe.index += 1
		}
		const hasBlankBetween = probe.index > cursor.index
		if (
			probe.index + k <= lines.length &&
			collectLayoutWhitespaceTable(lines, probe.index) === undefined
		) {
			const cleanValues: MarkdownSource[] = []
			const cleanValid = { ok: true }
			for (let j = 0; j < k; j += 1) {
				const v = lines[probe.index + j]
				if (v === undefined || isBlankLine(v.text)) {
					cleanValid.ok = false
					break
				}
				const trimmedVal = v.text.trim()
				if (
					trimmedVal.length > 64 ||
					extractOutlineMarker(v) !== undefined ||
					extractLayoutPair(v) !== undefined ||
					LAYOUT_OPERATOR_PATTERN.test(trimmedVal) ||
					extractFence(v.text) !== undefined ||
					isQuote(v.text) ||
					isThematicBreak(v.text) ||
					matchesLayoutGutter(v.text) ||
					(!hasBlankBetween && (isLayoutLabel(v.text) || /[.?!;]$/.test(trimmedVal)))
				) {
					cleanValid.ok = false
					break
				}
				cleanValues.push(trimSource(v))
			}
			const afterClean = lines[probe.index + k]
			if (cleanValid.ok && (afterClean === undefined || isBlankLine(afterClean.text))) {
				const entries: LayoutStackedEntry[] = labels.map((label, idx) => ({
					label,
					value: cleanValues[idx] ?? { text: '', segments: [] },
				}))
				return {
					stacked: { structure: 'stacked', entries, interrupted: false },
					next: probe.index + k,
				}
			}
		}
		const noteScan = { index: cursor.index, sawProse: false, notes: 0 }
		while (noteScan.index < lines.length && noteScan.notes < 3) {
			const line = lines[noteScan.index]
			if (line === undefined) break
			if (isBlankLine(line.text)) {
				noteScan.index += 1
				continue
			}
			const trimmed = line.text.trim()
			if (
				extractSectionHeader(line, lines[noteScan.index + 1]) === undefined &&
				extractOutlineMarker(line) === undefined &&
				extractLayoutPair(line) === undefined &&
				!LAYOUT_OPERATOR_PATTERN.test(trimmed) &&
				extractFence(line.text) === undefined &&
				!isQuote(line.text) &&
				!isThematicBreak(line.text) &&
				!matchesLayoutGutter(line.text) &&
				!LAYOUT_QUANTITY_PATTERN.test(trimmed) &&
				(trimmed.length > 48 || /[.?!;]$/.test(trimmed) || trimmed.split(/\s+/).length > 5)
			) {
				noteScan.sawProse = true
				noteScan.notes += 1
				noteScan.index += 1
				continue
			}
			break
		}
		while (noteScan.index < lines.length && isBlankLine(lines[noteScan.index]?.text ?? '')) {
			noteScan.index += 1
		}
		if (
			noteScan.sawProse &&
			noteScan.index + k <= lines.length &&
			collectLayoutWhitespaceTable(lines, noteScan.index) === undefined
		) {
			const interruptedValues: MarkdownSource[] = []
			const intValid = { ok: true }
			for (let j = 0; j < k; j += 1) {
				const v = lines[noteScan.index + j]
				const trimmedVal = v?.text.trim() ?? ''
				if (
					v === undefined ||
					isBlankLine(v.text) ||
					trimmedVal.length > 64 ||
					extractOutlineMarker(v) !== undefined ||
					extractLayoutPair(v) !== undefined ||
					LAYOUT_OPERATOR_PATTERN.test(trimmedVal) ||
					extractFence(v.text) !== undefined ||
					isQuote(v.text) ||
					isThematicBreak(v.text) ||
					matchesLayoutGutter(v.text)
				) {
					intValid.ok = false
					break
				}
				interruptedValues.push(trimSource(v))
			}
			const afterInt = lines[noteScan.index + k]
			if (intValid.ok && (afterInt === undefined || isBlankLine(afterInt.text))) {
				const entries: LayoutStackedEntry[] = labels.map((label, idx) => ({
					label,
					value: interruptedValues[idx] ?? { text: '', segments: [] },
				}))
				return {
					stacked: { structure: 'stacked', entries, interrupted: true },
					next: noteScan.index + k,
				}
			}
		}
	}
	const firstLine = lines[start]
	if (firstLine !== undefined && !isBlankLine(firstLine.text) && isLayoutLabel(firstLine.text)) {
		const cells: Array<{ readonly line: MarkdownSource; readonly lineIndex: number }> = []
		const cellScan = { index: start, blankRun: 0 }
		while (cellScan.index < lines.length && cells.length < 64) {
			const cellLine = lines[cellScan.index]
			if (cellLine === undefined) break
			if (isBlankLine(cellLine.text)) {
				cellScan.blankRun += 1
				if (cellScan.blankRun > 2) break
				cellScan.index += 1
				continue
			}
			const trimmedCell = cellLine.text.trim()
			if (
				trimmedCell.length > 64 ||
				/[.?!;]$/.test(trimmedCell) ||
				extractSectionHeader(cellLine, lines[cellScan.index + 1]) !== undefined ||
				extractOutlineMarker(cellLine) !== undefined ||
				extractLayoutPair(cellLine) !== undefined ||
				LAYOUT_OPERATOR_PATTERN.test(trimmedCell) ||
				extractFence(cellLine.text) !== undefined ||
				isQuote(cellLine.text) ||
				isThematicBreak(cellLine.text) ||
				matchesLayoutGutter(cellLine.text)
			) {
				break
			}
			cells.push({ line: cellLine, lineIndex: cellScan.index })
			cellScan.blankRun = 0
			cellScan.index += 1
		}
		const firstNum = cells.findIndex((cell) => LAYOUT_QUANTITY_PATTERN.test(cell.line.text.trim()))
		const labelsBeforeFirstNum =
			firstNum >= 2 && cells.slice(0, firstNum).every((cell) => isLayoutLabel(cell.line.text))
		if (labelsBeforeFirstNum) {
			const valHeaderIdx = firstNum - 1
			if (valHeaderIdx >= 2) {
				for (let valColIdx = 1; valColIdx <= 4; valColIdx += 1) {
					if (valHeaderIdx % valColIdx !== 0) continue
					const stride = valHeaderIdx / valColIdx
					const rowCount = stride - 1
					if (rowCount < 2 || rowCount > 16) continue
					if ((valColIdx + 1) * stride > cells.length) continue
					const headersValid = { ok: true }
					for (let col = 0; col <= valColIdx; col += 1) {
						const headerCell = cells[col * stride]
						if (
							headerCell === undefined ||
							!isLayoutLabel(headerCell.line.text) ||
							!/^[A-Z]/u.test(headerCell.line.text.trim())
						) {
							headersValid.ok = false
							break
						}
					}
					if (!headersValid.ok) continue
					const numericState = { count: 0 }
					for (let r = 0; r < rowCount; r += 1) {
						const vCell = cells[valHeaderIdx + 1 + r]
						if (vCell !== undefined && LAYOUT_QUANTITY_PATTERN.test(vCell.line.text.trim())) {
							numericState.count += 1
						}
					}
					if (numericState.count < 1 || (rowCount >= 3 && numericState.count < 2)) continue
					const afterVal = (valColIdx + 1) * stride
					const consumed = { count: afterVal }
					const trailHeader = cells[afterVal]
					if (
						trailHeader !== undefined &&
						isLayoutLabel(trailHeader.line.text) &&
						/^[A-Z]/u.test(trailHeader.line.text.trim())
					) {
						if (afterVal + 1 + rowCount <= cells.length) {
							consumed.count = afterVal + 1 + rowCount
						} else if (
							numericState.count >= 1 &&
							numericState.count < rowCount &&
							afterVal + 1 + numericState.count <= cells.length
						) {
							consumed.count = afterVal + 1 + numericState.count
						}
					}
					const nextUnconsumed = cells[consumed.count]
					if (
						nextUnconsumed !== undefined &&
						/^[a-z0-9(+-]/u.test(nextUnconsumed.line.text.trim())
					) {
						continue
					}
					if (valColIdx === 1 && consumed.count === afterVal && cells.length === 2 * firstNum) {
						continue
					}
					const bestCol = { index: valColIdx - 1, score: -1 }
					for (let col = 0; col < valColIdx; col += 1) {
						const colScore = { total: 0 }
						for (let r = 0; r < rowCount; r += 1) {
							const labelText = (cells[col * stride + 1 + r]?.line.text ?? '').trim()
							const normalized = labelText.replace(/\s+/gu, ' ')
							const wordCount = normalized.length === 0 ? 0 : normalized.split(' ').length
							const hasLower = /[a-z]/u.test(normalized)
							const isCodeToken =
								wordCount === 1 &&
								(/^[A-Z]{1,4}[-_][A-Z0-9-]+$/u.test(normalized) ||
									/^[A-Z]{1,3}\d+$/u.test(normalized) ||
									/^[A-Z]{1,3}$/u.test(normalized))
							const tier = isCodeToken
								? 1
								: wordCount >= 2 && hasLower
									? 4
									: (hasLower && /^[A-Za-z]{2,}(?:'[A-Za-z]+)?$/u.test(normalized)) ||
										  wordCount >= 2
										? 3
										: 2
							colScore.total += tier
						}
						if (colScore.total >= bestCol.score) {
							bestCol.score = colScore.total
							bestCol.index = col
						}
					}
					const entries: LayoutStackedEntry[] = []
					for (let r = 0; r < rowCount; r += 1) {
						const labelCell = cells[bestCol.index * stride + 1 + r]
						const valueCell = cells[valColIdx * stride + 1 + r]
						if (labelCell !== undefined && valueCell !== undefined) {
							entries.push({
								label: trimSource(labelCell.line),
								value: trimSource(valueCell.line),
							})
						}
					}
					const lastCell = cells[consumed.count - 1]
					const afterHeaded = lastCell === undefined ? undefined : lines[lastCell.lineIndex + 1]
					if (
						entries.length === rowCount &&
						lastCell !== undefined &&
						(afterHeaded === undefined || isBlankLine(afterHeaded.text))
					) {
						return {
							stacked: { structure: 'stacked', entries, interrupted: false },
							next: lastCell.lineIndex + 1,
						}
					}
				}
			}
			const rowCount = firstNum
			if (rowCount >= 2 && rowCount <= 16 && cells.length >= 2 * rowCount) {
				const firstCell = cells[0]
				const lastCell = cells[2 * rowCount - 1]
				const afterBlock = cells[2 * rowCount]
				const afterLine = lastCell === undefined ? undefined : lines[lastCell.lineIndex + 1]
				const spanLen =
					firstCell !== undefined && lastCell !== undefined
						? lastCell.lineIndex - firstCell.lineIndex + 1
						: 0
				const hasBlankInside = spanLen > 2 * rowCount
				if (
					firstCell !== undefined &&
					lastCell !== undefined &&
					hasBlankInside &&
					(afterBlock === undefined ||
						!LAYOUT_QUANTITY_PATTERN.test(afterBlock.line.text.trim())) &&
					(afterLine === undefined || isBlankLine(afterLine.text))
				) {
					const entries: LayoutStackedEntry[] = []
					for (let r = 0; r < rowCount; r += 1) {
						const labelCell = cells[r]
						const valueCell = cells[rowCount + r]
						if (labelCell !== undefined && valueCell !== undefined) {
							entries.push({
								label: trimSource(labelCell.line),
								value: trimSource(valueCell.line),
							})
						}
					}
					if (entries.length === rowCount) {
						return {
							stacked: { structure: 'stacked', entries, interrupted: false },
							next: lastCell.lineIndex + 1,
						}
					}
				}
			}
		}
	}
	const splitLabels: MarkdownSource[] = []
	const splitScan = { index: start, notes: 0, sawProse: false, trailingBlank: false }
	while (splitScan.index < lines.length && splitLabels.length < 16) {
		const line = lines[splitScan.index]
		if (line === undefined) break
		if (isBlankLine(line.text)) {
			if (splitLabels.length === 0) break
			splitScan.trailingBlank = true
			splitScan.index += 1
			continue
		}
		const trimmed = line.text.trim()
		const outline = extractOutlineMarker(line)
		const indexedLabel =
			splitLabels.length >= 1 &&
			outline !== undefined &&
			outline.marker.format === 'lowerAlpha' &&
			outline.marker.delimiter === '()' &&
			isLayoutLabel(outline.content.text)
		if (
			extractSectionHeader(line, lines[splitScan.index + 1]) !== undefined ||
			(outline !== undefined && !indexedLabel) ||
			extractLayoutPair(line) !== undefined ||
			LAYOUT_OPERATOR_PATTERN.test(trimmed) ||
			extractFence(line.text) !== undefined ||
			isQuote(line.text) ||
			isThematicBreak(line.text) ||
			matchesLayoutGutter(line.text) ||
			LAYOUT_QUANTITY_PATTERN.test(trimmed)
		) {
			break
		}
		if (indexedLabel || isLayoutLabel(line.text)) {
			const prevLabel = splitLabels[splitLabels.length - 1]
			const prevText = prevLabel?.text ?? ''
			const prevStartsTitled = /^(?:\([a-z]\)\s+)?\p{Lu}/u.test(prevText)
			const prevWordCount = prevText
				.replace(/^\([a-z]\)\s+/u, '')
				.split(/\s+/u)
				.filter(Boolean).length
			const prevAcceptsWrap =
				prevStartsTitled && (/^\([a-z]\)\s+/u.test(prevText) || prevWordCount >= 2)
			if (
				prevLabel !== undefined &&
				!splitScan.trailingBlank &&
				!splitScan.sawProse &&
				!indexedLabel &&
				prevAcceptsWrap &&
				/^\p{Ll}/u.test(trimmed) &&
				trimmed.length <= 32 &&
				trimmed.split(/\s+/u).length <= 3 &&
				!/[.?!;:,]$/u.test(trimmed) &&
				prevText.length + 1 + trimmed.length <= 80
			) {
				splitLabels[splitLabels.length - 1] = joinSources([prevLabel, trimSource(line)], ' ')
				splitScan.trailingBlank = false
				splitScan.index += 1
				continue
			}
			splitLabels.push(trimSource(line))
			splitScan.trailingBlank = false
			splitScan.index += 1
			continue
		}
		if (
			splitLabels.length > 0 &&
			splitScan.notes < 3 &&
			(trimmed.length > 48 || /[.?!;]$/.test(trimmed) || trimmed.split(/\s+/).length > 5)
		) {
			splitScan.sawProse = true
			splitScan.trailingBlank = false
			splitScan.notes += 1
			splitScan.index += 1
			continue
		}
		break
	}
	if (splitScan.sawProse && splitLabels.length >= 2) {
		const splitCount = splitLabels.length
		const valStart = { index: splitScan.index }
		while (valStart.index < lines.length && isBlankLine(lines[valStart.index]?.text ?? '')) {
			valStart.index += 1
		}
		const hadBlankBeforeVal = splitScan.trailingBlank || valStart.index > splitScan.index
		if (
			valStart.index + splitCount <= lines.length &&
			collectLayoutWhitespaceTable(lines, valStart.index) === undefined
		) {
			const splitValues: MarkdownSource[] = []
			const valCursor = {
				index: valStart.index,
				blankRun: 0,
				sawBlankInValues: false,
				lastLineIndex: valStart.index - 1,
				ok: true,
			}
			while (valCursor.index < lines.length && splitValues.length < splitCount) {
				const v = lines[valCursor.index]
				if (v === undefined) break
				if (isBlankLine(v.text)) {
					valCursor.blankRun += 1
					if (valCursor.blankRun > 2) {
						valCursor.ok = false
						break
					}
					valCursor.sawBlankInValues = true
					valCursor.index += 1
					continue
				}
				valCursor.blankRun = 0
				const trimmedVal = v.text.trim()
				if (
					trimmedVal.length > 64 ||
					extractOutlineMarker(v) !== undefined ||
					extractLayoutPair(v) !== undefined ||
					LAYOUT_OPERATOR_PATTERN.test(trimmedVal) ||
					extractFence(v.text) !== undefined ||
					isQuote(v.text) ||
					isThematicBreak(v.text) ||
					matchesLayoutGutter(v.text) ||
					((!hadBlankBeforeVal || valCursor.sawBlankInValues) && /[.?!;]$/.test(trimmedVal)) ||
					(!hadBlankBeforeVal && splitValues.length === 0 && isLayoutLabel(v.text))
				) {
					valCursor.ok = false
					break
				}
				splitValues.push(trimSource(v))
				valCursor.lastLineIndex = valCursor.index
				valCursor.index += 1
			}
			const firstSplitValOk =
				(!valCursor.sawBlankInValues && hadBlankBeforeVal) ||
				LAYOUT_QUANTITY_PATTERN.test((splitValues[0]?.text ?? '').trim())
			const nextIdx = valCursor.lastLineIndex + 1
			const afterSplit = lines[nextIdx]
			if (
				valCursor.ok &&
				splitValues.length === splitCount &&
				firstSplitValOk &&
				(afterSplit === undefined ||
					isBlankLine(afterSplit.text) ||
					extractLayoutPair(afterSplit) !== undefined ||
					extractSectionHeader(afterSplit) !== undefined)
			) {
				const entries: LayoutStackedEntry[] = splitLabels.map((label, idx) => ({
					label,
					value: splitValues[idx] ?? { text: '', segments: [] },
				}))
				return {
					stacked: { structure: 'stacked', entries, interrupted: true },
					next: nextIdx,
				}
			}
		}
	}
	return undefined
}

/**
 * Checks whether `row` is uniformly wrapped in leading and trailing outer pipes with non-empty
 * inner boundary cells, so bare pipe tables can safely strip outer pipes without swallowing empty
 * leading/trailing columns.
 *
 * @param row - Offset-bearing pipe row source
 * @returns True if `row` has outer pipes and non-empty first and last inner cells; false otherwise
 *
 * @example
 * ```ts
 * matchesOuterPipeRow(splitLines('| a | b |')[0]) // true
 * ```
 */
export function matchesOuterPipeRow(row: MarkdownSource): boolean {
	const trimmed = row.text.trim()
	if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return false
	const inner = splitTableSources(row).map(trimSource)
	const first = inner[0]
	const last = inner[inner.length - 1]
	return first !== undefined && last !== undefined && first.text.length > 0 && last.text.length > 0
}

/**
 * Checks whether `lines` at `start` and `start + 1` open a delimiter-less pipe table (two
 * consecutive pipe-separated rows with matching `>= 2` column counts and no GFM delimiter row or
 * inline ledger separators).
 *
 * @param lines - Document line sources
 * @param start - Candidate header row index
 * @returns True if a delimiter-less pipe table starts at `start`; false otherwise
 *
 * @example
 * ```ts
 * isBarePipeTableStart(splitLines('Metric | Value\nLoad | 12'), 0) // true
 * ```
 */
export function isBarePipeTableStart(lines: readonly MarkdownSource[], start: number): boolean {
	const first = lines[start]
	const second = lines[start + 1]
	if (first === undefined || second === undefined) return false
	if (!first.text.includes('|') || !second.text.includes('|')) return false
	if (
		first.text.includes(' :: ') ||
		second.text.includes(' :: ') ||
		first.text.includes(' => ') ||
		second.text.includes(' => ')
	) {
		return false
	}
	if (isBlankLine(first.text) || isBlankLine(second.text)) return false
	if (countIndent(first.text) >= 4 || countIndent(second.text) >= 4) return false
	const firstList = extractListItem(first.text)
	const secondList = extractListItem(second.text)
	const allowNumberedHeaderRow =
		firstList !== undefined && /^\s*\d+[.)]\s/u.test(first.text) && secondList === undefined
	if (
		extractHeading(first.text) !== undefined ||
		extractHeading(second.text) !== undefined ||
		extractFence(first.text) !== undefined ||
		extractFence(second.text) !== undefined ||
		isThematicBreak(first.text) ||
		isThematicBreak(second.text) ||
		isQuote(first.text) ||
		isQuote(second.text) ||
		(firstList !== undefined && firstList.indent < 4 && !allowNumberedHeaderRow) ||
		(secondList !== undefined && secondList.indent < 4)
	) {
		return false
	}
	if (isTableStart(first.text, second.text)) return false
	const splitRow =
		matchesOuterPipeRow(first) && matchesOuterPipeRow(second)
			? splitTableSources
			: splitBarePipeSources
	const firstCells = splitRow(first).map(trimSource)
	const secondCells = splitRow(second).map(trimSource)
	if (firstCells.length < 2 || secondCells.length !== firstCells.length) return false
	if (firstCells.some((cell) => cell.text.length > 120)) return false
	if (secondCells.some((cell) => cell.text.length > 120)) return false
	if (secondCells.every((cell) => cell.text.length === 0)) return false
	const nonEmpty = [...firstCells, ...secondCells].filter((cell) => cell.text.length > 0)
	if (nonEmpty.length === 0 || nonEmpty.every((cell) => /[.?!]$/.test(cell.text))) return false
	return true
}

/**
 * Scans one delimited record from `source` starting at `offset` using `@orkestrel/csv`'s
 * `scanField`, `scanBreak`, and `advancePosition`, preserving exact UTF-16 `MarkdownSource`
 * provenance for every unquoted and quoted field.
 *
 * @param source - The offset-bearing input source
 * @param offset - UTF-16 offset where the record starts
 * @param options - Optional delimiter, quoting, escaping, and trim settings
 * @returns Scanned field sources, end offset, blank/quote flags, and tokenizer error count, or `undefined` at end-of-input
 *
 * @example
 * ```ts
 * scanDelimitedRecord({ text: 'a,"b""c"\nd,1', segments: [{ offset: 0, start: 0, end: 12 }] }, 0)?.cells.map((c) => c.text)
 * // ['a', 'b"c']
 * ```
 */
export function scanDelimitedRecord(
	source: MarkdownSource,
	offset: number,
	options?: CSVLayoutOptions,
):
	| {
			readonly cells: readonly MarkdownSource[]
			readonly nextOffset: number
			readonly blank: boolean
			readonly lastQuoted: boolean
			readonly raw: string
			readonly errors: number
	  }
	| undefined {
	const fastDelimiter =
		options !== undefined &&
		options.quote === undefined &&
		options.escape === undefined &&
		options.trim === true &&
		(options.delimiter === ',' || options.delimiter === '\t')
			? options.delimiter
			: undefined
	const resolved: ResolvedParseOptions =
		fastDelimiter !== undefined
			? { ...DEFAULT_PARSE_OPTIONS, delimiter: fastDelimiter, trim: true }
			: resolveParseOptions(
					options === undefined
						? undefined
						: pickDefined({
								delimiter: options.delimiter,
								quote: options.quote,
								escape: options.escape,
								trim: options.trim,
							}),
				)
	const text = source.text
	if (offset >= text.length) return undefined
	const quoteChar = resolved.quote
	const delimiterCode = resolved.delimiter.charCodeAt(0)
	const cells: MarkdownSource[] = []
	const rawFields: Array<{ readonly value: string; readonly quoted: boolean }> = []
	const state = {
		offset,
		errors: 0,
		lastQuoted: false,
	}
	while (true) {
		const fieldStart = state.offset
		const scanned = scanField(text, { offset: fieldStart, line: 1, column: 1 }, resolved)
		state.errors += scanned.errors.length
		state.lastQuoted = scanned.field.quoted
		rawFields.push(scanned.field)
		if (!scanned.field.quoted) {
			const rawSlice = sliceSource(source, fieldStart, scanned.next.offset)
			cells.push(resolved.trim ? trimSource(rawSlice) : rawSlice)
		} else if (scanned.errors.length > 0 || scanned.next.offset < fieldStart + 2) {
			cells.push(sliceSource(source, fieldStart, scanned.next.offset))
		} else {
			const inner = sliceSource(source, fieldStart + 1, scanned.next.offset - 1)
			if (resolved.escape === 'double') {
				const doubled = `${quoteChar}${quoteChar}`
				if (!inner.text.includes(doubled)) {
					cells.push(inner)
				} else {
					const pieces: MarkdownSource[] = []
					const qState = { partStart: 0 }
					for (
						let hit = inner.text.indexOf(doubled);
						hit !== -1;
						hit = inner.text.indexOf(doubled, qState.partStart)
					) {
						pieces.push(sliceSource(inner, qState.partStart, hit + 1))
						qState.partStart = hit + 2
					}
					pieces.push(sliceSource(inner, qState.partStart, inner.text.length))
					cells.push(joinSources(pieces, ''))
				}
			} else {
				const quoteCode = quoteChar.charCodeAt(0)
				const pieces: MarkdownSource[] = []
				const bState = { partStart: 0, skipUntil: 0 }
				for (let chIdx = 0; chIdx < inner.text.length - 1; chIdx += 1) {
					if (chIdx < bState.skipUntil) continue
					if (inner.text.charCodeAt(chIdx) === 92) {
						const nextCode = inner.text.charCodeAt(chIdx + 1)
						if (nextCode === quoteCode || nextCode === 92) {
							pieces.push(sliceSource(inner, bState.partStart, chIdx))
							bState.partStart = chIdx + 1
							bState.skipUntil = chIdx + 2
						}
					}
				}
				if (pieces.length === 0) {
					cells.push(inner)
				} else {
					pieces.push(sliceSource(inner, bState.partStart, inner.text.length))
					cells.push(joinSources(pieces, ''))
				}
			}
		}
		state.offset = scanned.next.offset
		if (state.offset < text.length && text.charCodeAt(state.offset) === delimiterCode) {
			state.offset = advancePosition(scanned.next).offset
			continue
		}
		const afterBreak = scanBreak(text, { offset: state.offset, line: 1, column: 1 })
		const rawEnd = state.offset
		if (afterBreak !== undefined) state.offset = afterBreak.offset
		return {
			cells,
			nextOffset: state.offset,
			blank: matchesBlankCSVRecord(rawFields),
			lastQuoted: state.lastQuoted,
			raw: text.slice(offset, rawEnd),
			errors: state.errors,
		}
	}
}

/**
 * Counts the fields `line` holds when every `delimiter` occurrence separates two fields.
 *
 * @param line - The line to measure
 * @param delimiter - The single-character field delimiter
 * @returns The field count, which is `1` for a line without the delimiter
 *
 * @example
 * ```ts
 * countDelimitedFields('metric,value,unit', ',') // 3
 * ```
 */
export function countDelimitedFields(line: string, delimiter: string): number {
	const code = delimiter.charCodeAt(0)
	const state = { count: 1 }
	for (let index = 0; index < line.length; index += 1) {
		if (line.charCodeAt(index) === code) state.count += 1
	}
	return state.count
}

/**
 * Checks whether `line` can open a delimited table row of `columns` fields, admitting every line
 * that holds a quote, a carriage return, or a line feed for the tokenizer to decide.
 *
 * @param line - The candidate row line
 * @param delimiter - The single-character field delimiter
 * @param columns - The field count the header fixed
 * @returns True if the tokenizer can still accept the line; false otherwise
 *
 * @example
 * ```ts
 * matchesDelimitedRow('load,10', ',', 2) // true
 * matchesDelimitedRow('It rained, then it stopped.', ',', 2) // false
 * ```
 */
export function matchesDelimitedRow(line: string, delimiter: string, columns: number): boolean {
	if (line.includes('"') || line.includes('\r') || line.includes('\n')) return true
	if (line.length > 1024 || (delimiter === ',' && line.includes(';'))) return false
	if (countDelimitedFields(line, delimiter) !== columns) return false
	return !matchesFinalCharacter(line.trimEnd(), '.?!')
}

/**
 * Collects a contiguous comma- or tab-delimited multi-column table starting at `start` using
 * `@orkestrel/csv`'s tokenizer (`scanDelimitedRecord`), returning the `LayoutTable` (`format: 'comma'`
 * or `'tab'`) and next unconsumed line index when at least three rectangular rows carry a clean
 * header and at least one numeric body cell.
 *
 * @param lines - Document line sources
 * @param start - Candidate header row index
 * @returns Parsed comma or tab table and next index, or `undefined`
 *
 * @example
 * ```ts
 * collectLayoutCommaTable(splitLines('metric,value\nload,10\nflow,20'), 0)?.table.rows.length // 2
 * ```
 */
export function collectLayoutCommaTable(
	lines: readonly MarkdownSource[],
	start: number,
): { readonly table: LayoutTable; readonly next: number } | undefined {
	const firstLine = lines[start]
	if (firstLine === undefined) return undefined
	const rawFirst = firstLine.text
	const hasTab = rawFirst.includes('\t')
	const hasComma = rawFirst.includes(',')
	const hasQuote = rawFirst.includes('"')
	if (!hasTab && !hasComma && !hasQuote) return undefined
	if (rawFirst.length > 1024) return undefined
	const secondLine = lines[start + 1]
	const thirdLine = lines[start + 2]
	if (
		secondLine === undefined ||
		thirdLine === undefined ||
		isBlankLine(secondLine.text) ||
		isBlankLine(thirdLine.text) ||
		secondLine.text.includes('|') ||
		secondLine.text.includes(' :: ') ||
		secondLine.text.includes(' => ') ||
		thirdLine.text.includes('|') ||
		thirdLine.text.includes(' :: ') ||
		thirdLine.text.includes(' => ')
	) {
		return undefined
	}
	if (isBlankLine(rawFirst)) return undefined
	const firstTrimmed = rawFirst.trim()
	const startsQuote = firstTrimmed.startsWith('"')
	if (!hasTab && !hasComma && !startsQuote) return undefined
	if (!hasQuote && matchesFinalCharacter(firstTrimmed, '.?!')) return undefined
	const candidateDelimiters: Array<',' | '\t'> = []
	if (firstTrimmed.includes('\t')) candidateDelimiters.push('\t')
	if (firstTrimmed.includes(',') || startsQuote) candidateDelimiters.push(',')
	const delimiters: Array<',' | '\t'> = hasQuote
		? candidateDelimiters
		: candidateDelimiters.filter((delim) => {
				if (delim === ',' && rawFirst.includes(';')) return false
				const columns = countDelimitedFields(rawFirst, delim)
				if (columns < 2 || columns > 16) return false
				// An unquoted header and an unquoted second row each end with their own line, so the
				// next line opens the next record and its field count settles the table.
				if (!rawFirst.includes('\r') && !rawFirst.includes('\n')) {
					if (!matchesDelimitedRow(secondLine.text, delim, columns)) return false
					if (
						!secondLine.text.includes('"') &&
						!secondLine.text.includes('\r') &&
						!secondLine.text.includes('\n') &&
						!matchesDelimitedRow(thirdLine.text, delim, columns)
					) {
						return false
					}
				}
				const state = { hasAlpha: false }
				for (const rawCell of rawFirst.split(delim)) {
					const trimmedCell = rawCell.trim()
					if (
						trimmedCell.length === 0 ||
						trimmedCell.length > 64 ||
						trimmedCell.includes(': ') ||
						trimmedCell.endsWith(':') ||
						!LAYOUT_CELL_PATTERN.test(trimmedCell) ||
						countWhitespaceParts(trimmedCell) > 8
					) {
						return false
					}
					if (!state.hasAlpha && LAYOUT_LETTER_PATTERN.test(trimmedCell)) state.hasAlpha = true
				}
				return state.hasAlpha
			})
	if (delimiters.length === 0) return undefined
	if (
		rawFirst.includes('|') ||
		rawFirst.includes(' :: ') ||
		rawFirst.includes(' => ') ||
		countIndent(rawFirst) >= 4 ||
		extractHeading(rawFirst) !== undefined ||
		extractFence(rawFirst) !== undefined ||
		isThematicBreak(rawFirst) ||
		isQuote(rawFirst) ||
		(extractListItem(rawFirst)?.indent ?? 4) < 4 ||
		extractLayoutPair(firstLine) !== undefined
	) {
		return undefined
	}

	const probeRegion = hasQuote
		? joinSources(lines.slice(start, Math.min(lines.length, start + 8)), '\n')
		: firstLine
	for (const delimiter of delimiters) {
		const headerProbe = scanDelimitedRecord(probeRegion, 0, { delimiter, trim: true })
		if (headerProbe === undefined || headerProbe.errors > 0 || headerProbe.blank) continue
		if (headerProbe.raw.length > 1024) continue
		if (!headerProbe.lastQuoted && matchesFinalCharacter(headerProbe.raw.trim(), '.?!')) continue
		if (delimiter === ',' && headerProbe.raw.includes(';')) {
			const hq = { inQuote: false, skipNext: false, found: false }
			for (let hIdx = 0; hIdx < headerProbe.raw.length; hIdx += 1) {
				if (hq.skipNext) {
					hq.skipNext = false
					continue
				}
				const code = headerProbe.raw.charCodeAt(hIdx)
				if (code === 34) {
					if (!hq.inQuote) hq.inQuote = true
					else if (headerProbe.raw.charCodeAt(hIdx + 1) === 34) hq.skipNext = true
					else hq.inQuote = false
				} else if (code === 59 && !hq.inQuote) {
					hq.found = true
					break
				}
			}
			if (hq.found) continue
		}
		if (headerProbe.cells.length < 2 || headerProbe.cells.length > 16) continue
		if (headerProbe.cells.some((cell) => cell.text.length > 240)) continue
		if (
			headerProbe.cells.some(
				(cell) =>
					cell.text.length === 0 ||
					cell.text.length > 64 ||
					cell.text.includes(': ') ||
					cell.text.endsWith(':') ||
					!LAYOUT_CELL_PATTERN.test(cell.text) ||
					countWhitespaceParts(cell.text) > 8,
			) ||
			!headerProbe.cells.some((cell) => LAYOUT_LETTER_PATTERN.test(cell.text))
		) {
			continue
		}

		const endState = { stop: start }
		for (let idx = start; idx < lines.length; idx += 1) {
			const candidate = lines[idx]
			if (
				candidate === undefined ||
				isBlankLine(candidate.text) ||
				candidate.text.includes('|') ||
				candidate.text.includes(' :: ') ||
				candidate.text.includes(' => ')
			) {
				break
			}
			endState.stop = idx + 1
		}
		if (endState.stop - start < 3) continue
		const candidateEnd = endState.stop
		const region = joinSources(lines.slice(start, candidateEnd), '\n')
		const lineOffsets: number[] = []
		const offAcc = { at: 0 }
		for (let idx = start; idx < candidateEnd; idx += 1) {
			lineOffsets.push(offAcc.at)
			offAcc.at += (lines[idx]?.text.length ?? 0) + 1
		}

		const rawRows: Array<readonly MarkdownSource[]> = []
		const parseState = { offset: 0, lineIndex: start, expectedCols: 0 }
		while (parseState.offset < region.text.length && parseState.lineIndex < candidateEnd) {
			const currentLine = lines[parseState.lineIndex]
			if (currentLine === undefined || isBlankLine(currentLine.text)) break
			if (
				countIndent(currentLine.text) >= 4 ||
				extractHeading(currentLine.text) !== undefined ||
				extractFence(currentLine.text) !== undefined ||
				isThematicBreak(currentLine.text) ||
				isQuote(currentLine.text) ||
				(extractListItem(currentLine.text)?.indent ?? 4) < 4 ||
				extractLayoutPair(currentLine) !== undefined
			) {
				break
			}
			const scanned = scanDelimitedRecord(region, parseState.offset, { delimiter, trim: true })
			if (scanned === undefined || scanned.errors > 0 || scanned.blank) break
			if (scanned.raw.length > 1024) break
			if (!scanned.lastQuoted && matchesFinalCharacter(scanned.raw.trim(), '.?!')) break
			if (delimiter === ',' && scanned.raw.includes(';')) {
				const q = { inQuote: false, skipNext: false, found: false }
				for (let rIdx = 0; rIdx < scanned.raw.length; rIdx += 1) {
					if (q.skipNext) {
						q.skipNext = false
						continue
					}
					const code = scanned.raw.charCodeAt(rIdx)
					if (code === 34) {
						if (!q.inQuote) q.inQuote = true
						else if (scanned.raw.charCodeAt(rIdx + 1) === 34) q.skipNext = true
						else q.inQuote = false
					} else if (code === 59 && !q.inQuote) {
						q.found = true
						break
					}
				}
				if (q.found) break
			}
			if (scanned.cells.length < 2 || scanned.cells.length > 16) break
			if (scanned.cells.some((cell) => cell.text.length > 240)) break
			if (parseState.expectedCols === 0) {
				parseState.expectedCols = scanned.cells.length
			} else if (scanned.cells.length !== parseState.expectedCols) {
				break
			}
			const relStart = parseState.lineIndex - start
			const lineCountScan = { idx: relStart }
			while (
				lineCountScan.idx < lineOffsets.length &&
				(lineOffsets[lineCountScan.idx] ?? region.text.length) < scanned.nextOffset
			) {
				lineCountScan.idx += 1
			}
			const consumedLines = lineCountScan.idx - relStart
			if (consumedLines > 8) break
			const normalizedCells = scanned.cells.map((cell) => {
				if (!cell.text.includes('\n')) return cell
				const parts: MarkdownSource[] = []
				const nlState = { start: 0 }
				for (
					let nl = cell.text.indexOf('\n');
					nl !== -1;
					nl = cell.text.indexOf('\n', nlState.start)
				) {
					const lineEnd = nl > nlState.start && cell.text.charCodeAt(nl - 1) === 13 ? nl - 1 : nl
					parts.push(sliceSource(cell, nlState.start, lineEnd))
					nlState.start = nl + 1
				}
				parts.push(sliceSource(cell, nlState.start, cell.text.length))
				return trimSource(joinSources(parts, ' '))
			})
			rawRows.push(normalizedCells)
			parseState.offset = scanned.nextOffset
			parseState.lineIndex += Math.max(1, consumedLines)
		}
		if (rawRows.length < 3 || parseState.expectedCols < 2) continue
		const header = rawRows[0]
		if (header === undefined) continue
		const bodyRows = rawRows.slice(1)
		const hasNumericValue = bodyRows.some((row) =>
			row.slice(1).some((cell) => LAYOUT_NUMERAL_PATTERN.test(cell.text)),
		)
		if (!hasNumericValue) continue
		return {
			table: {
				structure: 'table',
				format: delimiter === '\t' ? 'tab' : 'comma',
				header,
				rows: bodyRows,
				align: Array.from({ length: parseState.expectedCols }, () => null),
			},
			next: parseState.lineIndex,
		}
	}
	return undefined
}

/**
 * Collects a contiguous pipe-delimited table (GFM delimited or bare multi-row pipe columns) as a
 * `LayoutTable` (`format: 'pipe'`) with exact unwrapped cell `MarkdownSource` provenance.
 *
 * @param lines - Document line sources
 * @param start - Index of the header row
 * @returns Parsed `LayoutTable` and next unconsumed index
 *
 * @example
 * ```ts
 * collectLayoutPipeTable(splitLines('| a | b |\n| - | - |\n| 1 | 2 |'), 0).table.rows.length // 1
 * ```
 */
export function collectLayoutPipeTable(
	lines: readonly MarkdownSource[],
	start: number,
): { readonly table: LayoutTable; readonly next: number } {
	const firstLine = lines[start] ?? { text: '', segments: [] }
	const secondLine = lines[start + 1]
	const hasDelimiter = isTableStart(firstLine.text, secondLine?.text)
	const splitRow =
		hasDelimiter ||
		(matchesOuterPipeRow(firstLine) && secondLine !== undefined && matchesOuterPipeRow(secondLine))
			? splitTableSources
			: splitBarePipeSources
	const header = splitRow(firstLine).map(trimSource)
	const columns = header.length
	const alignList = hasDelimiter ? delimiterToAlignments(secondLine?.text ?? '') : []
	const align = Array.from({ length: columns }, (_, column) => alignList[column] ?? null)
	const rows: Array<readonly MarkdownSource[]> = []
	const bodyStart = hasDelimiter ? start + 2 : start + 1
	const state = { next: bodyStart }
	for (let index = bodyStart; index < lines.length; index += 1) {
		const line = lines[index]
		const rawLine = line?.text ?? ''
		if (!hasDelimiter && rows.length > 0 && !isBlankLine(rawLine) && !rawLine.includes('|')) {
			const prevRow = rows[rows.length - 1]
			const lastCell = prevRow?.[prevRow.length - 1]
			const trimmedCont = rawLine.trim()
			if (
				line !== undefined &&
				prevRow !== undefined &&
				lastCell !== undefined &&
				lastCell.text.length > 0 &&
				!/[.?!;:]$/u.test(lastCell.text) &&
				countIndent(rawLine) < 4 &&
				extractHeading(rawLine) === undefined &&
				extractFence(rawLine) === undefined &&
				!isThematicBreak(rawLine) &&
				!isQuote(rawLine) &&
				extractListItem(rawLine) === undefined &&
				extractOutlineMarker(line) === undefined &&
				extractLayoutPair(line) === undefined &&
				/^[a-z]/u.test(trimmedCont) &&
				trimmedCont.length <= 32 &&
				trimmedCont.split(/\s+/u).length <= 3 &&
				!LAYOUT_SENTENCE_PATTERN.test(trimmedCont) &&
				!matchesLayoutGutter(rawLine) &&
				lastCell.text.length + 1 + trimmedCont.length <= 120
			) {
				rows[rows.length - 1] = [
					...prevRow.slice(0, -1),
					joinSources([lastCell, trimSource(line)], ' '),
				]
				state.next = index + 1
				continue
			}
		}
		const listItem = extractListItem(rawLine)
		const trimmedStart = rawLine.trimStart()
		const isBarePipeListRow =
			!hasDelimiter &&
			rawLine.includes('|') &&
			(trimmedStart.startsWith('- ') || /^\d+[.)]\s/u.test(trimmedStart)) &&
			splitRow(line ?? { text: '', segments: [] }).length === columns
		if (
			isBlankLine(rawLine) ||
			!rawLine.includes('|') ||
			(!hasDelimiter && (rawLine.includes(' :: ') || rawLine.includes(' => '))) ||
			extractHeading(rawLine) !== undefined ||
			extractFence(rawLine) !== undefined ||
			isThematicBreak(rawLine) ||
			isQuote(rawLine) ||
			(listItem !== undefined && listItem.indent < 4 && !isBarePipeListRow)
		) {
			break
		}
		const cells = splitRow(line ?? { text: '', segments: [] })
		if (
			!hasDelimiter &&
			(cells.length !== columns || cells.some((c) => c.text.trim().length > 120))
		) {
			break
		}
		rows.push(
			Array.from({ length: columns }, (_, column) =>
				trimSource(cells[column] ?? { text: '', segments: [] }),
			),
		)
		state.next = index + 1
	}
	return {
		table: { structure: 'table', format: 'pipe', header, rows, align },
		next: state.next,
	}
}

/**
 * Collects a hierarchical run of outline items using column indentation (`indentStack`) and splits
 * contiguous runs whenever `format` or `delimiter` changes at the active level.
 *
 * @param lines - Document line sources
 * @param start - Starting outline line index
 * @param tab - Tab-stop width in columns
 * @param spans - Optional provenance recorder map
 * @returns Collected `LayoutOutline` node and next unconsumed line index
 *
 * @example
 * ```ts
 * collectLayoutOutline(splitLines('- a\n  1. b'), 0, 4).outline.entries.length // 1
 * ```
 */
export function collectLayoutOutline(
	lines: readonly MarkdownSource[],
	start: number,
	tab: number,
	spans?: Map<LayoutTreeNode, MarkdownSpan>,
): { readonly outline: LayoutOutline; readonly next: number } {
	const rootFirst = extractOutlineMarker(lines[start] ?? { text: '', segments: [] }, tab)
	const rootFormat = rootFirst?.marker.format ?? 'bullet'
	const rootDelimiter = rootFirst?.marker.delimiter ?? '-'
	const rootIndent = rootFirst?.marker.indent ?? 0
	const frames: Array<{
		readonly indent: number
		readonly format: OutlineFormat
		readonly delimiter: OutlineDelimiter
		readonly entries: LayoutOutlineEntry[]
		readonly outlineStart: number
	}> = [
		{
			indent: rootIndent,
			format: rootFormat,
			delimiter: rootDelimiter,
			entries: [],
			outlineStart: start,
		},
	]
	const frameEnds: number[] = [start + 1]
	const entryStacks: Array<{
		readonly marker: OutlineMarker
		readonly lines: MarkdownSource[]
		readonly children: LayoutNode[]
		readonly lineStart: number
	}> = []
	const entryEnds: number[] = []
	const cursor = { index: start, finish: start }
	while (cursor.index < lines.length) {
		const line = lines[cursor.index]
		if (line === undefined) break
		if (isBlankLine(line.text)) {
			const gap = { probe: cursor.index + 1 }
			while (gap.probe < lines.length && isBlankLine(lines[gap.probe]?.text ?? '')) gap.probe += 1
			if (gap.probe >= lines.length) break
			const probeLine = lines[gap.probe]
			if (probeLine === undefined) break
			const probeOutline = extractOutlineMarker(probeLine, tab)
			if (probeOutline === undefined) break
			const matchFrame = frames.findLast((f) => f.indent <= probeOutline.marker.indent)
			if (
				matchFrame === undefined ||
				(probeOutline.marker.indent === rootIndent &&
					(probeOutline.marker.format !== rootFormat ||
						probeOutline.marker.delimiter !== rootDelimiter))
			) {
				break
			}
			cursor.index = gap.probe
			continue
		}
		const match = extractOutlineMarker(line, tab)
		if (match === undefined) break
		if (
			match.marker.indent <= rootIndent &&
			(match.marker.format !== rootFormat || match.marker.delimiter !== rootDelimiter)
		) {
			break
		}
		while (frames.length > 1) {
			const topFrame = frames[frames.length - 1]
			if (topFrame === undefined || topFrame.indent <= match.marker.indent) break
			const topEntry = entryStacks.pop()
			const topEntryEnd = entryEnds.pop() ?? cursor.index
			if (topEntry !== undefined) {
				const builtEntry: LayoutOutlineEntry = {
					structure: 'entry',
					marker: topEntry.marker,
					content: unwrapLayoutSources(topEntry.lines),
					children: topEntry.children,
				}
				if (spans !== undefined) {
					const region = joinSources(lines.slice(topEntry.lineStart, topEntryEnd), '\n')
					const span = projectMarkdownSpan(region, 0, region.text.length)
					if (span !== undefined) spans.set(builtEntry, span)
				}
				topFrame.entries.push(builtEntry)
				const frameIdx = frames.length - 1
				frameEnds[frameIdx] = Math.max(frameEnds[frameIdx] ?? topEntryEnd, topEntryEnd)
			}
			const popped = frames.pop()
			const poppedEnd = frameEnds.pop() ?? cursor.index
			const parentEntry = entryStacks[entryStacks.length - 1]
			if (popped !== undefined) {
				const childOutline: LayoutOutline = {
					structure: 'outline',
					format: popped.format,
					delimiter: popped.delimiter,
					entries: popped.entries,
				}
				if (spans !== undefined) {
					const region = joinSources(lines.slice(popped.outlineStart, poppedEnd), '\n')
					const span = projectMarkdownSpan(region, 0, region.text.length)
					if (span !== undefined) spans.set(childOutline, span)
				}
				if (parentEntry !== undefined) parentEntry.children.push(childOutline)
			}
		}
		const currentFrame = frames[frames.length - 1]
		if (currentFrame !== undefined && match.marker.indent > currentFrame.indent) {
			const prevEntry = entryStacks[entryStacks.length - 1]
			if (prevEntry !== undefined) {
				frames.push({
					indent: match.marker.indent,
					format: match.marker.format,
					delimiter: match.marker.delimiter,
					entries: [],
					outlineStart: cursor.index,
				})
				frameEnds.push(cursor.index + 1)
			}
		} else {
			const activeEntry = entryStacks.pop()
			const activeEntryEnd = entryEnds.pop() ?? cursor.index
			const frame = frames[frames.length - 1]
			if (activeEntry !== undefined && frame !== undefined) {
				const builtEntry: LayoutOutlineEntry = {
					structure: 'entry',
					marker: activeEntry.marker,
					content: unwrapLayoutSources(activeEntry.lines),
					children: activeEntry.children,
				}
				if (spans !== undefined) {
					const region = joinSources(lines.slice(activeEntry.lineStart, activeEntryEnd), '\n')
					const span = projectMarkdownSpan(region, 0, region.text.length)
					if (span !== undefined) spans.set(builtEntry, span)
				}
				frame.entries.push(builtEntry)
				const frameIdx = frames.length - 1
				frameEnds[frameIdx] = Math.max(frameEnds[frameIdx] ?? activeEntryEnd, activeEntryEnd)
			}
			if (
				frame !== undefined &&
				(match.marker.format !== frame.format || match.marker.delimiter !== frame.delimiter)
			) {
				break
			}
		}
		const itemLines: MarkdownSource[] = [match.content]
		const itemStart = cursor.index
		const cont = { index: cursor.index + 1 }
		while (cont.index < lines.length) {
			const nextSource = lines[cont.index]
			if (nextSource === undefined || isBlankLine(nextSource.text)) break
			if (
				extractOutlineMarker(nextSource, tab) !== undefined ||
				extractSectionHeader(nextSource, lines[cont.index + 1], tab) !== undefined ||
				extractFence(nextSource.text) !== undefined ||
				isQuote(nextSource.text) ||
				isThematicBreak(nextSource.text)
			) {
				break
			}
			itemLines.push(nextSource)
			cont.index += 1
		}
		entryStacks.push({
			marker: match.marker,
			lines: itemLines,
			children: [],
			lineStart: itemStart,
		})
		entryEnds.push(cont.index)
		for (let i = 0; i < entryEnds.length; i += 1) entryEnds[i] = cont.index
		for (let i = 0; i < frameEnds.length; i += 1) frameEnds[i] = cont.index
		cursor.index = cont.index
		cursor.finish = cont.index
	}
	while (entryStacks.length > 0) {
		const topEntry = entryStacks.pop()
		const topEntryEnd = entryEnds.pop() ?? cursor.finish
		const frame = frames[frames.length - 1]
		if (topEntry !== undefined && frame !== undefined) {
			const builtEntry: LayoutOutlineEntry = {
				structure: 'entry',
				marker: topEntry.marker,
				content: unwrapLayoutSources(topEntry.lines),
				children: topEntry.children,
			}
			if (spans !== undefined) {
				const region = joinSources(lines.slice(topEntry.lineStart, topEntryEnd), '\n')
				const span = projectMarkdownSpan(region, 0, region.text.length)
				if (span !== undefined) spans.set(builtEntry, span)
			}
			frame.entries.push(builtEntry)
			const frameIdx = frames.length - 1
			frameEnds[frameIdx] = Math.max(frameEnds[frameIdx] ?? topEntryEnd, topEntryEnd)
		}
		if (frames.length > 1) {
			const popped = frames.pop()
			const poppedEnd = frameEnds.pop() ?? cursor.finish
			const parentEntry = entryStacks[entryStacks.length - 1]
			if (popped !== undefined) {
				const childOutline: LayoutOutline = {
					structure: 'outline',
					format: popped.format,
					delimiter: popped.delimiter,
					entries: popped.entries,
				}
				if (spans !== undefined) {
					const region = joinSources(lines.slice(popped.outlineStart, poppedEnd), '\n')
					const span = projectMarkdownSpan(region, 0, region.text.length)
					if (span !== undefined) spans.set(childOutline, span)
				}
				if (parentEntry !== undefined) parentEntry.children.push(childOutline)
			}
		}
	}
	const poppedRoot = frames.pop()
	const poppedRootEnd = frameEnds.pop() ?? cursor.finish
	const rootOutline: LayoutOutline =
		poppedRoot === undefined
			? { structure: 'outline', format: rootFormat, delimiter: rootDelimiter, entries: [] }
			: {
					structure: 'outline',
					format: poppedRoot.format,
					delimiter: poppedRoot.delimiter,
					entries: poppedRoot.entries,
				}
	if (poppedRoot !== undefined && spans !== undefined) {
		const region = joinSources(lines.slice(poppedRoot.outlineStart, poppedRootEnd), '\n')
		const span = projectMarkdownSpan(region, 0, region.text.length)
		if (span !== undefined) spans.set(rootOutline, span)
	}
	return { outline: rootOutline, next: cursor.finish }
}

/**
 * Collects a standalone two-line blank-line-delimited `LayoutCard` (concise label immediately
 * above its concise value) starting at `start`, or `undefined` when boundaries or shapes differ.
 *
 * @param lines - Document line sources
 * @param start - Candidate card label line index
 * @param tab - Tab-stop width in columns
 * @returns Parsed `LayoutCard` and next unconsumed index, or `undefined`
 *
 * @example
 * ```ts
 * collectLayoutCard(splitLines('Status\nReady'), 0, 4)?.card.structure // 'card'
 * ```
 */
export function collectLayoutCard(
	lines: readonly MarkdownSource[],
	start: number,
	tab = DEFAULT_LAYOUT_TAB,
): { readonly card: LayoutCard; readonly next: number } | undefined {
	if (start > 0 && !isBlankLine(lines[start - 1]?.text ?? '')) return undefined
	const labelLine = lines[start]
	const middleLine = lines[start + 1]
	if (labelLine === undefined || middleLine === undefined || isBlankLine(labelLine.text)) {
		return undefined
	}
	const hasBlankGap = isBlankLine(middleLine.text)
	const valueIndex = hasBlankGap ? start + 2 : start + 1
	const valueLine = lines[valueIndex]
	const afterLine = lines[valueIndex + 1]
	if (valueLine === undefined || isBlankLine(valueLine.text)) return undefined
	if (afterLine !== undefined && !isBlankLine(afterLine.text)) return undefined
	if (!isLayoutLabel(labelLine.text)) return undefined
	if (
		extractSectionHeader(labelLine, hasBlankGap ? undefined : valueLine, tab) !== undefined ||
		extractOutlineMarker(labelLine, tab) !== undefined ||
		extractFence(labelLine.text) !== undefined ||
		isQuote(labelLine.text) ||
		isThematicBreak(labelLine.text)
	) {
		return undefined
	}
	const trimmedValue = valueLine.text.trim()
	if (
		trimmedValue.length === 0 ||
		trimmedValue.length > 64 ||
		extractSectionHeader(valueLine, undefined, tab) !== undefined ||
		extractOutlineMarker(valueLine, tab) !== undefined ||
		extractFence(valueLine.text) !== undefined ||
		isQuote(valueLine.text) ||
		isThematicBreak(valueLine.text) ||
		extractLayoutPair(valueLine) !== undefined ||
		/[.?!;]$/.test(trimmedValue)
	) {
		return undefined
	}
	if (
		hasBlankGap &&
		(!LAYOUT_QUANTITY_PATTERN.test(trimmedValue) ||
			trimmedValue.split(/\s+/).length > 4 ||
			LAYOUT_SENTENCE_PATTERN.test(trimmedValue))
	) {
		return undefined
	}
	return {
		card: {
			structure: 'card',
			label: trimSource(labelLine),
			value: trimSource(valueLine),
		},
		next: valueIndex + 1,
	}
}

/**
 * Lists the direct structural child nodes of a {@link LayoutTreeNode} in traversal order.
 *
 * @param node - Layout tree node to inspect
 * @returns Direct descendant `LayoutTreeNode` list
 *
 * @example
 * ```ts
 * listLayoutChildren({ structure: 'rule' }) // []
 * ```
 */
export function listLayoutChildren(node: LayoutTreeNode): readonly LayoutTreeNode[] {
	switch (node.structure) {
		case 'document':
		case 'section':
		case 'quote':
			return node.children
		case 'outline':
			return node.entries
		case 'entry':
			return node.children
		default:
			return []
	}
}

/**
 * Walks every node of a {@link LayoutTreeNode} in pre-order depth-first sequence without risking
 * call-stack overflow, stopping descent at {@link MARKDOWN_MAX_DEPTH}.
 *
 * @param node - Root layout tree node
 * @param visit - Visitor callback invoked once per visited node
 *
 * @example
 * ```ts
 * const seen: string[] = []
 * walkLayoutNodes({ structure: 'document', children: [{ structure: 'rule' }] }, (n) => seen.push(n.structure))
 * seen // ['document', 'rule']
 * ```
 */
export function walkLayoutNodes(node: LayoutTreeNode, visit: (node: LayoutTreeNode) => void): void {
	const stack: Array<{ readonly node: LayoutTreeNode; readonly depth: number }> = [
		{ node, depth: 0 },
	]
	while (stack.length > 0) {
		const frame = stack.pop()
		if (frame === undefined) continue
		visit(frame.node)
		if (frame.depth >= MARKDOWN_MAX_DEPTH) continue
		const children = listLayoutChildren(frame.node)
		for (let index = children.length - 1; index >= 0; index -= 1) {
			const child = children[index]
			if (child !== undefined) stack.push({ node: child, depth: frame.depth + 1 })
		}
	}
}

/**
 * Extracts plain text from any {@link LayoutTreeNode} iteratively, joining structural sections,
 * outline entries, tables, cards, pairs, stacked blocks, code blocks, quotes, and paragraphs.
 *
 * @param node - Root layout tree node
 * @returns Plain-text projection
 *
 * @example
 * ```ts
 * flattenLayoutText({ structure: 'paragraph', source: { text: 'hello', segments: [] } }) // 'hello'
 * ```
 */
export function flattenLayoutText(node: LayoutTreeNode): string {
	const chunks: string[] = []
	walkLayoutNodes(node, (current) => {
		switch (current.structure) {
			case 'section':
				chunks.push(current.title.text)
				break
			case 'entry':
				chunks.push(`${current.marker.text} ${current.content.text}`.trim())
				break
			case 'table':
				chunks.push(current.header.map((c) => c.text).join(' | '))
				for (const row of current.rows) chunks.push(row.map((c) => c.text).join(' | '))
				break
			case 'card':
				chunks.push(`${current.label.text}: ${current.value.text}`)
				break
			case 'pair':
				chunks.push(`${current.label.text}: ${current.value.text}`)
				break
			case 'stacked':
				for (const entry of current.entries) chunks.push(`${entry.label.text}: ${entry.value.text}`)
				break
			case 'paragraph':
			case 'code':
				chunks.push(current.source.text)
				break
		}
	})
	return chunks.join('\n')
}
