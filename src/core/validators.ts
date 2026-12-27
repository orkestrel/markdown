import type { Guard } from '@orkestrel/contract'
import type {
	BlockNode,
	BlockquoteNode,
	CodeBlockNode,
	CodeSpanNode,
	DefinitionNode,
	EmphasisNode,
	HTMLBlockNode,
	HTMLTagNode,
	HeadingNode,
	ImageNode,
	InlineNode,
	LayoutCard,
	LayoutCode,
	LayoutDocument,
	LayoutNode,
	LayoutOutline,
	LayoutOutlineEntry,
	LayoutPair,
	LayoutParagraph,
	LayoutQuote,
	LayoutRule,
	LayoutSection,
	LayoutStacked,
	LayoutStackedEntry,
	LayoutTable,
	LineBreakNode,
	LinkNode,
	ListNode,
	MarkdownDocument,
	MarkdownNode,
	MarkdownSource,
	OutlineMarker,
	ParagraphNode,
	StrikeNode,
	TableNode,
	TextRun,
	ThematicBreakNode,
} from './types.js'
import {
	arrayOf,
	isBoolean,
	isNumber,
	isObject,
	isRecord,
	isString,
	literalOf,
	lazyOf,
	nullableOf,
	recordOf,
	unionOf,
	whereOf,
} from '@orkestrel/contract'

// Guards are total. This file owns the type narrowers alone: node guards that
// narrow a MarkdownNode to one parsed block / inline variant by its element tag,
// and the from-unknown guards that validate an arbitrary value against the full
// AST shape. The line / character structural predicates the parser tests raw
// strings with narrow nothing, so they are pure leaves and live in helpers.ts.

// === Block guards

/**
 * Determines whether a node is a heading block.
 *
 * @param node - The AST node to test
 * @returns True if the node is a {@link HeadingNode}; false otherwise
 *
 * @example
 * ```ts
 * isHeadingNode({ element: 'heading', level: 1, children: [] }) // true
 * ```
 */
export function isHeadingNode(node: MarkdownNode): node is HeadingNode {
	return node.element === 'heading'
}

/**
 * Determines whether a node is a paragraph block.
 *
 * @param node - The AST node to test
 * @returns True if the node is a {@link ParagraphNode}; false otherwise
 *
 * @example
 * ```ts
 * isParagraphNode({ element: 'paragraph', children: [] }) // true
 * ```
 */
export function isParagraphNode(node: MarkdownNode): node is ParagraphNode {
	return node.element === 'paragraph'
}

/**
 * Determines whether a node is a list block.
 *
 * @param node - The AST node to test
 * @returns True if the node is a {@link ListNode}; false otherwise
 *
 * @example
 * ```ts
 * isListNode({ element: 'list', ordered: false, start: 1, items: [] }) // true
 * ```
 */
export function isListNode(node: MarkdownNode): node is ListNode {
	return node.element === 'list'
}

/**
 * Determines whether a node is a GFM table block.
 *
 * @param node - The AST node to test
 * @returns True if the node is a {@link TableNode}; false otherwise
 *
 * @example
 * ```ts
 * isTableNode({ element: 'table', header: [], rows: [], align: [] }) // true
 * ```
 */
export function isTableNode(node: MarkdownNode): node is TableNode {
	return node.element === 'table'
}

/**
 * Determines whether a node is a fenced code block.
 *
 * @param node - The AST node to test
 * @returns True if the node is a {@link CodeBlockNode}; false otherwise
 *
 * @example
 * ```ts
 * isCodeBlockNode({ element: 'fence', code: 'x' }) // true
 * ```
 */
export function isCodeBlockNode(node: MarkdownNode): node is CodeBlockNode {
	return node.element === 'fence'
}

/**
 * Determines whether a node is a blockquote block.
 *
 * @param node - The AST node to test
 * @returns True if the node is a {@link BlockquoteNode}; false otherwise
 *
 * @example
 * ```ts
 * isBlockquoteNode({ element: 'blockquote', children: [] }) // true
 * ```
 */
export function isBlockquoteNode(node: MarkdownNode): node is BlockquoteNode {
	return node.element === 'blockquote'
}

