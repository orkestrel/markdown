import type {
	BlockNode,
	CSVLayoutOptions,
	CSVLayoutResult,
	FenceBlock,
	InlineNode,
	LayoutCode,
	LayoutDocument,
	LayoutNode,
	LayoutOptions,
	LayoutParagraph,
	LayoutParseResult,
	LayoutQuote,
	LayoutRule,
	LayoutSection,
	LayoutTable,
	LayoutTreeNode,
	LinkResource,
	MarkdownDocument,
	MarkdownNode,
	MarkdownParseResult,
	MarkdownSource,
	MarkdownSpan,
} from './types.js'
import { pickDefined } from '@orkestrel/contract'
import { CSVError, resolveParseOptions } from '@orkestrel/csv'
import {
	coalesceText,
	collectLayoutCard,
	collectLayoutCommaTable,
	collectLayoutDefinitions,
	collectLayoutOutline,
	collectLayoutPipeTable,
	collectLayoutStacked,
	collectLayoutWhitespaceTable,
	collectList,
	collectTable,
	computeColumnIndent,
	deferInline,
	drainInlines,
	extractFence,
	extractHTMLCondition,
	extractHeading,
	extractLayoutPair,
	extractListItem,
	extractOutlineMarker,
	extractSectionHeader,
	extractSetextLevel,
	isBarePipeTableStart,
	isBlankLine,
	isFenceClose,
	isQuote,
	isTableStart,
	isThematicBreak,
	joinSources,
	listChildren,
	matchesBlockGap,
	matchesHTMLClose,
	normalizeLinkLabel,
	normalizeParagraphLine,
	projectMarkdownSpan,
	scanDelimitedRecord,
	scanInline,
	scanLinkDefinition,
	scanLayoutStacked,
	sliceSource,
	splitLines,
	startsBlock,
	stripQuote,
	unwrapLayoutSources,
} from './helpers.js'
import { DEFAULT_LAYOUT_TAB, MARKDOWN_MAX_DEPTH } from './constants.js'
import { MarkdownLineIterator } from './MarkdownLineIterator.js'

/**
 * Parses a run of markdown lines into a block AST, recursing into nested
 * blockquotes, list items, and depth-capped degrade paragraphs.
 *
 * @param lines - The markdown lines to parse.
 * @param depth - The current recursion depth (blockquotes/lists increment it).
 * @param spans - The optional operation-owned node span recorder.
 * @param end - The original-source end of this line run, including a removed terminator.
 * @param definitions - Optional link resources by `normalizeLinkLabel` key; receives each
 *   definition the lines hold, and the first one of a label stays.
 * @param tasks - The caller's deferred inline content; when absent, inline content is scanned
 *   here after the last block.
 * @param gaps - The optional caller-owned set of block lists; receives the returned list when a
 *   blank line stands between two of its blocks.
 * @returns The parsed block nodes.
 *
 * @example
 * ```ts
 * parseBlocks(splitLines('# Hi'), 0) // [{ element: 'heading', level: 1, children: [...] }]
 * ```
 */