/**
 * Determines whether a node is a thematic break (horizontal rule) block.
 *
 * @param node - The AST node to test
 * @returns True if the node is a {@link ThematicBreakNode}; false otherwise
 *
 * @example
 * ```ts
 * isThematicBreakNode({ element: 'rule' }) // true
 * ```
 */
export function isThematicBreakNode(node: MarkdownNode): node is ThematicBreakNode {
	return node.element === 'rule'
}

/**
 * Determines whether a node is a link reference definition.
 *
 * @param node - The AST node to test
 * @returns True if the node is a {@link DefinitionNode}; false otherwise
 *
 * @example
 * ```ts
 * isDefinitionNode({ element: 'definition', label: 'a', href: '/b' }) // true
 * ```
 */
export function isDefinitionNode(node: MarkdownNode): node is DefinitionNode {
	return node.element === 'definition'
}

/**
 * Determines whether a node is a raw HTML block.
 *
 * @param node - The AST node to test
 * @returns True if the node is an {@link HTMLBlockNode}; false otherwise
 *
 * @example
 * ```ts
 * isHTMLBlockNode({ element: 'html', value: '<div>' }) // true
 * ```
 */
export function isHTMLBlockNode(node: MarkdownNode): node is HTMLBlockNode {
	return node.element === 'html'
}

// === Inline guards

/**
 * Determines whether a node is a plain text run.
 *
 * @param node - The AST node to test
 * @returns True if the node is a {@link TextRun}; false otherwise
 *
 * @example
 * ```ts
 * isTextRun({ element: 'text', value: 'hi' }) // true
 * ```
 */
export function isTextRun(node: MarkdownNode): node is TextRun {
	return node.element === 'text'
}

/**
 * Determines whether a node is an emphasis run (`*em*` / `**strong**`).
 *
 * @param node - The AST node to test
 * @returns True if the node is an {@link EmphasisNode}; false otherwise
 *
 * @example
 * ```ts
 * isEmphasisNode({ element: 'emphasis', strong: false, children: [] }) // true
 * ```
 */
export function isEmphasisNode(node: MarkdownNode): node is EmphasisNode {
	return node.element === 'emphasis'
}

/**
 * Determines whether a node is a struck run (`~struck~` / `~~struck~~`).
 *
 * @param node - The AST node to test
 * @returns True if the node is a {@link StrikeNode}; false otherwise
 *
 * @example
 * ```ts
 * isStrikeNode({ element: 'strike', children: [] }) // true
 * ```
 */
export function isStrikeNode(node: MarkdownNode): node is StrikeNode {
	return node.element === 'strike'
}

/**
 * Determines whether a node is an inline code span.
 *
 * @remarks
 * Narrows to {@link CodeSpanNode} — the node whose `element` discriminant is
 * `'code'`.
 *
 * @param node - The AST node to test
 * @returns True if the node is a {@link CodeSpanNode}; false otherwise
 *
 * @example
 * ```ts
 * isCodeSpanNode({ element: 'code', value: 'x' }) // true
 * ```
 */
export function isCodeSpanNode(node: MarkdownNode): node is CodeSpanNode {
	return node.element === 'code'
}

/**
 * Determines whether a node is a GFM hard line break.
 *
 * @param node - The AST node to test
 * @returns True if the node is a {@link LineBreakNode}; false otherwise
 *
 * @example
 * ```ts
 * isLineBreakNode({ element: 'break' }) // true
 * ```
 */
export function isLineBreakNode(node: MarkdownNode): node is LineBreakNode {
	return node.element === 'break'
}

/**
 * Determines whether a node is a link.
 *
 * @param node - The AST node to test
 * @returns True if the node is a {@link LinkNode}; false otherwise
 *
 * @example
 * ```ts
 * isLinkNode({ element: 'link', href: 'https://example.dev', children: [] }) // true
 * ```
 */
export function isLinkNode(node: MarkdownNode): node is LinkNode {
	return node.element === 'link'
}

/**
 * Determines whether a node is an image.
 *
 * @param node - The AST node to test
 * @returns True if the node is an {@link ImageNode}; false otherwise
 *
 * @example
 * ```ts
 * isImageNode({ element: 'image', src: 'x.png', children: [] }) // true
 * ```
 */
export function isImageNode(node: MarkdownNode): node is ImageNode {
	return node.element === 'image'
}

/**
 * Determines whether a node is a raw inline HTML tag.
 *
 * @param node - The AST node to test
 * @returns True if the node is an {@link HTMLTagNode}; false otherwise
 *
 * @example
 * ```ts
 * isHTMLTagNode({ element: 'tag', value: '<b>' }) // true
 * ```
 */
export function isHTMLTagNode(node: MarkdownNode): node is HTMLTagNode {
	return node.element === 'tag'
}

// === From-unknown AST guards
//
// The preceding node guards narrow an already-parsed MarkdownNode by its `element`
// tag. The following guards instead validate an arbitrary `unknown` value (untrusted
// input — a deserialized AST, a value crossing a process/RPC boundary) against
// the full node shape, field by field, composed from @orkestrel/contract
// combinators. Each guard is its own hoisted composed value (compiled once at
// module init, not per call); inline<->block recursion (emphasis/link/image children,
// list items, blockquote children) resolves through `lazyOf`, closing over the
// exported guard names themselves — legal because `lazyOf`'s thunk resolves per
// call, strictly after module init has assigned every export. @orkestrel/contract
// upholds guard totality: `lazyOf`, `unionOf`, `recordOf`, and
// every built-in guard are throw-contained, so a throwing getter, a structural
// cycle, or pathologically deep input returns `false` rather than throwing —
// no additional `attempt` wrapping is needed here.

/**
 * Determines whether an arbitrary value is a valid {@link InlineNode} — a text
 * run, emphasis, strike, code span, hard break, link, image, or raw HTML tag, recursively validated.
 *
 * @remarks
 * Total: never throws, even on cyclic or pathologically deep input — every
 * combinator involved (`unionOf`, `recordOf`, `arrayOf`, `lazyOf`) is
 * throw-contained per the `@orkestrel/contract` guard contract.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link InlineNode}; false otherwise
 *
 * @example
 * ```ts
 * import { isInlineNode } from '@orkestrel/markdown'
 *
 * isInlineNode({ element: 'text', value: 'hi' }) // true
 * isInlineNode({ element: 'text' })               // false - missing `value`
 * ```
 */
export const isInlineNode: Guard<InlineNode> = unionOf(
	recordOf({ element: literalOf('text'), value: isString }),
	recordOf({
		element: literalOf('emphasis'),
		strong: isBoolean,
		children: arrayOf(lazyOf(() => isInlineNode)),
	}),
	recordOf({ element: literalOf('strike'), children: arrayOf(lazyOf(() => isInlineNode)) }),
	recordOf({ element: literalOf('code'), value: isString }),
	recordOf({ element: literalOf('break') }),
	recordOf({ element: literalOf('tag'), value: isString }),
	recordOf(
		{
			element: literalOf('link'),
			href: isString,
			title: isString,
			children: arrayOf(lazyOf(() => isInlineNode)),
		},
		['title'],
	),
	recordOf(
		{
			element: literalOf('image'),
			src: isString,
			title: isString,
			children: arrayOf(lazyOf(() => isInlineNode)),
		},
		['title'],
	),
)

/**
 * Determines whether an arbitrary value is a valid {@link BlockNode} — a
 * heading, paragraph, list, table, code block, blockquote, thematic break, link
 * reference definition, or raw HTML block, recursively validated.
 *
 * @remarks
 * Total: never throws, even on cyclic or pathologically deep input — every
 * combinator involved (`unionOf`, `recordOf`, `arrayOf`, `lazyOf`) is
 * throw-contained per the `@orkestrel/contract` guard contract.
 * A list item's shape is inlined here (and in {@link isMarkdownNode}) rather
 * than named separately — it is used at exactly these two sites.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link BlockNode}; false otherwise
 *
 * @example
 * ```ts
 * import { isBlockNode } from '@orkestrel/markdown'
 *
 * isBlockNode({ element: 'rule' })    // true
 * isBlockNode({ element: 'heading' }) // false - missing `level` / `children`
 * ```
 */