export function parseBlocks(
	lines: readonly MarkdownSource[],
	depth: number,
	spans?: Map<MarkdownNode, MarkdownSpan>,
	end?: number,
	definitions?: Map<string, LinkResource>,
	tasks?: Map<InlineNode[], MarkdownSource>,
	gaps?: Set<readonly BlockNode[]>,
): readonly BlockNode[] {
	const text = lines.map((line) => line.text)
	if (depth >= MARKDOWN_MAX_DEPTH) {
		if (lines.length === 0) return []
		const source = joinSources(lines, '\n')
		const inline: InlineNode = { element: 'text', value: source.text }
		const paragraph: BlockNode = { element: 'paragraph', children: [inline] }
		if (spans !== undefined) {
			const span = projectMarkdownSpan(source, 0, source.text.length)
			if (span !== undefined) {
				spans.set(inline, span)
				spans.set(paragraph, span)
			}
		}
		return [paragraph]
	}
	const resources = definitions ?? new Map<string, LinkResource>()
	const queue = tasks ?? new Map<InlineNode[], MarkdownSource>()
	const blocks: BlockNode[] = []
	const indices = new MarkdownLineIterator(lines.keys())
	const gap = { blank: false }
	indices.reduce((index, step) => {
		if (step < index) return index
		const line = text[index] ?? ''
		if (isBlankLine(line)) {
			gap.blank = blocks.length > 0
			return index + 1
		}
		if (gap.blank) gaps?.add(blocks)
		gap.blank = false
		const fence = extractFence(line)
		if (fence) {
			const start = index
			const body: Array<readonly [number, boolean, MarkdownSource | undefined]> = []
			for (const cursor of indices) {
				const closed = isFenceClose(text[cursor] ?? '', fence.marker)
				body.push([cursor, closed, closed ? undefined : lines[cursor]])
				if (closed) break
			}
			const closed = body.at(-1)?.[1] ?? false
			const next = (body.at(-1)?.[0] ?? index) + 1
			const node: BlockNode = {
				element: 'fence',
				...(fence.lang === undefined ? {} : { lang: fence.lang }),
				...(fence.meta === undefined ? {} : { meta: fence.meta }),
				code: joinSources(
					body.flatMap(([, , source]) => (source === undefined ? [] : [source])),
					'\n',
				).text,
			}
			if (spans !== undefined) {
				const source = joinSources(lines.slice(start, next), '\n')
				const span = projectMarkdownSpan(source, 0, source.text.length)
				if (span !== undefined)
					spans.set(node, !closed && end !== undefined ? { start: span.start, end } : span)
			}
			blocks.push(node)
			return next
		}
		if (isThematicBreak(line)) {
			const node: BlockNode = { element: 'rule' }
			if (spans !== undefined) {
				const source = lines[index]
				const span =
					source === undefined ? undefined : projectMarkdownSpan(source, 0, source.text.length)
				if (span !== undefined) spans.set(node, span)
			}
			blocks.push(node)
			return index + 1
		}
		const heading = extractHeading(line)
		if (heading) {
			const source = lines[index]
			const content =
				source === undefined
					? { text: heading.text, segments: [] }
					: sliceSource(source, heading.offset, heading.offset + heading.text.length)
			const node: BlockNode = {
				element: 'heading',
				level: heading.level,
				children: deferInline(content, queue),
			}
			if (spans !== undefined) {
				const span =
					source === undefined ? undefined : projectMarkdownSpan(source, 0, source.text.length)
				if (span !== undefined) spans.set(node, span)
			}
			blocks.push(node)
			return index + 1
		}
		if (isQuote(line)) {
			const start = index
			const first = lines[index]
			const quoted: Array<readonly [number, MarkdownSource]> =
				first === undefined ? [] : [[index, stripQuote(first)]]
			while (indices.value !== undefined && isQuote(text[indices.value] ?? '')) {
				const cursor = indices.next().value
				if (cursor === undefined) break
				const quotedLine = lines[cursor]
				if (quotedLine === undefined) break
				quoted.push([cursor, stripQuote(quotedLine)])
			}
			const next = quoted.length === 0 ? index : (quoted.at(-1)?.[0] ?? index) + 1
			const span =
				spans !== undefined || (next === lines.length && end !== undefined)
					? projectMarkdownSpan(
							joinSources(lines.slice(start, next), '\n'),
							0,
							joinSources(lines.slice(start, next), '\n').text.length,
						)
					: undefined
			const node: BlockNode = {
				element: 'blockquote',
				children: parseBlocks(
					quoted.map(([, quotedLine]) => quotedLine),
					depth + 1,
					spans,
					next === lines.length && end !== undefined ? end : span?.end,
					resources,
					queue,
				),
			}
			if (spans !== undefined && span !== undefined) spans.set(node, span)
			blocks.push(node)
			return next
		}
		const condition = extractHTMLCondition(line)
		// A table can interrupt a paragraph, and a complete tag cannot.
		const header =
			condition === 'complete' &&
			['paragraph', 'definition'].includes(blocks.at(-1)?.element ?? '') &&
			!isBlankLine(text[index - 1] ?? '') &&
			isTableStart(line, text[index + 1])
		if (condition !== undefined && !header) {
			const state = { last: index, next: index + 1, closed: matchesHTMLClose(line, condition) }
			while (!state.closed && indices.value !== undefined) {
				const cursor = indices.next().value
				if (cursor === undefined) break
				const current = text[cursor] ?? ''
				state.next = cursor + 1
				state.closed = matchesHTMLClose(current, condition)
				gap.blank = state.closed && matchesHTMLClose(current, 'block')
				if (!matchesHTMLClose(current, 'block')) state.last = cursor
			}
			const source = joinSources(lines.slice(index, state.last + 1), '\n')
			const node: BlockNode = { element: 'html', value: source.text }
			if (spans !== undefined) {
				const span = projectMarkdownSpan(source, 0, source.text.length)
				if (span !== undefined) spans.set(node, span)
			}
			blocks.push(node)
			return state.next
		}
		if (isTableStart(line, text[index + 1])) {
			const table = collectTable(lines, index, spans, resources, queue)
			blocks.push(table.node)
			return table.next
		}
		const listItem = extractListItem(line)
		if (listItem !== undefined && listItem.indent < 4) {
			const list = collectList(lines, index, depth, spans, end, resources, queue)
			blocks.push(list.node)
			return list.next
		}
		const start = index
		const paragraph: Array<readonly [number, MarkdownSource | undefined]> = [[index, lines[index]]]
		while (
			indices.value !== undefined &&
			!isBlankLine(text[indices.value] ?? '') &&
			extractSetextLevel(text[indices.value] ?? '') === undefined &&
			!startsBlock(text, indices.value)
		) {
			const cursor = indices.next().value
			if (cursor === undefined) break
			paragraph.push([cursor, lines[cursor]])
		}
		const afterPara = (paragraph.at(-1)?.[0] ?? index) + 1
		const content = paragraph.flatMap(([, source]) => (source === undefined ? [] : [source]))
		const joined = joinSources(
			content.map((paragraphLine, position) =>
				normalizeParagraphLine(paragraphLine, position < content.length - 1),
			),
			'\n',
		)
		const state = { offset: 0, line: start }
		while (state.offset < joined.text.length && computeColumnIndent(line) < 4) {
			const definition = scanLinkDefinition(joined.text, state.offset)
			if (definition === undefined) break
			const { end: finish, label, ...resource } = definition
			const key = normalizeLinkLabel(label)
			if (!resources.has(key)) resources.set(key, resource)
			const node: BlockNode = { element: 'definition', label, ...resource }
			const next =
				finish === joined.text.length
					? afterPara
					: state.line + joined.text.slice(state.offset, finish).split('\n').length - 1
			if (spans !== undefined) {
				const region = joinSources(lines.slice(state.line, next), '\n')
				const span = projectMarkdownSpan(region, 0, region.text.length)
				if (span !== undefined) spans.set(node, span)
			}
			blocks.push(node)
			state.offset = finish
			state.line = next
		}
		// A line under a paragraph that holds only definitions underlines nothing.
		if (state.offset > 0 && state.offset >= joined.text.length) return afterPara
		const source = sliceSource(joined, state.offset, joined.text.length)
		const setextLevel =
			indices.value === afterPara ? extractSetextLevel(text[afterPara] ?? '') : undefined
		if (setextLevel !== undefined) indices.next()
		const next = setextLevel === undefined ? afterPara : afterPara + 1
		const children = deferInline(source, queue)
		const node: BlockNode =
			setextLevel === undefined
				? { element: 'paragraph', children }
				: { element: 'heading', level: setextLevel, children }
		if (spans !== undefined) {
			const region = joinSources(lines.slice(state.line, next), '\n')
			const span = projectMarkdownSpan(region, 0, region.text.length)
			if (span !== undefined) spans.set(node, span)
		}
		const before = blocks.at(-1)
		// The inline phase runs later, so the heading that the gap rule reads holds its plain source.
		if (
			gaps !== undefined &&
			before !== undefined &&
			node.element === 'heading' &&
			matchesBlockGap(before, { ...node, children: [{ element: 'text', value: source.text }] })
		)
			gaps.add(blocks)
		blocks.push(node)
		return next
	}, 0)
	if (tasks === undefined) drainInlines(queue, resources, spans)
	return blocks
}