export const isBlockNode: Guard<BlockNode> = unionOf(
	recordOf({ element: literalOf('heading'), level: isNumber, children: arrayOf(isInlineNode) }),
	recordOf({ element: literalOf('paragraph'), children: arrayOf(isInlineNode) }),
	recordOf(
		{
			element: literalOf('list'),
			ordered: isBoolean,
			start: isNumber,
			loose: isBoolean,
			items: arrayOf(
				recordOf(
					{
						element: literalOf('entry'),
						checked: isBoolean,
						children: arrayOf(lazyOf(() => isBlockNode)),
					},
					['checked'],
				),
			),
		},
		['loose'],
	),
	recordOf({
		element: literalOf('table'),
		header: arrayOf(arrayOf(isInlineNode)),
		rows: arrayOf(arrayOf(arrayOf(isInlineNode))),
		align: arrayOf(nullableOf(literalOf('left', 'right', 'center'))),
	}),
	recordOf({ element: literalOf('fence'), lang: isString, meta: isString, code: isString }, [
		'lang',
		'meta',
	]),
	recordOf({ element: literalOf('blockquote'), children: arrayOf(lazyOf(() => isBlockNode)) }),
	recordOf({ element: literalOf('rule') }),
	recordOf({ element: literalOf('html'), value: isString }),
	recordOf({ element: literalOf('definition'), label: isString, href: isString, title: isString }, [
		'title',
	]),
)

/**
 * Determines whether an arbitrary value is a valid {@link MarkdownNode} — the
 * {@link MarkdownDocument} root, a {@link BlockNode}, a {@link ListItemNode}, or
 * an {@link InlineNode}, recursively validated.
 *
 * @remarks
 * Total: never throws, even on cyclic or pathologically deep input — every
 * combinator involved (`unionOf`, `recordOf`, `arrayOf`, `lazyOf`) is
 * throw-contained per the `@orkestrel/contract` guard contract.
 * A list item's shape is inlined here (and in {@link isBlockNode}) rather than
 * named separately — it is used at exactly these two sites.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link MarkdownNode}; false otherwise
 *
 * @example
 * ```ts
 * import { isMarkdownNode } from '@orkestrel/markdown'
 *
 * isMarkdownNode({ element: 'text', value: 'hi' }) // true
 * isMarkdownNode({ element: 'bogus' })              // false
 * ```
 */
export const isMarkdownNode: Guard<MarkdownNode> = unionOf(
	lazyOf(() => isMarkdownDocument),
	lazyOf(() => isBlockNode),
	recordOf(
		{
			element: literalOf('entry'),
			checked: isBoolean,
			children: arrayOf(lazyOf(() => isBlockNode)),
		},
		['checked'],
	),
	lazyOf(() => isInlineNode),
)

/**
 * Determines whether an arbitrary value is a valid {@link MarkdownDocument} —
 * the parsed-AST root {@link parseMarkdown} returns, recursively
 * validated.
 *
 * @remarks
 * Total: never throws, even on cyclic or pathologically deep input — every
 * combinator involved (`recordOf`, `arrayOf`) is throw-contained per the
 * `@orkestrel/contract` guard contract.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link MarkdownDocument}; false otherwise
 *
 * @example
 * ```ts
 * import { isMarkdownDocument } from '@orkestrel/markdown'
 *
 * isMarkdownDocument({ element: 'document', children: [] }) // true
 * isMarkdownDocument({ element: 'document' })                 // false - missing `children`
 * ```
 */
export const isMarkdownDocument: Guard<MarkdownDocument> = recordOf({
	element: literalOf('document'),
	children: arrayOf(isBlockNode),
})

// === Plain-text / PDF layout AST guards

/**
 * Determines whether an arbitrary value is a valid {@link MarkdownSource} carrying derived text
 * and original-string UTF-16 segment descriptors.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link MarkdownSource}; false otherwise
 *
 * @example
 * ```ts
 * isMarkdownSource({ text: 'a', segments: [{ offset: 0, start: 0, end: 1 }] }) // true
 * ```
 */
export const isMarkdownSource: Guard<MarkdownSource> = recordOf({
	text: isString,
	segments: arrayOf(recordOf({ offset: isNumber, start: isNumber, end: isNumber })),
})

/**
 * Determines whether an arbitrary value is a valid {@link OutlineMarker}.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link OutlineMarker}; false otherwise
 *
 * @example
 * ```ts
 * isOutlineMarker({ text: '1.', format: 'decimal', delimiter: '.', ordinal: 1, indent: 0, span: { start: 0, end: 2 } }) // true
 * ```
 */