/**
 * Parses a markdown string into a typed {@link MarkdownDocument} AST through the
 * block phase — the document half of what {@link parseMarkdownProvenance} returns. Malformed
 * markdown degrades to literal text, so the parse never throws.
 *
 * @param markdown - The markdown source to parse.
 * @returns The parsed document.
 *
 * @example
 * ```ts
 * parseMarkdown('# Hi') // { element: 'document', children: [{ element: 'heading', ... }] }
 * ```
 */
export function parseMarkdown(markdown: string): MarkdownDocument {
	return {
		element: 'document',
		children: parseBlocks(splitLines(markdown), 0),
	}
}

/**
 * Parses a markdown string into a document and its original-source spans. Malformed
 * markdown degrades to literal text, so the parse never throws.
 *
 * @param markdown - The markdown source to parse.
 * @returns The parsed document and its node-identity span map.
 *
 * @remarks
 * Parsing inserts into a scratch memo. The returned map contains only nodes of the
 * final document, each after its descendants, enumerated without the public walk's depth cap.
 *
 * @example
 * ```ts
 * const [document, spans] = parseMarkdownProvenance('# Hi')
 * spans.get(document) // { start: 0, end: 4 }
 * ```
 */
export function parseMarkdownProvenance(markdown: string): MarkdownParseResult {
	const memo = new Map<MarkdownNode, MarkdownSpan>()
	const document: MarkdownDocument = {
		element: 'document',
		children: parseBlocks(splitLines(markdown), 0, memo, markdown.length),
	}
	memo.set(document, { start: 0, end: markdown.length })
	const spans = new Map<MarkdownNode, MarkdownSpan>()
	const stack: Array<{ readonly node: MarkdownNode; readonly expanded: boolean }> = [
		{ node: document, expanded: false },
	]
	while (stack.length > 0) {
		const frame = stack.pop()
		if (frame === undefined) break
		if (frame.expanded) {
			const span = memo.get(frame.node)
			if (span !== undefined) spans.set(frame.node, span)
			continue
		}
		stack.push({ node: frame.node, expanded: true })
		for (const child of listChildren(frame.node).toReversed())
			stack.push({ node: child, expanded: false })
	}
	return [document, spans]
}