export const isOutlineMarker: Guard<OutlineMarker> = recordOf(
	{
		text: isString,
		format: literalOf('bullet', 'decimal', 'lowerAlpha', 'upperAlpha', 'lowerRoman', 'upperRoman'),
		delimiter: literalOf('-', '*', '+', '•', '.', ')', '()', '[]'),
		ordinal: isNumber,
		indent: isNumber,
		span: recordOf({ start: isNumber, end: isNumber }),
	},
	['ordinal'],
)

/**
 * Determines whether an arbitrary value is a valid {@link LayoutOutlineEntry}.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link LayoutOutlineEntry}; false otherwise
 *
 * @example
 * ```ts
 * isLayoutOutlineEntry({
 *   structure: 'entry',
 *   marker: { text: '-', format: 'bullet', delimiter: '-', indent: 0, span: { start: 0, end: 1 } },
 *   content: { text: 'a', segments: [] },
 *   children: [],
 * }) // true
 * ```
 */
export const isLayoutOutlineEntry: Guard<LayoutOutlineEntry> = recordOf({
	structure: literalOf('entry'),
	marker: isOutlineMarker,
	content: isMarkdownSource,
	children: arrayOf(lazyOf(() => isLayoutNode)),
})

/**
 * Determines whether an arbitrary value is a valid {@link LayoutStackedEntry}.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link LayoutStackedEntry}; false otherwise
 *
 * @example
 * ```ts
 * isLayoutStackedEntry({ label: { text: 'L', segments: [] }, value: { text: 'V', segments: [] } }) // true
 * ```
 */
export const isLayoutStackedEntry: Guard<LayoutStackedEntry> = recordOf({
	label: isMarkdownSource,
	value: isMarkdownSource,
})

/**
 * Determines whether an arbitrary value is a valid {@link LayoutSection}.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link LayoutSection}; false otherwise
 *
 * @example
 * ```ts
 * isLayoutSection({ structure: 'section', level: 1, title: { text: 'S', segments: [] }, children: [] }) // true
 * ```
 */
export const isLayoutSection: Guard<LayoutSection> = recordOf(
	{
		structure: literalOf('section'),
		level: isNumber,
		marker: isMarkdownSource,
		title: isMarkdownSource,
		children: arrayOf(lazyOf(() => isLayoutNode)),
	},
	['marker'],
)

/**
 * Determines whether an arbitrary value is a valid {@link LayoutOutline}.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link LayoutOutline}; false otherwise
 *
 * @example
 * ```ts
 * isLayoutOutline({ structure: 'outline', format: 'bullet', delimiter: '-', entries: [] }) // true
 * ```
 */
export const isLayoutOutline: Guard<LayoutOutline> = recordOf({
	structure: literalOf('outline'),
	format: literalOf('bullet', 'decimal', 'lowerAlpha', 'upperAlpha', 'lowerRoman', 'upperRoman'),
	delimiter: literalOf('-', '*', '+', '•', '.', ')', '()', '[]'),
	entries: arrayOf(isLayoutOutlineEntry),
})

/**
 * Determines whether an arbitrary value is a valid {@link LayoutTable}.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link LayoutTable}; false otherwise
 *
 * @example
 * ```ts
 * isLayoutTable({ structure: 'table', format: 'pipe', header: [], rows: [], align: [] }) // true
 * ```
 */
export const isLayoutTable: Guard<LayoutTable> = recordOf({
	structure: literalOf('table'),
	format: literalOf('pipe', 'whitespace', 'comma', 'tab', 'semicolon'),
	header: arrayOf(isMarkdownSource),
	rows: arrayOf(arrayOf(isMarkdownSource)),
	align: arrayOf(nullableOf(literalOf('left', 'right', 'center'))),
})

/**
 * Determines whether an arbitrary value is a valid {@link LayoutCard}.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link LayoutCard}; false otherwise
 *
 * @example
 * ```ts
 * isLayoutCard({ structure: 'card', label: { text: 'A', segments: [] }, value: { text: '1', segments: [] } }) // true
 * ```
 */
export const isLayoutCard: Guard<LayoutCard> = recordOf({
	structure: literalOf('card'),
	label: isMarkdownSource,
	value: isMarkdownSource,
})

/**
 * Determines whether an arbitrary value is a valid {@link LayoutPair}.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link LayoutPair}; false otherwise
 *
 * @example
 * ```ts
 * isLayoutPair({ structure: 'pair', direction: 'forward', label: { text: 'A', segments: [] }, value: { text: '1', segments: [] } }) // true
 * ```
 */