/**
 * Parses inline markdown text (emphasis, struck text, code spans, links, images, and
 * hard breaks) into inline AST nodes, coalescing adjacent text runs and reading no block
 * structure. Malformed markdown degrades to literal text, so the parse never throws.
 *
 * @param text - The inline markdown text to parse.
 * @returns The parsed inline nodes.
 *
 * @example
 * ```ts
 * parseInline('a *b*') // [{ element: 'text', value: 'a ' }, { element: 'emphasis', ... }]
 * ```
 */
export function parseInline(text: string): readonly InlineNode[] {
	return coalesceText(scanInline(text, 0, text.length))
}

/**
 * Parses a whole string as a single closed fenced code block, rejecting surrounding non-blank lines,
 * unclosed fences, and 4-space or tab-indented fence lines.
 *
 * @param text - The raw text to parse as one fenced code block.
 * @returns The parsed fence block, or `undefined` when the input is not a single closed fence.
 *
 * @example
 * ```ts
 * parseFence('```ts\nconst x = 1\n```') // { language: 'ts', text: 'const x = 1' }
 * ```
 */
export function parseFence(text: string): FenceBlock | undefined {
	const lines = text.split(/\r?\n/u)
	const first = lines.findIndex((line) => !isBlankLine(line))
	if (first === -1) return undefined
	const last = lines.findLastIndex((line) => !isBlankLine(line))
	const openerLine = lines[first]
	if (openerLine === undefined || /^(?:[ ]{4}|\t)/u.test(openerLine)) return undefined
	const opener = extractFence(openerLine)
	if (opener === undefined) return undefined
	const bodyOffset = first + 1
	const relativeClose = lines
		.slice(bodyOffset, last + 1)
		.findIndex((line) => !/^(?:[ ]{4}|\t)/u.test(line) && isFenceClose(line, opener.marker))
	if (relativeClose === -1) return undefined
	const close = bodyOffset + relativeClose
	if (close < last) return undefined
	return {
		...(opener.lang === undefined ? {} : { language: opener.lang }),
		text: lines.slice(bodyOffset, close).join('\n'),
	}
}

/**
 * Parses a slice of layout line sources into structured {@link LayoutNode} blocks with section
 * hierarchy, nested outlines, tables, cards, key-value pairs, stacked declarations, verbatim
 * code, quotes, thematic breaks, and unwrapped flowing paragraphs.
 *
 * @param lines - Line sources carrying original UTF-16 coordinates
 * @param depth - Current nesting depth (capped at {@link MARKDOWN_MAX_DEPTH})
 * @param tab - Tab-stop width in columns
 * @param spans - Optional provenance map recording UTF-16 spans for every emitted node
 * @returns Parsed `LayoutNode` sequence
 *
 * @example
 * ```ts
 * parseLayoutBlocks(splitLines('# Title\n\nBody text'), 0, 4).length // 1
 * ```
 */