export const isLayoutPair: Guard<LayoutPair> = recordOf({
	structure: literalOf('pair'),
	direction: literalOf('forward', 'rotated'),
	label: isMarkdownSource,
	value: isMarkdownSource,
})

/**
 * Determines whether an arbitrary value is a valid {@link LayoutStacked}.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link LayoutStacked}; false otherwise
 *
 * @example
 * ```ts
 * isLayoutStacked({ structure: 'stacked', entries: [], interrupted: false }) // true
 * ```
 */
export const isLayoutStacked: Guard<LayoutStacked> = recordOf({
	structure: literalOf('stacked'),
	entries: arrayOf(isLayoutStackedEntry),
	interrupted: isBoolean,
})

/**
 * Determines whether an arbitrary value is a valid {@link LayoutParagraph}.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link LayoutParagraph}; false otherwise
 *
 * @example
 * ```ts
 * isLayoutParagraph({ structure: 'paragraph', source: { text: 'p', segments: [] } }) // true
 * ```
 */
export const isLayoutParagraph: Guard<LayoutParagraph> = recordOf({
	structure: literalOf('paragraph'),
	source: isMarkdownSource,
})

/**
 * Determines whether an arbitrary value is a valid {@link LayoutCode}.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link LayoutCode}; false otherwise
 *
 * @example
 * ```ts
 * isLayoutCode({ structure: 'code', source: { text: 'x', segments: [] } }) // true
 * ```
 */
export const isLayoutCode: Guard<LayoutCode> = recordOf(
	{
		structure: literalOf('code'),
		lang: isString,
		source: isMarkdownSource,
	},
	['lang'],
)

/**
 * Determines whether an arbitrary value is a valid {@link LayoutQuote}.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link LayoutQuote}; false otherwise
 *
 * @example
 * ```ts
 * isLayoutQuote({ structure: 'quote', children: [] }) // true
 * ```
 */
export const isLayoutQuote: Guard<LayoutQuote> = recordOf({
	structure: literalOf('quote'),
	children: arrayOf(lazyOf(() => isLayoutNode)),
})

/**
 * Determines whether an arbitrary value is a valid {@link LayoutRule}.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link LayoutRule}; false otherwise
 *
 * @example
 * ```ts
 * isLayoutRule({ structure: 'rule' }) // true
 * ```
 */
export const isLayoutRule: Guard<LayoutRule> = recordOf({
	structure: literalOf('rule'),
})

/**
 * Determines whether an arbitrary value is a valid {@link LayoutNode} across every union member.
 *
 * @remarks
 * Total: never throws on cyclic or hostile input. `whereOf` contains a throw from the
 * `structure` read that selects the one member guard the value must satisfy.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link LayoutNode}; false otherwise
 *
 * @example
 * ```ts
 * isLayoutNode({ structure: 'rule' }) // true
 * ```
 */
export const isLayoutNode: Guard<LayoutNode> = whereOf(
	isObject,
	(value: object): value is LayoutNode => {
		if (!isRecord(value)) return false
		switch (value.structure) {
			case 'paragraph':
				return isLayoutParagraph(value)
			case 'table':
				return isLayoutTable(value)
			case 'section':
				return isLayoutSection(value)
			case 'outline':
				return isLayoutOutline(value)
			case 'card':
				return isLayoutCard(value)
			case 'pair':
				return isLayoutPair(value)
			case 'stacked':
				return isLayoutStacked(value)
			case 'code':
				return isLayoutCode(value)
			case 'quote':
				return isLayoutQuote(value)
			case 'rule':
				return isLayoutRule(value)
			default:
				return false
		}
	},
)

/**
 * Determines whether an arbitrary value is a valid {@link LayoutDocument}.
 *
 * @remarks
 * Total: never throws on cyclic or hostile input.
 *
 * @param value - The value to test
 * @returns True if `value` is a well-formed {@link LayoutDocument}; false otherwise
 *
 * @example
 * ```ts
 * isLayoutDocument({ structure: 'document', children: [] }) // true
 * ```
 */
export const isLayoutDocument: Guard<LayoutDocument> = recordOf({
	structure: literalOf('document'),
	children: arrayOf(isLayoutNode),
})