export function parseLayoutBlocks(
	lines: readonly MarkdownSource[],
	depth: number,
	tab = DEFAULT_LAYOUT_TAB,
	spans?: Map<LayoutTreeNode, MarkdownSpan>,
): readonly LayoutNode[] {
	if (depth >= MARKDOWN_MAX_DEPTH) {
		if (lines.length === 0) return []
		const degraded: LayoutParagraph = {
			structure: 'paragraph',
			source: joinSources(lines, '\n'),
		}
		if (spans !== undefined) {
			const span = projectMarkdownSpan(degraded.source, 0, degraded.source.text.length)
			if (span !== undefined) spans.set(degraded, span)
		}
		return [degraded]
	}
	const consumed = depth === 0 ? collectLayoutDefinitions(lines) : new Set<number>()
	const rootChildren: LayoutNode[] = []
	const sectionStack: Array<{
		readonly level: number
		readonly marker: MarkdownSource | undefined
		readonly title: MarkdownSource
		readonly children: LayoutNode[]
		readonly startLine: number
		readonly endBox: { value: number }
	}> = []
	const cursor = { index: 0 }
	// The line that ends a paragraph keeps the readings its lookahead made, so the block dispatch
	// for that line reuses them. A recorded line is never a fence, a thematic break, or a quote.
	const ahead: {
		entry:
			| {
					readonly index: number
					readonly header: ReturnType<typeof extractSectionHeader>
					readonly piped: boolean
					readonly comma: ReturnType<typeof collectLayoutCommaTable>
					readonly outlined: boolean
					readonly pair: ReturnType<typeof extractLayoutPair>
			  }
			| undefined
	} = { entry: undefined }
	while (cursor.index < lines.length) {
		const line = lines[cursor.index]
		if (line === undefined || isBlankLine(line.text) || consumed.has(cursor.index)) {
			cursor.index += 1
			continue
		}
		const known = ahead.entry?.index === cursor.index ? ahead.entry : undefined
		const fence = known === undefined ? extractFence(line.text) : undefined
		if (fence !== undefined) {
			const body: MarkdownSource[] = []
			const scan = { endLine: cursor.index + 1 }
			while (scan.endLine < lines.length) {
				const candidate = lines[scan.endLine]
				if (candidate === undefined) break
				if (isFenceClose(candidate.text, fence.marker)) {
					scan.endLine += 1
					break
				}
				body.push(candidate)
				scan.endLine += 1
			}
			const codeNode: LayoutCode = {
				structure: 'code',
				...(fence.lang === undefined ? {} : { lang: fence.lang }),
				source: joinSources(body, '\n'),
			}
			if (spans !== undefined) {
				const region = joinSources(lines.slice(cursor.index, scan.endLine), '\n')
				const span = projectMarkdownSpan(region, 0, region.text.length)
				if (span !== undefined) spans.set(codeNode, span)
			}
			const activeSection = sectionStack[sectionStack.length - 1]
			if (activeSection !== undefined) {
				activeSection.children.push(codeNode)
				for (const s of sectionStack) s.endBox.value = scan.endLine
			} else {
				rootChildren.push(codeNode)
			}
			cursor.index = scan.endLine
			continue
		}
		if (known === undefined && isThematicBreak(line.text)) {
			const ruleNode: LayoutRule = { structure: 'rule' }
			if (spans !== undefined) {
				const span = projectMarkdownSpan(line, 0, line.text.length)
				if (span !== undefined) spans.set(ruleNode, span)
			}
			const activeSection = sectionStack[sectionStack.length - 1]
			if (activeSection !== undefined) {
				activeSection.children.push(ruleNode)
				for (const s of sectionStack) s.endBox.value = cursor.index + 1
			} else {
				rootChildren.push(ruleNode)
			}
			cursor.index += 1
			continue
		}
		if (known === undefined && isQuote(line.text)) {
			const start = cursor.index
			const quoted: MarkdownSource[] = []
			while (cursor.index < lines.length) {
				const q = lines[cursor.index]
				if (q === undefined || !isQuote(q.text)) break
				const marker = /^\s{0,3}>\s?/.exec(q.text)?.[0] ?? ''
				quoted.push(sliceSource(q, marker.length, q.text.length))
				cursor.index += 1
			}
			const quoteNode: LayoutQuote = {
				structure: 'quote',
				children: parseLayoutBlocks(quoted, depth + 1, tab, spans),
			}
			if (spans !== undefined) {
				const region = joinSources(lines.slice(start, cursor.index), '\n')
				const span = projectMarkdownSpan(region, 0, region.text.length)
				if (span !== undefined) spans.set(quoteNode, span)
			}
			const activeSection = sectionStack[sectionStack.length - 1]
			if (activeSection !== undefined) {
				activeSection.children.push(quoteNode)
				for (const s of sectionStack) s.endBox.value = cursor.index
			} else {
				rootChildren.push(quoteNode)
			}
			continue
		}
		const sectionHeader =
			known === undefined ? extractSectionHeader(line, lines[cursor.index + 1], tab) : known.header
		if (sectionHeader !== undefined) {
			while (sectionStack.length > 0) {
				const top = sectionStack[sectionStack.length - 1]
				if (top === undefined || top.level < sectionHeader.level) break
				sectionStack.pop()
				const built: LayoutSection = {
					structure: 'section',
					level: top.level,
					...(top.marker === undefined ? {} : { marker: top.marker }),
					title: top.title,
					children: top.children,
				}
				if (spans !== undefined) {
					const region = joinSources(lines.slice(top.startLine, top.endBox.value), '\n')
					const span = projectMarkdownSpan(region, 0, region.text.length)
					if (span !== undefined) spans.set(built, span)
				}
				const parent = sectionStack[sectionStack.length - 1]
				if (parent !== undefined) parent.children.push(built)
				else rootChildren.push(built)
			}
			sectionStack.push({
				level: sectionHeader.level,
				marker: sectionHeader.marker,
				title: sectionHeader.title,
				children: [],
				startLine: cursor.index,
				endBox: { value: cursor.index + sectionHeader.consumed },
			})
			for (let sIdx = 0; sIdx < sectionStack.length - 1; sIdx += 1) {
				const outer = sectionStack[sIdx]
				if (outer !== undefined) outer.endBox.value = cursor.index + sectionHeader.consumed
			}
			cursor.index += sectionHeader.consumed
			continue
		}
		const piped =
			known?.piped ??
			(isTableStart(line.text, lines[cursor.index + 1]?.text) ||
				isBarePipeTableStart(lines, cursor.index))
		if (piped) {
			const start = cursor.index
			const pipeTable = collectLayoutPipeTable(lines, start)
			if (spans !== undefined) {
				const region = joinSources(lines.slice(start, pipeTable.next), '\n')
				const span = projectMarkdownSpan(region, 0, region.text.length)
				if (span !== undefined) spans.set(pipeTable.table, span)
			}
			const activeSection = sectionStack[sectionStack.length - 1]
			if (activeSection !== undefined) {
				activeSection.children.push(pipeTable.table)
				for (const s of sectionStack) s.endBox.value = pipeTable.next
			} else {
				rootChildren.push(pipeTable.table)
			}
			cursor.index = pipeTable.next
			continue
		}
		const wsTable = collectLayoutWhitespaceTable(lines, cursor.index, tab)
		if (wsTable !== undefined) {
			const start = cursor.index
			if (spans !== undefined) {
				const region = joinSources(lines.slice(start, wsTable.next), '\n')
				const span = projectMarkdownSpan(region, 0, region.text.length)
				if (span !== undefined) spans.set(wsTable.table, span)
			}
			const activeSection = sectionStack[sectionStack.length - 1]
			if (activeSection !== undefined) {
				activeSection.children.push(wsTable.table)
				for (const s of sectionStack) s.endBox.value = wsTable.next
			} else {
				rootChildren.push(wsTable.table)
			}
			cursor.index = wsTable.next
			continue
		}
		const commaTable =
			known === undefined ? collectLayoutCommaTable(lines, cursor.index) : known.comma
		if (commaTable !== undefined) {
			const start = cursor.index
			if (spans !== undefined) {
				const region = joinSources(lines.slice(start, commaTable.next), '\n')
				const span = projectMarkdownSpan(region, 0, region.text.length)
				if (span !== undefined) spans.set(commaTable.table, span)
			}
			const activeSection = sectionStack[sectionStack.length - 1]
			if (activeSection !== undefined) {
				activeSection.children.push(commaTable.table)
				for (const s of sectionStack) s.endBox.value = commaTable.next
			} else {
				rootChildren.push(commaTable.table)
			}
			cursor.index = commaTable.next
			continue
		}
		const outlined =
			known === undefined ? extractOutlineMarker(line, tab) !== undefined : known.outlined
		if (outlined) {
			const collected = collectLayoutOutline(lines, cursor.index, tab, spans)
			const activeSection = sectionStack[sectionStack.length - 1]
			if (activeSection !== undefined) {
				activeSection.children.push(collected.outline)
				for (const s of sectionStack) s.endBox.value = collected.next
			} else {
				rootChildren.push(collected.outline)
			}
			cursor.index = collected.next
			continue
		}
		// The whitespace probe above already failed here; it settles the stacked guard only at the
		// default tab stop, which is the one that guard measures with.
		const stacked =
			tab === DEFAULT_LAYOUT_TAB
				? scanLayoutStacked(lines, cursor.index)
				: collectLayoutStacked(lines, cursor.index)
		if (stacked !== undefined) {
			const start = cursor.index
			if (spans !== undefined) {
				const region = joinSources(lines.slice(start, stacked.next), '\n')
				const span = projectMarkdownSpan(region, 0, region.text.length)
				if (span !== undefined) spans.set(stacked.stacked, span)
			}
			const activeSection = sectionStack[sectionStack.length - 1]
			if (activeSection !== undefined) {
				activeSection.children.push(stacked.stacked)
				for (const s of sectionStack) s.endBox.value = stacked.next
			} else {
				rootChildren.push(stacked.stacked)
			}
			cursor.index = stacked.next
			continue
		}
		const card = collectLayoutCard(lines, cursor.index, tab)
		if (card !== undefined) {
			const start = cursor.index
			if (spans !== undefined) {
				const region = joinSources(lines.slice(start, card.next), '\n')
				const span = projectMarkdownSpan(region, 0, region.text.length)
				if (span !== undefined) spans.set(card.card, span)
			}
			const activeSection = sectionStack[sectionStack.length - 1]
			if (activeSection !== undefined) {
				activeSection.children.push(card.card)
				for (const s of sectionStack) s.endBox.value = card.next
			} else {
				rootChildren.push(card.card)
			}
			cursor.index = card.next
			continue
		}
		const pair = known === undefined ? extractLayoutPair(line) : known.pair
		if (pair !== undefined) {
			if (spans !== undefined) {
				const span = projectMarkdownSpan(line, 0, line.text.length)
				if (span !== undefined) spans.set(pair, span)
			}
			const activeSection = sectionStack[sectionStack.length - 1]
			if (activeSection !== undefined) {
				activeSection.children.push(pair)
				for (const s of sectionStack) s.endBox.value = cursor.index + 1
			} else {
				rootChildren.push(pair)
			}
			cursor.index += 1
			continue
		}
		const start = cursor.index
		const paraLines: MarkdownSource[] = [line]
		cursor.index += 1
		while (cursor.index < lines.length) {
			if (consumed.has(cursor.index)) break
			const candidate = lines[cursor.index]
			if (candidate === undefined || isBlankLine(candidate.text)) break
			if (
				extractFence(candidate.text) !== undefined ||
				isThematicBreak(candidate.text) ||
				isQuote(candidate.text)
			) {
				break
			}
			const nextHeader = extractSectionHeader(candidate, lines[cursor.index + 1], tab)
			const nextPiped =
				nextHeader === undefined &&
				(isTableStart(candidate.text, lines[cursor.index + 1]?.text) ||
					isBarePipeTableStart(lines, cursor.index))
			const nextComma =
				nextHeader === undefined && !nextPiped
					? collectLayoutCommaTable(lines, cursor.index)
					: undefined
			const nextOutlined =
				nextHeader === undefined &&
				!nextPiped &&
				nextComma === undefined &&
				extractOutlineMarker(candidate, tab) !== undefined
			const settled =
				nextHeader !== undefined || nextPiped || nextComma !== undefined || nextOutlined
			const nextPair = settled ? undefined : extractLayoutPair(candidate)
			const prevTrimmed = (paraLines[paraLines.length - 1]?.text ?? '').trim()
			const interrupting =
				nextPair !== undefined &&
				(nextPair.direction === 'rotated' ||
					prevTrimmed.length === 0 ||
					/[.?!;]$/.test(prevTrimmed) ||
					(prevTrimmed.endsWith(':') || prevTrimmed.endsWith('=')
						? !/^[a-z0-9(+-]/u.test(candidate.text.trim())
						: !/^[a-z]/u.test(candidate.text.trim())))
			if (settled || interrupting) {
				ahead.entry = {
					index: cursor.index,
					header: nextHeader,
					piped: nextPiped,
					comma: nextComma,
					outlined: nextOutlined,
					pair: nextPair,
				}
				break
			}
			paraLines.push(candidate)
			cursor.index += 1
		}
		const paragraph: LayoutParagraph = {
			structure: 'paragraph',
			source: unwrapLayoutSources(paraLines),
		}
		if (spans !== undefined) {
			const region = joinSources(lines.slice(start, cursor.index), '\n')
			const span = projectMarkdownSpan(region, 0, region.text.length)
			if (span !== undefined) spans.set(paragraph, span)
		}
		const activeSection = sectionStack[sectionStack.length - 1]
		if (activeSection !== undefined) {
			activeSection.children.push(paragraph)
			for (const s of sectionStack) s.endBox.value = cursor.index
		} else {
			rootChildren.push(paragraph)
		}
	}
	while (sectionStack.length > 0) {
		const top = sectionStack.pop()
		if (top === undefined) break
		const built: LayoutSection = {
			structure: 'section',
			level: top.level,
			...(top.marker === undefined ? {} : { marker: top.marker }),
			title: top.title,
			children: top.children,
		}
		if (spans !== undefined) {
			const region = joinSources(lines.slice(top.startLine, top.endBox.value), '\n')
			const span = projectMarkdownSpan(region, 0, region.text.length)
			if (span !== undefined) spans.set(built, span)
		}
		const parent = sectionStack[sectionStack.length - 1]
		if (parent !== undefined) parent.children.push(built)
		else rootChildren.push(built)
	}
	return rootChildren
}

/**
 * Parses a plain-text or PDF-extracted document into a structured {@link LayoutDocument} AST
 * without building provenance maps.
 *
 * @param text - Raw plain text or extracted PDF text
 * @param options - Optional layout configuration (`tab` column width)
 * @returns Parsed `LayoutDocument` AST
 *
 * @example
 * ```ts
 * parseLayout('# Spec\n\nTarget: 42').children[0]?.structure // 'section'
 * ```
 */
export function parseLayout(text: string, options?: LayoutOptions): LayoutDocument {
	const tab =
		options?.tab !== undefined && options.tab >= 1 ? Math.floor(options.tab) : DEFAULT_LAYOUT_TAB
	return {
		structure: 'document',
		children: parseLayoutBlocks(splitLines(text), 0, tab, undefined),
	}
}

/**
 * Parses a plain-text or PDF-extracted document into a {@link LayoutDocument} paired with a
 * UTF-16 `MarkdownSpan` provenance map covering the document and every structural node inside it.
 *
 * @param text - Raw plain text or extracted PDF text
 * @param options - Optional layout configuration (`tab` column width)
 * @returns Tuple `[document, spans]` with original-string UTF-16 ranges
 *
 * @example
 * ```ts
 * const [doc, spans] = parseLayoutProvenance('# Spec')
 * spans.get(doc) // { start: 0, end: 6 }
 * ```
 */
export function parseLayoutProvenance(text: string, options?: LayoutOptions): LayoutParseResult {
	const tab =
		options?.tab !== undefined && options.tab >= 1 ? Math.floor(options.tab) : DEFAULT_LAYOUT_TAB
	const spans = new Map<LayoutTreeNode, MarkdownSpan>()
	const document: LayoutDocument = {
		structure: 'document',
		children: parseLayoutBlocks(splitLines(text), 0, tab, spans),
	}
	spans.set(document, { start: 0, end: text.length })
	return [document, spans]
}

/**
 * Parses a delimited input string (CSV, TSV, or semicolon) into a {@link LayoutTable} with
 * exact UTF-16 `MarkdownSource` provenance, quarantining ragged rows rather than padding.
 *
 * @param input - The full delimited input text (BOM optional)
 * @param options - Optional delimited parsing configuration
 * @returns The parsed table, provenance map, and quarantine counts, or `undefined` when no table header exists
 * @throws {CSVError} Thrown when `options` fail validation in `@orkestrel/csv`'s `resolveParseOptions`
 *
 * @remarks
 * Supported `options`:
 * - `delimiter`: Single-character field delimiter (`','`, `'\t'`, or `';'`). Default: `','`.
 * - `quote`: Field-quoting character. Default: `'"'`.
 * - `escape`: Quote escape convention (`'double'` or `'backslash'`). Default: `'double'`.
 * - `trim`: If `true`, trims unquoted leading and trailing spaces and tabs per cell; if `false`, preserves them verbatim. Default: `true`.
 *
 * @example
 * ```ts
 * const parsed = parseCSVLayout('metric,value\nload,10')
 * parsed?.table.rows.length // 1
 * ```
 */
export function parseCSVLayout(
	input: string,
	options?: CSVLayoutOptions,
): CSVLayoutResult | undefined {
	if (
		options?.delimiter !== undefined &&
		options.delimiter !== ',' &&
		options.delimiter !== '\t' &&
		options.delimiter !== ';'
	) {
		throw new CSVError('delimiter must be comma, tab, or semicolon', { code: 'INVALID_OPTION' })
	}
	const resolved = resolveParseOptions(
		pickDefined({
			delimiter: options?.delimiter,
			quote: options?.quote,
			escape: options?.escape,
			trim: options?.trim ?? true,
		}),
	)
	const resolvedOptions: CSVLayoutOptions = {
		delimiter: resolved.delimiter === '\t' ? '\t' : resolved.delimiter === ';' ? ';' : ',',
		quote: resolved.quote,
		escape: resolved.escape,
		trim: resolved.trim,
	}
	const startOffset = input.charCodeAt(0) === 0xfeff ? 1 : 0
	const source: MarkdownSource = {
		text: startOffset > 0 ? input.slice(startOffset) : input,
		segments: [{ offset: 0, start: startOffset, end: input.length }],
	}
	if (source.text.length === 0) return undefined
	const state: {
		offset: number
		header: readonly MarkdownSource[] | undefined
		rows: Array<readonly MarkdownSource[]>
		quarantined: number
		faults: number
	} = {
		offset: 0,
		header: undefined,
		rows: [],
		quarantined: 0,
		faults: 0,
	}
	while (state.offset < source.text.length) {
		const scanned = scanDelimitedRecord(source, state.offset, resolvedOptions)
		if (scanned === undefined || scanned.nextOffset <= state.offset) break
		state.offset = scanned.nextOffset
		if (scanned.blank && scanned.errors === 0) continue
		if (state.header === undefined) {
			if (scanned.errors > 0 || scanned.cells.length < 1) {
				state.faults += scanned.errors
				return undefined
			}
			state.header = scanned.cells
			continue
		}
		if (scanned.errors > 0) {
			state.faults += scanned.errors
			state.quarantined += 1
			continue
		}
		if (scanned.cells.length !== state.header.length) {
			state.quarantined += 1
			continue
		}
		state.rows.push(scanned.cells)
	}
	if (state.header === undefined) return undefined
	const format: 'comma' | 'tab' | 'semicolon' =
		resolvedOptions.delimiter === '\t'
			? 'tab'
			: resolvedOptions.delimiter === ';'
				? 'semicolon'
				: 'comma'
	const table: LayoutTable = {
		structure: 'table',
		format,
		header: state.header,
		rows: state.rows,
		align: Array.from({ length: state.header.length }, () => null),
	}
	const spans = new Map<LayoutTreeNode, MarkdownSpan>([[table, { start: 0, end: input.length }]])
	return {
		table,
		spans,
		quarantined: state.quarantined,
		faults: state.faults,
	}
}
