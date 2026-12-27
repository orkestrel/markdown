import type { HTMLNode } from '@orkestrel/html'
// Base test setup — environment-agnostic helpers loaded first by every
// Vitest project (`setupFiles[0]`). Keep this file free of `node:*` and of
// `document` / `window` / Vue.

import type {
	BlockNode,
	BlockquoteNode,
	CodeBlockNode,
	CodeSpanNode,
	EmphasisNode,
	HeadingNode,
	InlineNode,
	LayoutTreeNode,
	LinkNode,
	ListNode,
	MarkdownDocument,
	MarkdownNode,
	MarkdownHandlerMap,
	MarkdownProjection,
	MarkdownSpan,
	ParagraphNode,
	StrikeNode,
	TableNode,
} from '@src/core'
import {
	Markdown,
	createProjection,
	flattenText,
	htmlToMarkdown,
	isHeadingNode,
	isThematicBreakNode,
	isDefinitionNode,
	isHTMLBlockNode,
	isHTMLTagNode,
	isLineBreakNode,
	isImageNode,
	isTextRun,
	isListNode,
	isTableNode,
	isParagraphNode,
	isCodeBlockNode,
	isBlockquoteNode,
	isEmphasisNode,
	isStrikeNode,
	isCodeSpanNode,
	isLinkNode,
	listChildren,
	projectHTMLLeaf,
	projectHTMLNode,
	projectionToBlocks,
	renderMarkdownHTML,
	scanMarkup,
	walkMarkdownNodes,
} from '@src/core'
import { MAX_DEPTH, foldNode, parseDocument as parseHTML, walkNodes } from '@orkestrel/html'
import { seededRandom } from '@orkestrel/contract'
import { afterEach, vi } from 'vitest'

afterEach(() => {
	vi.restoreAllMocks()
})

// ── Deterministic randomness ──────────────────────────────────────────────────
// The single house seed for tests that need generated/random input (contract
// `.generate(random)` calls, fuzz-style fixtures). Suites call
// `seededRandom(TEST_SEED)` directly to get a fresh, deterministic
// `RandomFunction` — keeping the seed centralized here means every suite that
// wants determinism uses the same starting point.
export const TEST_SEED = 42

// ── Markdown AST assertions ────────────────────────────────────────────────────
// Assert a parsed node IS a given element kind — throwing if not — and return it
// narrowed, so a test reads the typed node (`assertHeading(block).level`,
// `assertLink(node).href`) without an `as` or an `if`-guarded `expect` narrowing
// with a non-null assertion. Thin assert-and-narrow wrappers over `@src/core`'s
// `is*` guards — one `assert{Element}` per guard — environment-agnostic, so they
// sit here beside the other base helpers, shared across the Markdown and
// AST-validator unit tests.

/** Parses `markdown` and narrows its FIRST block, asserting at least one exists. */
export function firstBlock(markdown: string): BlockNode {
	const block = new Markdown(markdown).document.children[0]
	if (block === undefined) throw new Error('expected at least one block')
	return block
}

export function assertHeadingNode(block: BlockNode | undefined): HeadingNode {
	if (block === undefined || !isHeadingNode(block)) {
		throw new Error(`expected heading, got ${block?.element}`)
	}
	return block
}

export function assertListNode(block: BlockNode | undefined): ListNode {
	if (block === undefined || !isListNode(block)) {
		throw new Error(`expected list, got ${block?.element}`)
	}
	return block
}

export function assertTableNode(block: BlockNode | undefined): TableNode {
	if (block === undefined || !isTableNode(block)) {
		throw new Error(`expected table, got ${block?.element}`)
	}
	return block
}

export function assertParagraphNode(block: BlockNode | undefined): ParagraphNode {
	if (block === undefined || !isParagraphNode(block)) {
		throw new Error(`expected paragraph, got ${block?.element}`)
	}
	return block
}

export function assertCodeBlockNode(block: BlockNode | undefined): CodeBlockNode {
	if (block === undefined || !isCodeBlockNode(block)) {
		throw new Error(`expected fence, got ${block?.element}`)
	}
	return block
}

export function assertBlockquoteNode(block: BlockNode | undefined): BlockquoteNode {
	if (block === undefined || !isBlockquoteNode(block)) {
		throw new Error(`expected blockquote, got ${block?.element}`)
	}
	return block
}

export function assertEmphasisNode(node: InlineNode | undefined): EmphasisNode {
	if (node === undefined || !isEmphasisNode(node)) {
		throw new Error(`expected emphasis, got ${node?.element}`)
	}
	return node
}

export function assertStrikeNode(node: InlineNode | undefined): StrikeNode {
	if (node === undefined || !isStrikeNode(node)) {
		throw new Error(`expected strike, got ${node?.element}`)
	}
	return node
}

export function assertCodeSpanNode(node: InlineNode | undefined): CodeSpanNode {
	if (node === undefined || !isCodeSpanNode(node)) {
		throw new Error(`expected code, got ${node?.element}`)
	}
	return node
}

export function assertLinkNode(node: InlineNode | undefined): LinkNode {
	if (node === undefined || !isLinkNode(node))
		throw new Error(`expected link, got ${node?.element}`)
	return node
}

// Parse a single-paragraph markdown snippet, assert it yields exactly one
// paragraph, and return its first inline child narrowed to `InlineNode`.
export function assertInlineNode(markdown: string): InlineNode {
	const node = assertParagraphNode(firstBlock(markdown)).children[0]
	if (node === undefined) throw new Error(`no inline node parsed from: ${markdown}`)
	return node
}

// The flattened text content of a LIST of inline nodes (a paragraph's `children`,
// say) — the array-shaped convenience test suites call over `@src/core`'s
// `flattenText(node)` (which flattens a single node's descendants), joining each
// node's flattened text in order.
export function inlineText(nodes: readonly InlineNode[]): string {
	return nodes.map((node) => flattenText(node)).join('')
}

// ── HTML → markdown projection fixtures ───────────────────────────────────────
// `htmlToMarkdown` reads an `@orkestrel/html` AST, so its tests start from HTML
// source. `projectHTML` is the one parse-then-project step every projection test
// shares, and `PROJECTION_CORPUS` is the document set the round-trip anchor law
// (`parseMarkdown(renderMarkdown(projection))` deep-equals `projection`) is proved
// over — one entry per markdown construct the projection can emit.

/** Builds a {@link MarkdownProjection} with every field defaulted — the projection leaves' test input. */
export function buildProjection(parts: Partial<MarkdownProjection>): MarkdownProjection {
	return createProjection(parts)
}

/** Parses `html` with `@orkestrel/html` and projects it to a markdown document. */
export function projectHTML(html: string): MarkdownDocument {
	return htmlToMarkdown(parseHTML(html))
}

/** Lists markdown sources whose parsed AST must survive canonical rendering and reparsing. */
export const MARKDOWN_FIXPOINT_CORPUS: ReadonlyArray<{
	readonly name: string
	readonly source: string
	readonly rendered: string
}> = [
	{
		name: 'emphasis containing strong',
		source: '_a **c** b_',
		rendered: '*a __c__ b*',
	},
	{
		name: 'strong with nested emphasis at its tail',
		source: '**b _c_**',
		rendered: '**b _c_**',
	},
	{
		name: 'triple-nested emphasis',
		source: '*x _a **c** b_ y*',
		rendered: '*x _a **c** b_ y*',
	},
]

/** Lists the HTML documents the projection's round-trip anchor law is proved over. */
export const PROJECTION_CORPUS: ReadonlyArray<{ readonly name: string; readonly html: string }> = [
	{ name: 'headings', html: '<h1>Title</h1><h2>Sub &amp; more</h2><h6>Deep</h6>' },
	{ name: 'emphasis nesting', html: '<p>a <strong><em>c</em> and b</strong> d</p>' },
	{
		name: 'triple-nested emphasis',
		html: '<p><em>x <em>a <strong>c</strong> b</em> y</em></p>',
	},
	{ name: 'struck text', html: '<p>due <del>late <em>load</em></del> A<s><code>b</code></s>C</p>' },
	{ name: 'struck block', html: '<del><p>late</p></del>' },
	{ name: 'inline code with backticks', html: '<p>use <code>a`b</code> now</p>' },
	{
		name: 'fenced code with a language',
		html: '<pre><code class="language-ts">const a = 1</code></pre>',
	},
	{ name: 'fenced code without a language', html: '<pre>plain\n  block</pre>' },
	{ name: 'link kept', html: '<p>see <a href="/guide">the guide</a>.</p>' },
	{ name: 'link refused', html: '<p>see <a href="javascript:alert(1)">the guide</a>.</p>' },
	{ name: 'link in a link', html: '<p><a href="/a">x <a href="/b">y</a></a></p>' },
	{
		name: 'link in emphasis in a link',
		html: '<p><a href="/a"><em>x <a href="/b">y</a></em> z</a></p>',
	},
	{ name: 'image kept', html: '<p><img src="shot.png" alt="a shot"> after</p>' },
	{ name: 'image refused', html: '<p><img src="data:text/html,x" alt=""> after</p>' },
	{ name: 'hard break', html: '<p>one<br>two</p>' },
	{ name: 'nested list', html: '<ul><li>a<ul><li>b</li></ul></li></ul>' },
	{
		name: 'table-first list item',
		html: '<ul><li><table><tr><th>h</th></tr><tr><td>x</td></tr></table></li></ul>',
	},
	{ name: 'ordered list with start', html: '<ol start="3"><li>a</li><li>b</li></ol>' },
	{ name: 'blockquote with blank lines', html: '<blockquote><p>a</p><p>b</p></blockquote>' },
	{
		name: 'aligned table',
		html: '<table><tr><th align="right">a</th><th align="center">b</th></tr><tr><td>1</td><td>2</td></tr></table>',
	},
	{ name: 'unaligned table', html: '<table><tr><th>a</th></tr><tr><td>1</td></tr></table>' },
	{ name: 'unknown wrappers', html: '<section><div>text</div><p>para</p></section>' },
	{ name: 'unsafe subtree', html: '<div><script>alert(1)</script><p>kept</p></div>' },
	{ name: 'thematic break', html: '<p>a</p><hr><p>b</p>' },
	{
		name: 'mixed document',
		html: '<h1>Doc</h1><p>Intro with <code>x</code> and <a href="/a">a link</a>.</p><blockquote><p>Quoted</p></blockquote><ul><li>one</li><li>two</li></ul><pre><code class="language-js">go()</code></pre>',
	},
]

// ── Adversarial values for guard-totality tests ───────────────────────────────
// The `isInlineNode` / `isBlockNode` / `isMarkdownNode` / `isMarkdownDocument`
// guards must be total — return `false`, never throw — for any `unknown` input,
// including hostile shapes a real parser would never emit. These builders
// produce exactly those shapes.

/**
 * Builds an emphasis-like record whose `children` array contains a reference cycle
 * (the array holds the record itself). Exercises guard totality against
 * cyclic input without relying on structural recursion blowing the stack.
 */
export function buildCyclicNode(): unknown {
	const node: { element: string; children: unknown[] } = { element: 'emphasis', children: [] }
	node.children.push(node)
	return node
}

/**
 * Builds an object shaped like a markdown node whose `element` property is a getter
 * that throws when read. Exercises guard totality against input that throws
 * mid-inspection rather than returning a plain value.
 */
export function buildHostileNode(): unknown {
	return {
		get element(): string {
			throw new Error('hostile getter')
		},
		get children(): unknown {
			throw new Error('hostile getter')
		},
	}
}

/**
 * Builds an emphasis-like inline chain nested `levels` deep, each level's `children`
 * holding exactly the next level, with a text-like record at the innermost
 * leaf. For stack-safety tests on inline guards/traversal.
 */
export function buildDeepInlineNode(levels: number): unknown {
	return Array.from({ length: Math.ceil(levels) }).reduce<unknown>(
		(node) => ({ element: 'emphasis', children: [node] }),
		{ element: 'text', value: 'leaf' },
	)
}

/**
 * Builds a blockquote-like block chain nested `levels` deep, each level's `children`
 * holding exactly the next level, with a paragraph-like record at the
 * innermost leaf. For stack-safety tests on block guards/traversal.
 */
export function buildDeepBlockNode(levels: number): unknown {
	return Array.from({ length: Math.ceil(levels) }).reduce<unknown>(
		(node) => ({ element: 'blockquote', children: [node] }),
		{ element: 'paragraph', children: [] },
	)
}

/** Wraps `leaf` in `levels` blockquotes, which builds a tree deeper than the parser emits. */
export function buildQuoteChain(leaf: BlockNode, levels: number): BlockNode {
	return Array.from({ length: Math.ceil(levels) }).reduce<BlockNode>(
		(child) => ({ element: 'blockquote', children: [child] }),
		leaf,
	)
}

/** Wraps `leaf` in `levels` one-item lists, each of which takes a list and an entry level. */
export function buildListChain(leaf: BlockNode, levels: number): BlockNode {
	return Array.from({ length: Math.ceil(levels) }).reduce<BlockNode>(
		(child) => ({
			element: 'list',
			ordered: false,
			start: 1,
			items: [{ element: 'entry', children: [child] }],
		}),
		leaf,
	)
}

/** Builds a paragraph that holds one text node. */
export function buildParagraph(value: string): BlockNode {
	return { element: 'paragraph', children: [{ element: 'text', value }] }
}

/** Builds a bulleted list of one item that holds `children`. */
export function buildItemList(...children: readonly BlockNode[]): ListNode {
	return { element: 'list', ordered: false, start: 1, items: [{ element: 'entry', children }] }
}

/** Builds a blockquote that holds one paragraph of `text` and then itself. */
export function buildCyclicQuote(text: string): BlockquoteNode {
	const children: BlockNode[] = [
		{ element: 'paragraph', children: [{ element: 'text', value: text }] },
	]
	const quote: BlockquoteNode = { element: 'blockquote', children }
	children.push(quote)
	return quote
}

// ── Deep markdown source for parser stack-safety tests ────────────────────────
// Plain string builders producing markdown input nested `levels` deep, for
// asserting the parser degrades gracefully (never throws) past `MAX_DEPTH`.

/** Builds markdown source with `levels` leading `>` blockquote markers before `text`. */
export function buildDeepQuoteInput(levels: number, text = 'leaf'): string {
	return `${'> '.repeat(levels)}${text}`
}

/** Builds markdown source for an `levels`-deep nested list, one indent per level. */
export function buildDeepListInput(levels: number, text = 'leaf'): string {
	return Array.from(
		{ length: Math.ceil(levels) },
		(_, depth) => `${'  '.repeat(depth)}- ${depth === levels - 1 ? text : ''}`,
	).join('\n')
}

/** Builds markdown source with `levels` nested `*emphasis*`/`![image](` inline markers around `text`. */
export function buildDeepEmphasisInput(levels: number, text = 'leaf'): string {
	const depths = Array.from({ length: Math.ceil(levels) }, (_, depth) => depth)
	return [
		...depths.toReversed().map((depth) => (depth % 2 === 0 ? '*' : '![')),
		text,
		...depths.map((depth) => (depth % 2 === 0 ? '*' : '](url)')),
	].join('')
}

export const countHandlers: MarkdownHandlerMap<number> = {
	document: (_node, children) => 1 + children.reduce((sum, value) => sum + value, 0),
	heading: (_node, children) => 1 + children.reduce((sum, value) => sum + value, 0),
	paragraph: (_node, children) => 1 + children.reduce((sum, value) => sum + value, 0),
	rule: () => 1,
	definition: () => 1,
	html: () => 1,
	tag: () => 1,
	blockquote: (_node, children) => 1 + children.reduce((sum, value) => sum + value, 0),
	fence: () => 1,
	list: (_node, children) => 1 + children.reduce((sum, value) => sum + value, 0),
	entry: (_node, children) => 1 + children.reduce((sum, value) => sum + value, 0),
	table: (_node, children) => 1 + children.reduce((sum, value) => sum + value, 0),
	text: () => 1,
	emphasis: (_node, children) => 1 + children.reduce((sum, value) => sum + value, 0),
	strike: (_node, children) => 1 + children.reduce((sum, value) => sum + value, 0),
	code: () => 1,
	break: () => 1,
	link: (_node, children) => 1 + children.reduce((sum, value) => sum + value, 0),
	image: (_node, children) => 1 + children.reduce((sum, value) => sum + value, 0),
}

export const cellHandlers: MarkdownHandlerMap<string> = {
	document: (_node, children) => children.join(''),
	heading: (_node, children) => children.join(''),
	paragraph: (_node, children) => children.join(''),
	rule: () => '',
	definition: () => '',
	html: () => '',
	tag: () => '',
	blockquote: (_node, children) => children.join(''),
	fence: () => '',
	list: (_node, children) => children.join(''),
	entry: (_node, children) => children.join(''),
	table: (_node, children) => children.join(','),
	text: (node) => node.value,
	emphasis: (_node, children) => children.join(''),
	strike: (_node, children) => children.join(''),
	code: () => '',
	break: () => '',
	link: (_node, children) => children.join(''),
	image: (_node, children) => children.join(''),
}

export const htmlLikeHandlers: MarkdownHandlerMap<string> = {
	document: (_node, children) => children.join('\n'),
	heading: (node, children) => `<h${node.level}>${children.join('')}</h${node.level}>`,
	paragraph: (_node, children) => `<p>${children.join('')}</p>`,
	rule: () => '<hr>',
	definition: () => '',
	html: () => '',
	tag: () => '',
	blockquote: (_node, children) => children.join(''),
	fence: () => '',
	list: (_node, children) => children.join(''),
	entry: (_node, children) => children.join(''),
	table: (_node, children) => children.join(''),
	text: (node) => node.value,
	emphasis: (_node, children) => children.join(''),
	strike: (_node, children) => children.join(''),
	code: () => '',
	break: () => '<br>',
	link: (_node, children) => children.join(''),
	image: (_node, children) => children.join(''),
}

export function upper(node: MarkdownNode): MarkdownNode {
	return isTextRun(node) ? { element: 'text', value: node.value.toUpperCase() } : node
}

export function shout(node: MarkdownNode): MarkdownNode {
	return isTextRun(node) ? { element: 'text', value: `${node.value}!` } : node
}

export async function countNodes(source: Iterable<MarkdownNode>): Promise<number> {
	const nodes: MarkdownNode[] = []
	for await (const node of source) nodes.push(node)
	return nodes.filter((node) => node !== undefined).length
}

export async function collectThroughHeading(
	source: Iterable<MarkdownNode>,
	collected: MarkdownNode[],
): Promise<void> {
	for await (const node of source) {
		collected.push(node)
		if (node.element === 'heading') break
	}
}

export function createOrderHandlers(order: string[]): MarkdownHandlerMap<string> {
	return {
		document: (node) => {
			order.push(node.element)
			return node.element
		},
		heading: (node) => {
			order.push(node.element)
			return node.element
		},
		paragraph: (node) => {
			order.push(node.element)
			return node.element
		},
		rule: (node) => {
			order.push(node.element)
			return node.element
		},
		definition: (node) => {
			order.push(node.element)
			return node.element
		},
		html: (node) => {
			order.push(node.element)
			return node.element
		},
		tag: (node) => {
			order.push(node.element)
			return node.element
		},
		blockquote: (node) => {
			order.push(node.element)
			return node.element
		},
		fence: (node) => {
			order.push(node.element)
			return node.element
		},
		list: (node) => {
			order.push(node.element)
			return node.element
		},
		entry: (node) => {
			order.push(node.element)
			return node.element
		},
		table: (node) => {
			order.push(node.element)
			return node.element
		},
		text: (node) => {
			order.push(node.element)
			return node.element
		},
		emphasis: (node) => {
			order.push(node.element)
			return node.element
		},
		strike: (node) => {
			order.push(node.element)
			return node.element
		},
		code: (node) => {
			order.push(node.element)
			return node.element
		},
		break: (node) => {
			order.push(node.element)
			return node.element
		},
		link: (node) => {
			order.push(node.element)
			return node.element
		},
		image: (node) => {
			order.push(node.element)
			return node.element
		},
	}
}

export function createTextHandlers(cells: string[]): MarkdownHandlerMap<string> {
	return {
		document: (_, children) => children.join(''),
		heading: (_, children) => children.join(''),
		paragraph: (_, children) => children.join(''),
		rule: () => '',
		definition: () => '',
		html: () => '',
		tag: () => '',
		blockquote: (_, children) => children.join(''),
		fence: () => '',
		list: (_, children) => children.join(''),
		entry: (_, children) => children.join(''),
		table: (_, children) => {
			cells.push(...children)
			return children.join(',')
		},
		text: (node) => node.value,
		emphasis: (_, children) => children.join(''),
		strike: (_, children) => children.join(''),
		code: (node) => node.value,
		break: () => '',
		link: (_, children) => children.join(''),
		image: (_, children) => children.join(''),
	}
}

export function rewrite(node: MarkdownNode): MarkdownNode {
	return node.element === 'text' ? { element: 'text', value: 'X' } : node
}

export function countQuoteDepth(block: BlockNode | undefined): number {
	return block?.element === 'blockquote' ? 1 + countQuoteDepth(block.children[0]) : 0
}

export const HEADING_LEVELS = Object.freeze([1, 2, 3, 4, 5, 6])

export function readQuoteLeaf(
	node: BlockNode | undefined,
	remaining: number,
): BlockNode | undefined {
	return node?.element === 'blockquote' && remaining > 0
		? readQuoteLeaf(node.children[0], remaining - 1)
		: node
}

export function readListChain(node: BlockNode): readonly [BlockNode, number] {
	if (node.element !== 'list') return [node, 0]
	const item = assertListNode(node).items[0]
	if (item === undefined) throw new Error('expected a nested list item')
	const child = item.children[0]
	if (child === undefined) throw new Error('expected nested list content')
	const [leaf, depth] = readListChain(child)
	return [leaf, depth + 1]
}

export function isFabricatedNode(value: unknown): value is MarkdownDocument {
	return typeof value === 'object' && value !== null
}

export function isFabricatedTable(value: unknown): value is TableNode {
	return typeof value === 'object' && value !== null
}

export function narrowFixture<T>(value: unknown, guard: (candidate: unknown) => candidate is T): T {
	if (!guard(value)) throw new Error('fixture did not match the expected fabricated shape')
	return value
}

export const toHTML: MarkdownHandlerMap<string> = {
	document: (_, children) => children.join('\n'),
	heading: (node, children) => `<h${node.level}>${children.join('')}</h${node.level}>`,
	paragraph: (_, children) => `<p>${children.join('')}</p>`,
	rule: () => '<hr>',
	definition: () => '',
	html: () => '',
	tag: () => '',
	blockquote: (_, children) => `<blockquote>${children.join('\n')}</blockquote>`,
	fence: (node) => `<pre><code>${node.code}</code></pre>`,
	list: (node, children) =>
		node.ordered ? `<ol>${children.join('')}</ol>` : `<ul>${children.join('')}</ul>`,
	entry: (_, children) => `<li>${children.join('')}</li>`,
	table: (_, children) => `<table>${children.join('')}</table>`,
	text: (node) => node.value,
	emphasis: (node, children) =>
		node.strong ? `<strong>${children.join('')}</strong>` : `<em>${children.join('')}</em>`,
	strike: (_, children) => `<del>${children.join('')}</del>`,
	code: (node) => `<code>${node.value}</code>`,
	break: () => '<br>',
	link: (node, children) => `<a href="${node.href}">${children.join('')}</a>`,
	image: (node, children) => `<img src="${node.src}" alt="${children.join('')}">`,
}

export const guideCountHandlers: MarkdownHandlerMap<number> = {
	document: (_, children) => children.reduce((a, b) => a + b, 0),
	heading: (_, children) => 1 + children.reduce((a, b) => a + b, 0),
	paragraph: (_, children) => 1 + children.reduce((a, b) => a + b, 0),
	rule: () => 1,
	definition: () => 1,
	html: () => 1,
	tag: () => 1,
	blockquote: (_, children) => 1 + children.reduce((a, b) => a + b, 0),
	fence: () => 1,
	list: (_, children) => 1 + children.reduce((a, b) => a + b, 0),
	entry: (_, children) => 1 + children.reduce((a, b) => a + b, 0),
	table: (_, children) => 1 + children.reduce((a, b) => a + b, 0),
	text: () => 1,
	emphasis: (_, children) => 1 + children.reduce((a, b) => a + b, 0),
	strike: (_, children) => 1 + children.reduce((a, b) => a + b, 0),
	code: () => 1,
	break: () => 1,
	link: (_, children) => 1 + children.reduce((a, b) => a + b, 0),
	image: (_, children) => 1 + children.reduce((a, b) => a + b, 0),
}

/** Lists HTML void elements excluded from the balance scan. */
export const VOID_TAGS: ReadonlySet<string> = new Set(['br', 'hr', 'img'])

/** Collects element names opened anywhere in HTML. */
export function collectTags(html: string): ReadonlySet<string> {
	return new Set(
		Iterator.from(html.matchAll(/<([a-z][a-z0-9]*)\b/g))
			.map((match) => match[1])
			.filter((tag) => tag !== undefined),
	)
}

/** Collects element names left open or closed out of order. */
export function collectUnclosedTags(html: string): readonly string[] {
	const open: string[] = []
	for (const match of html.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*>/g)) {
		const [, slash, tag] = match
		if (tag === undefined || VOID_TAGS.has(tag)) continue
		if (slash === '') open.push(tag)
		else if (open.pop() !== tag) return [tag]
	}
	return open
}

export function isUnknownArray(value: unknown): value is readonly unknown[] {
	return Array.isArray(value)
}

export function isRecordLike(
	value: unknown,
): value is { readonly element: unknown; readonly children: unknown } {
	return typeof value === 'object' && value !== null
}

/** Reads the element discriminant of a node-like value. */
export function readElement(value: unknown): string | undefined {
	if (!isRecordLike(value)) return undefined
	const { element } = value
	return typeof element === 'string' ? element : undefined
}

/** Reads the first child of a node-like value. */
export function readFirstChild(value: unknown): unknown {
	if (!isRecordLike(value)) return undefined
	const { children } = value
	return isUnknownArray(children) ? children[0] : undefined
}

/** Measures the depth of a chain of wrapper elements. */
export function measureChainDepth(value: unknown, wrapper: string): number {
	return readElement(value) === wrapper ? 1 + measureChainDepth(readFirstChild(value), wrapper) : 0
}

/** Reads the innermost node of a wrapper chain. */
export function readChainLeaf(value: unknown, wrapper: string): unknown {
	return readElement(value) === wrapper ? readChainLeaf(readFirstChild(value), wrapper) : value
}

/** Counts non-overlapping token occurrences. */
export function countToken(text: string, token: string): number {
	return text.split(token).length - 1
}

/** Measures leading whitespace. */
export function measureIndent(line: string): number {
	return line.length - line.trimStart().length
}

/** Draws consecutive values from a fresh seeded generator. */
export function drawStream(seed: number): readonly number[] {
	const random = seededRandom(seed)
	return [random(), random(), random()]
}

// ── Case matrices ─────────────────────────────────────────────────────────────

/** Lists block sources and their narrowing functions. */
export const BLOCK_CASES: ReadonlyArray<{
	readonly element: string
	readonly source: string
	readonly narrow: (block: BlockNode) => BlockNode
}> = [
	{ element: 'heading', source: '# h', narrow: assertHeadingNode },
	{ element: 'list', source: '- a', narrow: assertListNode },
	{ element: 'table', source: '| a |\n| --- |\n| 1 |', narrow: assertTableNode },
	{ element: 'paragraph', source: 'para', narrow: assertParagraphNode },
	{ element: 'fence', source: '```\nx\n```', narrow: assertCodeBlockNode },
	{ element: 'blockquote', source: '> q', narrow: assertBlockquoteNode },
]

/** Lists inline sources and their narrowing functions. */
export const INLINE_CASES: ReadonlyArray<{
	readonly element: string
	readonly source: string
	readonly narrow: (node: InlineNode | undefined) => InlineNode
}> = [
	{ element: 'emphasis', source: '*e*', narrow: assertEmphasisNode },
	{ element: 'strike', source: '~~s~~', narrow: assertStrikeNode },
	{ element: 'code', source: '`c`', narrow: assertCodeSpanNode },
	{ element: 'link', source: '[t](/u)', narrow: assertLinkNode },
]

/** Lists markdown sources that hold exactly one link and the address and title of that link. */
export const LINK_CASES: ReadonlyArray<{
	readonly input: string
	readonly href: string
	readonly title?: string
}> = [
	{ input: '[S](https://a.example/b "1) S")', href: 'https://a.example/b', title: '1) S' },
	{ input: "[S](https://a.example/b '1) S')", href: 'https://a.example/b', title: '1) S' },
	{ input: '[S](https://a.example/b "a >) S")', href: 'https://a.example/b', title: 'a >) S' },
	{ input: '[S](<https://a.example/b> "a >) S")', href: 'https://a.example/b', title: 'a >) S' },
	{
		input: `[S](<https://a.example/b> 'a > "b") S')`,
		href: 'https://a.example/b',
		title: 'a > "b") S',
	},
	{
		input: '[S](<https://a.example/b> "a\\" >) S")',
		href: 'https://a.example/b',
		title: 'a" >) S',
	},
	{ input: '[S](<https://a.example/b> "1) T")', href: 'https://a.example/b', title: '1) T' },
	{ input: '[m](https://a.example/b ")")', href: 'https://a.example/b', title: ')' },
	{ input: '[a "m](https://a.example/b ")")', href: 'https://a.example/b', title: ')' },
	{
		input: `[m](https://a.example/b "x 'y') z")`,
		href: 'https://a.example/b',
		title: "x 'y') z",
	},
	{ input: '> [m](https://a.example/b "1\n> ) T")', href: 'https://a.example/b', title: '1\n) T' },
	{ input: '[t](<https://a.example/b (town)>)', href: 'https://a.example/b (town)' },
	{
		input: '[t](<https://a.example/b (town)> (The town))',
		href: 'https://a.example/b (town)',
		title: 'The town',
	},
	{ input: '> [t](<https://a.example/b "town"> )', href: 'https://a.example/b "town"' },
	{ input: '[x](<https://a.example/b\\> "b"> "T")', href: 'https://a.example/b> "b"', title: 'T' },
	{
		input: '[m](<https://a.example/b\\> "T") c> "U")',
		href: 'https://a.example/b> "T") c',
		title: 'U',
	},
	{ input: '[m](<https://a.example/b\\>)c> "U")', href: 'https://a.example/b>)c', title: 'U' },
	{ input: '[m](<https://a.example/b)c> "T")', href: 'https://a.example/b)c', title: 'T' },
	{
		input: '[m](<https://a.example/b "T") c> "U")',
		href: 'https://a.example/b "T") c',
		title: 'U',
	},
	{ input: '[m](\\<https://a.example/b> "T")', href: '<https://a.example/b>', title: 'T' },
	{
		input: '| a |\n| - |\n| [m](<https://a.example/b \\| c>) |',
		href: 'https://a.example/b | c',
	},
	{
		input: '| a |\n| - |\n| [m](https://a.example/b\\|c "T") |',
		href: 'https://a.example/b|c',
		title: 'T',
	},
	...['\u00a0', '\u3000', '\u2003', '\ufeff', '\u200b'].map((space) => ({
		input: `[m](https://a.example/b${space})`,
		href: `https://a.example/b${space}`,
	})),
	{ input: '[m](https://a.example/b\u00a0\n"T")', href: 'https://a.example/b\u00a0', title: 'T' },
	{
		input: '> [m](https://a.example/b\u00a0\n> "T")',
		href: 'https://a.example/b\u00a0',
		title: 'T',
	},
	{
		input: '- a\n[m](https://a.example/b\u00a0\n"T")',
		href: 'https://a.example/b\u00a0',
		title: 'T',
	},
	{ input: '[m](https://a.example/b\u00a0 "T")', href: 'https://a.example/b\u00a0', title: 'T' },
	{ input: '[m](https://a.example/b\u00a0"T")', href: 'https://a.example/b\u00a0"T"' },
	{ input: '> [m](https://a.example/b\n> )', href: 'https://a.example/b' },
	{ input: '> [m](https://a.example/b "T"\n> )', href: 'https://a.example/b', title: 'T' },
	{ input: '[t](https://a.example/b_(town) "T")', href: 'https://a.example/b_(town)', title: 'T' },
	{ input: '[m](https://a.example/b\\)c)', href: 'https://a.example/b)c' },
	{ input: '[b](https://a.example/b\\c)', href: 'https://a.example/b\\c' },
	{ input: '[m](https://a.example/b"x)y")', href: 'https://a.example/b"x' },
	{ input: '[a "x](https://a.example/b")', href: 'https://a.example/b"' },
	{ input: '[m](https://a.example/b#c "T")', href: 'https://a.example/b#c', title: 'T' },
	{ input: '[m](https://a.example/b?c (T))', href: 'https://a.example/b?c', title: 'T' },
	{
		input: '[m](https://a.example\\@c.example/b)',
		href: 'https://a.example@c.example/b',
	},
	{ input: '[m](https://a.example/b?c=1&amp;d=2)', href: 'https://a.example/b?c=1&d=2' },
	{ input: '[m](/b "a &quot;b&quot; \\&amp;")', href: '/b', title: 'a "b" &amp;' },
	{ input: '[m](/b "")', href: '/b' },
	{ input: '[![alt](/i "x](/d")](https://a.example/b)', href: 'https://a.example/b' },
	{ input: '[![a](i "x)](/d) y")](https://a.example/b)', href: 'https://a.example/b' },
	{ input: '[foo<https://a.example/b?s=](/c)>', href: 'https://a.example/b?s=](/c)' },
	{ input: '[a [b](https://a.example/b) c](/c)', href: 'https://a.example/b' },
	{ input: '![a [b](https://a.example/b)](/c)', href: 'https://a.example/b' },
	{ input: '[a <https://a.example/b> c](/c)', href: 'https://a.example/b' },
	{ input: '[m](<https://a.example/b\\>)', href: 'https://a.example/b\\' },
	{ input: '[m](<https://a.example/b\\> "T")', href: 'https://a.example/b\\' },
	{ input: '| a |\n| - |\n| [m](<https://a.example/b\\>) |', href: 'https://a.example/b\\' },
	{ input: '[S](<https://a.example/b>"a>)b")', href: 'https://a.example/b' },
	{ input: '<https://a.example/?a=1&amp;b=2>', href: 'https://a.example/?a=1&amp;b=2' },
	{ input: '<https://a.example/\\[\\>', href: 'https://a.example/\\[\\' },
	{ input: '<https://a.example/\u00a0b>', href: 'https://a.example/\u00a0b' },
	{ input: '<harbor+light@a.example>', href: 'mailto:harbor+light@a.example' },
	{ input: '[a](x?b\\&amp;c)', href: 'x?b&amp;c' },
	{ input: '[t]\n\n[t]: <https://a.example/b (town)>', href: 'https://a.example/b (town)' },
	{ input: '[x]\n\n[x]: /b?q=a\\&amp;b', href: '/b?q=a&amp;b' },
	{
		input: '[m]\n\n[m]: https://a.example\\&#46;c.example/',
		href: 'https://a.example&#46;c.example/',
	},
	{ input: '[x]\n\n> [x]: /b', href: '/b' },
	{ input: '[x]\n\n- a\n  - [x]: /b (T)', href: '/b', title: 'T' },
	{ input: '| a |\n| - |\n| [x] |\n\n[x]: /b', href: '/b' },
	{ input: '[x]: /b/one\n\n> [x]: /b/two\n>\n> [x]', href: '/b/one' },
	{ input: '[x]\n\n[x]:\n/b\n"T"', href: '/b', title: 'T' },
	{ input: '[x]\n\n[x]: /b\n"T" ok', href: '/b' },
	{ input: '[ẞ]\n\n[SS]: /b', href: '/b' },
	{ input: '[a][x]\n\n[x]: /b "1\n2"', href: '/b', title: '1\n2' },
	{ input: '[x][]\n\n[x]: <>', href: '' },
	{ input: '[x]: /b\n[x]', href: '/b' },
]

/** Lists markdown sources that hold no link and the text that stands for each. */
export const PLAIN_CASES: ReadonlyArray<{ readonly input: string; readonly text: string }> = [
	{ input: '[m](<https://a.example/b (c)\\>)', text: '[m](<https://a.example/b (c)>)' },
	{ input: '[S](/b "a" "b")', text: '[S](/b "a" "b")' },
	{ input: '[m](/b "x "y" z")', text: '[m](/b "x "y" z")' },
	{ input: '[m](/b \\"T")', text: '[m](/b "T")' },
	{ input: '[m](/b( "T)")', text: '[m](/b( "T)")' },
	{ input: '[m](/b\u0001)', text: '[m](/b\u0001)' },
	{ input: '[m](/b\u000bc)', text: '[m](/b\u000bc)' },
	{ input: '[m](/b\u000cc)', text: '[m](/b\u000cc)' },
	{ input: '[m](/b\tc)', text: '[m](/b\tc)' },
	{ input: '[m](<https://a.example/b\nc>)', text: '[m](<https://a.example/b\nc>)' },
	{ input: '[m](<https://a.example/b\nc> "T")', text: '[m](<https://a.example/b\nc> "T")' },
	{ input: '[manual](/b “The manual”)', text: '[manual](/b “The manual”)' },
	{
		input: '[ftp://example.com\n.test.example](ftp://example.com\n.test.example)',
		text: '[ftp://example.com\n.test.example](ftp://example.com\n.test.example)',
	},
	{ input: '> [m](/b\n>\u00a0"T")', text: '[m](/b\n\u00a0"T")' },
	{ input: '[foo <bar attr="](/b)">', text: '[foo <bar attr="](/b)">' },
	{ input: '<a title="[m](/b) \\* &amp;">', text: '<a title="[m](/b) \\* &amp;">' },
	{ input: '[foo`](/b)`', text: '[foo](/b)' },
	{ input: '[m] (/b)', text: '[m] (/b)' },
	{ input: '[x]: /b "T" ok', text: '[x]: /b "T" ok' },
	{ input: 'a\n[x]: /b', text: 'a\n[x]: /b' },
	{ input: '[x]:', text: '[x]:' },
	{ input: '[ ]: /b', text: '[ ]: /b' },
	{ input: '[x\n\ny]: /b', text: '[xy]: /b' },
]

/** Lists inline sources and the destination and the text of each link that a bare address gives. */
export const ADDRESS_CASES: ReadonlyArray<{
	readonly input: string
	readonly links: ReadonlyArray<readonly [href: string, text: string]>
}> = [
	{ input: 'HTTPS://A.Example/B', links: [['HTTPS://A.Example/B', 'HTTPS://A.Example/B']] },
	{ input: 'WWW.a.example', links: [] },
	{ input: 'www.a', links: [] },
	{ input: 'http://localhost', links: [] },
	{ input: 'ftp://a.example', links: [] },
	{ input: 'www.a_b.c.example', links: [['http://www.a_b.c.example', 'www.a_b.c.example']] },
	{ input: 'www.a_.b.example', links: [['http://www.a_.b.example', 'www.a_.b.example']] },
	{ input: 'www.a.b_.example', links: [] },
	{
		input: 'www.hafen-köln.example',
		links: [['http://www.hafen-köln.example', 'www.hafen-köln.example']],
	},
	{ input: 'www.a.example/b)))', links: [['http://www.a.example/b', 'www.a.example/b']] },
	{ input: 'www.a.example/(b))', links: [['http://www.a.example/(b)', 'www.a.example/(b)']] },
	{ input: 'www.a.example/)b', links: [['http://www.a.example/)b', 'www.a.example/)b']] },
	{ input: 'www.a.example/b&amp;&c;', links: [['http://www.a.example/b', 'www.a.example/b']] },
	{ input: 'www.a.example/b;', links: [['http://www.a.example/b;', 'www.a.example/b;']] },
	{ input: 'www.a.example/b&c', links: [['http://www.a.example/b&c', 'www.a.example/b&c']] },
	{ input: 'www.a.example/b<c', links: [['http://www.a.example/b', 'www.a.example/b']] },
	{ input: 'www.a.example/b?!."\'*_~', links: [['http://www.a.example/b', 'www.a.example/b']] },
	{
		input: 'www.a.example/_b_*c*`d`[e](/f)',
		links: [['http://www.a.example/_b_*c*`d`[e](/f)', 'www.a.example/_b_*c*`d`[e](/f)']],
	},
	{ input: '**www.a.example/b**', links: [['http://www.a.example/b', 'www.a.example/b']] },
	{ input: '~~a.b@c.example~~', links: [['mailto:a.b@c.example', 'a.b@c.example']] },
	{ input: '\\*www.a.example', links: [['http://www.a.example', 'www.a.example']] },
	{ input: 'https\\://a.example www\\.b.example c\\@d.example', links: [] },
	{
		input: 'a+b-c_d@e-f_g.example',
		links: [['mailto:a+b-c_d@e-f_g.example', 'a+b-c_d@e-f_g.example']],
	},
	{ input: 'a@b+c.example', links: [] },
	{ input: 'a@b.example_ a@b.example-', links: [] },
	{ input: 'a@b', links: [] },
	{ input: '@orkestrel/a@1.2.3', links: [] },
	{ input: 'Use @orkestrel/html@0.0.30 here.', links: [] },
	{ input: 'Use @orkestrel/html@0.0.30', links: [] },
	{ input: '| a |\n| - |\n| @orkestrel/html@0.0.30 |', links: [] },
	{ input: '- @orkestrel/html@0.0.30', links: [] },
	{ input: 'vite@8.4.6 x@0.0.30, (a@1.2) **vite@8.4.6** vite@8.4.6.', links: [] },
	{ input: 'crew@depot7.example', links: [['mailto:crew@depot7.example', 'crew@depot7.example']] },
	{ input: 'crew@8.example', links: [['mailto:crew@8.example', 'crew@8.example']] },
	{ input: 'crew@depot.a1', links: [['mailto:crew@depot.a1', 'crew@depot.a1']] },
	{ input: 'vite@1.0.0-beta x@1.2.3rc, crew@a.7b crew@a.7_b', links: [] },
	{ input: '[ crew@8.4 b@c.example', links: [['mailto:b@c.example', 'b@c.example']] },
	{ input: 'https://127.0.0.1', links: [['https://127.0.0.1', 'https://127.0.0.1']] },
	{ input: 'www.8.4.6', links: [['http://www.8.4.6', 'www.8.4.6']] },
	{ input: 'mailto:a@b.example', links: [] },
	{ input: '\\_a@b.example', links: [['mailto:a@b.example', 'a@b.example']] },
	{ input: '`www.a.example` <b c="www.a.example">', links: [] },
	{ input: '[a www.b.example](/c)', links: [['/c', 'a www.b.example']] },
	{ input: '![a www.b.example](/c)', links: [] },
	{ input: '[a www.b.example', links: [['http://www.b.example', 'www.b.example']] },
	{ input: '[a www.b.example `c`]', links: [['http://www.b.example', 'www.b.example']] },
	{ input: '[a www.b.example/`c`]', links: [] },
	{ input: '[a www.b.example<i>c@d.example]', links: [['http://www.b.example', 'www.b.example']] },
	{
		input: '[a www.b.example [c](/d) e@f.example',
		links: [
			['http://www.b.example', 'www.b.example'],
			['/d', 'c'],
			['mailto:e@f.example', 'e@f.example'],
		],
	},
	{
		input: '[https://example.com\n.test.example](https://example.com\n.test.example)',
		links: [['https://example.com', 'https://example.com']],
	},
]

/** Lists narrowers that accept a missing node. */
export const OPTIONAL_CASES: ReadonlyArray<{
	readonly element: string
	readonly narrow: (node: undefined) => unknown
}> = [
	{ element: 'paragraph', narrow: assertParagraphNode },
	{ element: 'emphasis', narrow: assertEmphasisNode },
	{ element: 'strike', narrow: assertStrikeNode },
	{ element: 'code', narrow: assertCodeSpanNode },
	{ element: 'link', narrow: assertLinkNode },
]

/** Lists chain builders and their wrapper and leaf elements. */
export const CHAIN_CASES: ReadonlyArray<{
	readonly wrapper: string
	readonly leaf: string
	readonly build: (levels: number) => unknown
}> = [
	{ wrapper: 'emphasis', leaf: 'text', build: buildDeepInlineNode },
	{ wrapper: 'blockquote', leaf: 'paragraph', build: buildDeepBlockNode },
]

/** Supplies projection fields retained by the wrapper. */
export const PROJECTION_PARTS: Partial<MarkdownProjection> = {
	text: 'raw',
	inlines: [{ element: 'text', value: 'x' }],
}

/** Lists HTML elements required in the projection corpus. */
export const PROJECTION_CONSTRUCT_TAGS: readonly string[] = [
	'a',
	'blockquote',
	'br',
	'code',
	'del',
	'em',
	'h1',
	'hr',
	'img',
	'li',
	'ol',
	'p',
	'pre',
	'strong',
	'table',
	'td',
	'th',
	'tr',
	'ul',
]

export interface Sample {
	readonly name: string
	readonly node: MarkdownNode
	readonly guard: (node: MarkdownNode) => boolean
}

export const samples: readonly Sample[] = [
	{ name: 'heading', node: firstBlock('# H'), guard: isHeadingNode },
	{ name: 'paragraph', node: firstBlock('text'), guard: isParagraphNode },
	{ name: 'list', node: firstBlock('- a'), guard: isListNode },
	{
		name: 'table',
		node: firstBlock('| a | b |\n| --- | --- |\n| 1 | 2 |'),
		guard: isTableNode,
	},
	{ name: 'fence', node: firstBlock('```\ncode\n```'), guard: isCodeBlockNode },
	{ name: 'blockquote', node: firstBlock('> q'), guard: isBlockquoteNode },
	{ name: 'rule', node: firstBlock('---'), guard: isThematicBreakNode },
	{ name: 'definition', node: firstBlock('[a]: /b "c"'), guard: isDefinitionNode },
	{ name: 'html', node: firstBlock('<div>'), guard: isHTMLBlockNode },
	{ name: 'tag', node: assertInlineNode('<b> a'), guard: isHTMLTagNode },
	{ name: 'text', node: assertInlineNode('plain'), guard: isTextRun },
	{ name: 'emphasis', node: assertInlineNode('*em*'), guard: isEmphasisNode },
	{ name: 'strike', node: assertInlineNode('~~late~~'), guard: isStrikeNode },
	{ name: 'code', node: assertInlineNode('`code`'), guard: isCodeSpanNode },
	{ name: 'break', node: { element: 'break' }, guard: isLineBreakNode },
	{ name: 'link', node: assertInlineNode('[t](https://example.com)'), guard: isLinkNode },
	{ name: 'image', node: assertInlineNode('![alt](image.png)'), guard: isImageNode },
]

export const blockCases: ReadonlyArray<{
	readonly markdown: string
	readonly kinds: readonly string[]
}> = [
	{ markdown: 'para\n```\ncode\n```', kinds: ['paragraph', 'fence'] },
	{ markdown: 'para\n***', kinds: ['paragraph', 'rule'] },
	{ markdown: 'para\n> quote', kinds: ['paragraph', 'blockquote'] },
	{ markdown: 'para\n- item', kinds: ['paragraph', 'list'] },
	{ markdown: 'para\n| a | b |\n| - | - |', kinds: ['paragraph', 'table'] },
]

export const cases = [
	'',
	'   ',
	'\n\n\n',
	'**',
	'`',
	'[',
	'](',
	'| | |',
	'```',
	'> > > deeply nested',
	'#'.repeat(100),
	'*'.repeat(1000), // adversarial run — must stay linear-time (no ReDoS) and not throw
	'[a](javascript:alert(1))',
	'a\0b￿',
]

export function buildWideBlocks(): readonly BlockNode[] {
	return Array.from({ length: 150_000 }, (): BlockNode => ({
		element: 'rule',
	}))
}

export function buildHTMLChain(): HTMLNode {
	return Array.from({ length: 200 }).reduce<HTMLNode>(
		(child) => ({ category: 'element', name: 'blockquote', attributes: [], children: [child] }),
		{ category: 'text', value: 'leaf' },
	)
}

export function buildWideHTML(): readonly HTMLNode[] {
	return Array.from({ length: 20_000 }, (): HTMLNode => ({
		category: 'element',
		name: 'hr',
		attributes: [],
		children: [],
	}))
}

export function readCapNode(node: BlockNode | undefined): BlockNode | undefined {
	return Array.from({ length: MAX_DEPTH }).reduce<BlockNode | undefined>((block) => {
		if (block === undefined || block.element !== 'blockquote')
			throw new Error('unreachable — chain is a pure blockquote run down to the cap')
		return block.children[0]
	}, node)
}

/** Yields three line indices while recording when a `finally` block runs on early close. */
export function* yieldTrackedMarkdownIndices(state: {
	closed: number
}): Generator<number, undefined> {
	try {
		yield 0
		yield 1
		yield 2
	} finally {
		state.closed += 1
	}
}

/** Yields one line index and completes with a non-undefined return value. */
export function* yieldCompletedMarkdownIndices(): Generator<number, number> {
	yield 0
	return 99
}

/** Collects every valid node inside a `LayoutDocument` AST and verifies span bounds. */
export function verifyLayoutSpans(
	document: LayoutTreeNode,
	spans: ReadonlyMap<LayoutTreeNode, MarkdownSpan>,
	totalLength: number,
): number {
	const stack: LayoutTreeNode[] = [document]
	const state = { count: 0 }
	while (stack.length > 0) {
		const node = stack.pop()
		if (node === undefined) continue
		const span = spans.get(node)
		if (span === undefined || span.start < 0 || span.end < span.start || span.end > totalLength) {
			throw new Error(`Missing or out-of-bounds span on ${node.structure}`)
		}
		state.count += 1
		if (
			node.structure === 'document' ||
			node.structure === 'section' ||
			node.structure === 'quote'
		) {
			for (const child of node.children) stack.push(child)
		} else if (node.structure === 'outline') {
			for (const entry of node.entries) stack.push(entry)
		} else if (node.structure === 'entry') {
			for (const child of node.children) stack.push(child)
		}
	}
	return state.count
}

/** Collects every node below and including `root`, past any depth cap of the public walk. */
export function collectNodes(root: MarkdownNode): readonly MarkdownNode[] {
	const nodes: MarkdownNode[] = [root]
	for (const node of nodes) nodes.push(...listChildren(node))
	return nodes
}

/** Lists the elements of the nodes that carry no span, which is empty for a complete span map. */
export function listUnmappedElements(
	document: MarkdownNode,
	spans: ReadonlyMap<MarkdownNode, MarkdownSpan>,
): readonly string[] {
	return collectNodes(document)
		.filter((node) => !spans.has(node))
		.map((node) => node.element)
}

/** Lists tab-indented blocks, one per block kind a list item can hold. */
export const TAB_BLOCKS: ReadonlyArray<{ readonly name: string; readonly block: string }> = [
	{ name: 'heading', block: '\t# Harbor' },
	{ name: 'paragraph', block: '\tHarbor lights' },
	{ name: 'fence', block: '\t```js\n\tlight()\n\t```' },
	{ name: 'table', block: '\t| Light |\n\t| --- |\n\t| Red |' },
	{ name: 'rule', block: '\t***' },
	{ name: 'blockquote', block: '\t> Harbor lights' },
	{ name: 'list', block: '\t- Harbor' },
]

// ── Cost proofs ───────────────────────────────────────────────────────────────
// A cost proof compares two reads of one load kind, so it holds on a slow and on a fast
// host. `measureCostRatio` doubles the shorter load two times: a linear reader costs about
// 4 times as much on the longer load and a quadratic reader about 16 times as much.

/** Separates a linear reader from a quadratic one: the geometric middle of 4 and 16. */
export const COST_RATIO_LIMIT = 8

/** Holds the shortest cost in milliseconds a measure reports, which clock noise cannot reach. */
export const COST_FLOOR = 0.02

/** Lists the load lengths a cost measure tries, each the double of the one before it. */
export const COST_LENGTHS: readonly number[] = Array.from(
	{ length: 8 },
	(_, step) => 1024 * 2 ** step,
)

/** Pairs a load kind with the builder of its text at a requested run length. */
export interface CostLoad {
	readonly name: string
	readonly build: (length: number) => string
}

/** Builds one load for each pair of a repeated run and the text that follows it. */
export function buildCostLoads(
	runs: ReadonlyArray<readonly [name: string, unit: string]>,
): readonly CostLoad[] {
	const ends = [
		['the end', ''],
		['a word', 'x'],
		['a line separator', '\u2028x'],
		['a paragraph separator', '\u2029x'],
		['a line feed', '\nx'],
	] as const
	return runs.flatMap(([name, unit]) =>
		ends.map(([follower, end]) => ({
			name: `${name} before ${follower}`,
			build: (length: number) => unit.repeat(length / unit.length) + end,
		})),
	)
}

/** Lists the white space loads a line reader meets. */
export const SPACE_LOADS: readonly CostLoad[] = buildCostLoads([
	['spaces', ' '],
	['tabs', '\t'],
	['alternating spaces and tabs', ' \t'],
	['no-break spaces', '\u00a0'],
	['line separators', '\u2028'],
	['paragraph separators', '\u2029'],
])

/** Lists the fence marker loads a fence reader meets. */
export const MARKER_LOADS: readonly CostLoad[] = buildCostLoads([
	['backticks', '`'],
	['tildes', '~'],
])

/** Builds a load that repeats `unit` between `before` and `after`. */
export function buildRepeatedLoad(name: string, unit: string, before = '', after = ''): CostLoad {
	return {
		name,
		build: (length) => before + unit.repeat(Math.ceil(length / unit.length)) + after,
	}
}

/** Lists the whole documents that the inline reader meets, one per load class. */
export const INLINE_LOADS: readonly CostLoad[] = [
	buildRepeatedLoad('a space run before a word', ' ', 'a', 'b'),
	buildRepeatedLoad('a space run that a tab ends before a line ending', ' ', 'a', '\t\nb'),
	buildRepeatedLoad('a tab run before a line ending', '\t', 'a', '\nb'),
	buildRepeatedLoad('hard breaks', 'a  \n', '', 'b'),
	{
		name: 'backtick runs of rising length',
		build: (length) =>
			Array.from(
				{ length: Math.ceil(Math.sqrt(2 * length)) },
				(_, index) => `${'`'.repeat(index + 1)}a`,
			).join(''),
	},
	{
		name: 'a code span that holds shorter backtick runs',
		build: (length) => {
			const run = '`'.repeat(Math.ceil(Math.sqrt(length)))
			return `${run}${`a${run.slice(1)}`.repeat(run.length)}a${run}`
		},
	},
	buildRepeatedLoad('one backtick run', '`', 'a'),
	buildRepeatedLoad('escaped backtick runs', '\\``'),
	buildRepeatedLoad('a table row of escaped backtick runs', '\\``', '| a |\n| - |\n| ', ' |'),
	buildRepeatedLoad('a table row of comment openers', '<!-- |', '| a |\n| - |\n| '),
	buildRepeatedLoad('a run of angle brackets', '<', 'a'),
	buildRepeatedLoad('comment openers', '<!-- ', 'a'),
	buildRepeatedLoad('tags with an open attribute value', '<a b="', 'a'),
	buildRepeatedLoad('openers with no closer', '[', 'a'),
	buildRepeatedLoad('closers with no opener', ']', 'a'),
	buildRepeatedLoad('image openers', '![', 'a'),
	buildRepeatedLoad('labels before an open destination', '[a](', 'a'),
	buildRepeatedLoad('labels before an open angle destination', '[a](<b', 'a'),
	buildRepeatedLoad('labels before a closed angle destination', '[a](<b>', 'a'),
	buildRepeatedLoad('labels before an open title', '[a](b "', 'a'),
	buildRepeatedLoad(
		'nested brackets beside a definition',
		`${'['.repeat(64)}a${']'.repeat(64)} `,
		'[b]: /c\n\n',
	),
	buildRepeatedLoad('nested images', `${'!['.repeat(64)}a${'](b)'.repeat(64)} `),
	buildRepeatedLoad('full references', '[a][b] ', '[b]: /c\n\n'),
	buildRepeatedLoad('definitions', '[a]: /b "c"\n'),
	buildRepeatedLoad('asterisks with no partner', '*a ', 'a '),
	buildRepeatedLoad('underscores with no partner', '_a ', 'a '),
	buildRepeatedLoad('closing asterisks with no partner', 'a* '),
	buildRepeatedLoad('strong openers before single closers', '**a* '),
	buildRepeatedLoad('asterisks between open underscores', '*a _b '),
	buildRepeatedLoad('one asterisk run', '*', 'a'),
	buildRepeatedLoad('tildes with no partner', '~a ', 'a '),
	buildRepeatedLoad('mailboxes with no domain', 'a@'),
	buildRepeatedLoad('closing parentheses after an address', ')', 'https://a.example/'),
	buildRepeatedLoad('refused domains in one run', '_www.a'),
	buildRepeatedLoad('addresses inside open brackets', '[https://a.example '),
	buildRepeatedLoad('double tilde openers before single closers', '~~a~ '),
	{
		name: 'nested emphasis',
		build: (length) => {
			const run = '*'.repeat(Math.ceil(length / 2))
			return `${run}a${run}`
		},
	},
	buildRepeatedLoad('ampersands', '&', 'a'),
	buildRepeatedLoad('backslashes', '\\', 'a'),
	{
		name: 'open underscores before asterisk closers',
		build: (length) => {
			const count = Math.ceil(length / 6)
			return '_a '.repeat(count) + 'b* '.repeat(count)
		},
	},
]

/** Lists the whole documents that the block reader meets, one per load class. */
export const BLOCK_LOADS: readonly CostLoad[] = [
	buildRepeatedLoad('paragraph lines', 'a b c\n'),
	buildRepeatedLoad('blank lines', '\n', 'a', 'b'),
	buildRepeatedLoad('items', '- a\n'),
	buildRepeatedLoad('empty items', '-\n'),
	buildRepeatedLoad('loose items', '- a\n\n'),
	buildRepeatedLoad('blank lines in an item', '\n', '- a\n', '  b'),
	buildRepeatedLoad('no-break space lines in an item', '  \u00a0\n', '- a\n', 'b'),
	buildRepeatedLoad('lazy lines', 'b\n', '- a\n'),
	buildRepeatedLoad('lazy tags', '<b>\n', '- a\n'),
	buildRepeatedLoad('underlines after definitions', '  [x]: /b\n  ===\n', '- a\n', '<b>\na'),
	{
		name: 'underlines under list markers at the depth cap',
		build: (length) =>
			[
				`- a\n${'  a\n'.repeat(length)}`,
				`  ${'- '.repeat(63)}x\n${'  ===\n'.repeat(Math.ceil(length / 64))}<b>`,
			].join(''),
	},
	{
		name: 'underlines under quote markers at the depth cap',
		build: (length) =>
			[
				`- a\n${'  a\n'.repeat(length)}`,
				`${`  ${'>'.repeat(63)}===\n`.repeat(Math.ceil(length / 64))}<b>\nc`,
			].join(''),
	},
	buildRepeatedLoad('quote lines', '> a\n'),
	buildRepeatedLoad('quote markers', '>', '', 'a'),
	buildRepeatedLoad('item markers', '- ', '', 'a'),
	buildRepeatedLoad('an open fence', 'a\n', '```\n'),
	buildRepeatedLoad('fence openers', '```\n'),
	buildRepeatedLoad('an open comment', 'a\n', '<!--\n'),
	buildRepeatedLoad('table rows', '| a | b |\n', '| a | b |\n| - | - |\n'),
	buildRepeatedLoad('a wide table row', '| a ', '| a |\n| - |\n'),
]

/** Builds a table whose header holds `columns` cells and whose `rows` body rows hold one cell each. */
export function buildShortRows(columns: number, rows: number): string {
	return `${'|a'.repeat(columns)}|\n${'|-'.repeat(columns)}|\n${'|a|\n'.repeat(rows)}`
}

/** Holds the thread for 1.5 ms per 1,024 characters of `text`. */
export function holdThread(text: string): void {
	const end = performance.now() + (text.length / 1024) * 1.5
	while (performance.now() < end) continue
}

/** Measures the shortest of five timed reads of `load` in milliseconds, never under {@link COST_FLOOR}. */
export function measureCost<Load>(load: Load, read: (load: Load) => unknown): number {
	const costs = Array.from({ length: 5 }, () => {
		const start = performance.now()
		read(load)
		return performance.now() - start
	})
	return Math.max(COST_FLOOR, Math.min(...costs))
}

/**
 * Measures how many times more a read costs after its load doubles two times.
 *
 * The shorter load is the first length whose read takes 4 ms, or the longest length. The
 * short and the long reads alternate, so a slow moment of the host reaches both.
 *
 * The memory cleanup of the engine starts at one length and makes the cost step up one time there.
 * When the ratio reaches {@link COST_RATIO_LIMIT}, the next two doublings are measured too and the
 * smaller ratio counts: a step stands in one span, and a quadratic reader costs 16 times in both.
 */
export function measureCostRatio<Load>(
	build: (length: number) => Load,
	read: (load: Load) => unknown,
): number {
	const length =
		COST_LENGTHS.find((candidate) => measureCost(build(candidate), read) >= 4) ??
		Math.max(...COST_LENGTHS)
	const ratio = measureCostSpan(build, read, length, 3)
	return ratio < COST_RATIO_LIMIT
		? ratio
		: Math.min(ratio, measureCostSpan(build, read, length * 4, 1))
}

/** Measures how many times more a read of `length * 4` costs than one of `length`, over `rounds`. */
export function measureCostSpan<Load>(
	build: (length: number) => Load,
	read: (load: Load) => unknown,
	length: number,
	rounds: number,
): number {
	const short = build(length)
	const long = build(length * 4)
	const costs = Array.from({ length: rounds }, () => ({
		short: measureCost(short, read),
		long: measureCost(long, read),
	}))
	return Math.min(...costs.map((cost) => cost.long)) / Math.min(...costs.map((cost) => cost.short))
}

/** Builds a cyclic `LayoutSection` object to verify guard totality. */
export function buildCyclicLayoutSection(): unknown {
	const section: {
		structure: string
		level: number
		title: { text: string; segments: unknown[] }
		children: unknown[]
	} = {
		structure: 'section',
		level: 1,
		title: { text: 'cycle', segments: [] },
		children: [],
	}
	section.children.push(section)
	return section
}

/** Builds an arbitrarily deep `LayoutSection` chain to verify stack safety in layout guards. */
export function buildDeepLayoutSection(levels: number): unknown {
	return Array.from({ length: Math.ceil(levels) }).reduce<unknown>(
		(child) => ({
			structure: 'section',
			level: 2,
			title: { text: 'deep', segments: [] },
			children: [child],
		}),
		{ structure: 'rule' },
	)
}

/** Lists pages whose content `htmlToMarkdown` carries, one state or one hard shape each. */
export const PARITY_PAGES: readonly string[] = Object.freeze([
	'<ul><li><input type="checkbox" checked disabled> a</li></ul>',
	'<ul><li><label><input type="checkbox" checked> a</label></li></ul>',
	'<ul><li><p><input type="checkbox"> a</p><p>b</p></li></ul>',
	'<p><input type="checkbox" checked> a</p>',
	'<ul><li><input type="radio" checked> a</li></ul>',
	'<ol start="3"><li>a</li></ol>',
	'<ol start="-2"><li>a</li></ol>',
	'<ol reversed><li>a</li><li>b</li></ol>',
	'<ol type="a"><li>a</li></ol>',
	'<ol><li>a</li><li value="7">b</li></ol>',
	'<details open><summary>s</summary><p>a</p></details>',
	'<details><summary>s</summary><p>a</p></details>',
	'<table><thead><tr><th align="right">a</th></tr></thead><tbody><tr><td align="right">1</td></tr></tbody></table>',
	'<table><thead><tr><th style="text-align:center">a</th></tr></thead><tbody><tr><td style="text-align:center">1</td></tr></tbody></table>',
	'<table><tbody><tr><td>1</td></tr></tbody></table>',
	'<table><caption>c</caption><thead><tr><th>a</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>',
	'<table><thead><tr><th colspan="2">a</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>',
	'<table><thead><tr><th>a</th></tr></thead><tbody><tr><td>1<br>2</td></tr></tbody></table>',
	'<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><th scope="row">1</th><td>2</td></tr></tbody></table>',
	'<pre><code class="language-ts">a</code></pre>',
	'<pre><code class="language-ts" data-meta="title">a</code></pre>',
	'<pre>a\nb</pre>',
	'<img src="https://x.test/a.png" alt="a" title="t" width="10" height="20">',
	'<a href="https://x.test" title="t" target="_blank" rel="noopener">a</a>',
	'<h2 id="x">a</h2>',
	'<p><del>a</del> <s>b</s></p>',
	'<p><ins>a</ins></p>',
	'<p><u>a</u></p>',
	'<p><mark>a</mark></p>',
	'<p>H<sub>2</sub>O x<sup>2</sup></p>',
	'<p><kbd>a</kbd></p>',
	'<p><abbr title="t">a</abbr></p>',
	'<p><q>a</q></p>',
	'<p>a<br>b</p>',
	'<p>a<br><br>b</p>',
	'<p>a</p><p></p><p>b</p>',
	'<p>a</p><p><br></p><p>b</p>',
	'<dl><dt>t</dt><dd>d</dd></dl>',
	'<figure><img src="https://x.test/a.png" alt="a"><figcaption>c</figcaption></figure>',
	'<blockquote cite="https://x.test"><p>a</p></blockquote>',
	'<ul><li><p>a</p></li><li><p>b</p></li></ul>',
	'<ul><li>a</li><li>b</li></ul>',
	'<p dir="rtl">a</p>',
	'<select><option>a</option><option selected>b</option></select>',
	'<textarea>a</textarea>',
	'<progress value="2" max="5"></progress>',
	'<p>a<strong>b</strong>c</p>',
	'<p>a<strong> b </strong>c</p>',
	'<p>a&nbsp;&nbsp;b</p>',
	'<ul><li>a</li></ul><ul><li>b</li></ul>',
	'<blockquote><p>a</p></blockquote><blockquote><p>b</p></blockquote>',
	'<ul><li></li><li>b</li></ul>',
	'<ul><li><input type="checkbox" checked></li></ul>',
	'<p>a &nbsp; b c</p>',
	'<p><kbd>\na</kbd></p>',
	'<p>a\n- b\n# c\n---</p>',
	'<p><kbd>a</kbd></p><p><br></p><input type="checkbox">',
	'<p>a</p><!DOCTYPE html><?x?>',
	'<table><tr><td><details><summary>s</summary><p>b</p></details></td></tr></table>',
	'<table><tr><th>a<br><br>b</th></tr></table>',
	'<h4>a<br><kbd>b\nc</kbd></h4>',
	'<div>a</div><div>b</div>',
	'<input type="checkbox"><section><input type="checkbox"></section>',
	'<p><small><br>a</small></p>',
	'<i><p><sup><br>a</sup></p></i>',
	'<ul><li><br><input type="checkbox" checked>a</li><li></li></ul>',
	'<ul><li><input type="checkbox"><p><small><br>a</small></p></li></ul>',
	'<ol start="1000000000"><li>a</li></ol>',
	'<ol type="A" start="3"><li><input type="checkbox" checked> a</li><li value="9"><p>b</p><ul><li>c</li></ul></li></ol>',
	'<p><code>a</code><code>b</code><del>c</del><del>d</del></p>',
	'<p><b>a</b><b>b</b><em>c</em>d</p>',
	'<p>a<em><code>x</code></em>b<strong>(c)</strong></p>',
	'<th>a<br>b</th>',
	'<table><tr><td></td></tr><tr><td>$</td><td>1</td></tr></table>',
	'<ul><li>a</li><li><p>b</p><pre><code>c\n\n</code></pre></li></ul>',
	'<dl><dt>a</dt><dd><p>b</p><p>c</p></dd></dl>',
	'<details><summary><h3>a</h3></summary><details open><summary>b</summary></details></details>',
	'<ins><p>a</p></ins><p>b <ins>c</ins></p>',
	'<p><abbr title="a\n\nb">c</abbr></p>',
	'<dl><dt><abbr title="a\n\nb">c</abbr></dt></dl>',
	'<p><img src="/a" width="3" alt="a > b"></p>',
	'<a href="/x"><kbd>a</kbd> <img src="/a" height="3"></a>',
	'<ins><div><br></div></ins>',
	'<ins><div><input type="checkbox"></div></ins>',
	'<small><tr></tr></small>',
	'<ruby><td></td></ruby>',
	'<dl><dt>a<section><dt>b</dt></section></dt><dd>c</dd></dl>',
	'<dd><section><dd></dd></section></dd>',
	'<ruby><rt>a<center><rt>b</rt></center></rt></ruby>',
	'<ruby><p>a</p><rt>b</rt></ruby>',
	'<abbr title="</abbr>">a</abbr>',
	'<details title="</details>"><summary>a</summary></details>',
	'<ul><li>a</li><li><dl><dt>b</dt><dd>c</dd></dl></li></ul>',
	'<ul><li>a<details><summary>b</summary><p>c</p></details>d</li></ul>',
	'<ul><li><input type="checkbox"> a<details><summary>b</summary><pre>c\n\nd</pre></details></li></ul>',
	'<ul><li>a</li><li><ol type="a"><li>b</li></ol></li></ul>',
	'<pre><code data-meta="a">b\n\n&lt;/pre></code></pre>',
	'<ul><li>a</li><li><pre><code data-meta="b">c</code></pre></li></ul>',
	'<p><img src="/a" width="3">\nb</p>',
	'<h1><kbd>a</kbd>\nb</h1>',
	'<ul><li><input type="checkbox"><p>a</p></li></ul>',
	'<table><tr><td><table><tr><td>a</td></tr></table></td></tr></table>',
])

/** Lists Markdown sources whose tree a page returns equal. */
export const PARITY_SOURCES: readonly string[] = Object.freeze([
	'## Two',
	'Two\n---',
	'*a* **b** ***c***',
	'~~a~~',
	'`a` `` b` ``',
	'[a](https://x.test "t")',
	'<https://x.test>',
	'![alt](https://x.test/a.png "t")',
	'a  \nb',
	'a\nb',
	'```ts title="a.ts"\nlet a\n\nb\n```',
	'    code',
	'> a\n>\n> b',
	'> > a',
	'---',
	'- a\n- b',
	'- a\n\n- b',
	'3. a\n4. b',
	'1. a',
	'0. a',
	'1. a\n\n2. b',
	'- a\n  - b\n    1. c',
	'- a\n\n  b\n\n  ```\n  c\n  ```',
	'- [ ] a\n- [x] b',
	'1. [x] a',
	'- [x] a\n  - [ ] b',
	'- a\n\n* b',
	'| a | b | c | d |\n| :-- | :-: | --: | --- |\n| 1 | 2 | 3 | 4 |',
	'| a |\n| --- |\n| x \\| y |',
	'| a |\n| --- |\n| **b** `c` [d](https://x.test) |',
	'&copy; &amp;lt;',
	'\\*a\\* \\# b',
	'```mermaid\ngraph\n```',
	'',
	'- \n- b',
	'| a | b |\n| --- | --- |\n|  | c |',
	'```\n```',
	'```\na\n\n```',
	'# a `b` *c*',
	'[`a`](https://x.test)',
	'$a$',
	'a <kbd>b</kbd> c',
	'a <kbd>*b* `c`</kbd> [d](/x)',
	'<details open>\n\n<summary>a</summary>\n\n- [x] b\n- [ ] c\n\n</details>',
	'- a\n\n  - b\n\n    c\n  - d',
	'- a\n  > b\n- c',
	'- a\n  ```\n  b\n\n  c\n  ```\n- d',
	'1. a\n   b\n2. c',
	'- # a\n  ***\n  b',
	'| a |  |\n| --- | --- |\n|  | $ |',
	'|  |\n| --- |\n| a |',
	'*a*_b_',
	'*a **b**c*',
	'***a***b',
	'a\u00a0\u00a0b',
	'a\\\nb\n===',
	'```ts a="b"\nc\n```',
	'<ol reversed>\n\n<li>a</li>\n\n<li>\n\nb\n\nc\n\n</li>\n\n</ol>',
	'<img src="/a" width="3">',
	'# a <mark>b</mark>',
	'> <details>\n>\n> a\n>\n> </details>',
])

/** Lists Markdown sources that a page returns in another shape, which one trip settles. */
export const PARITY_TRIGGERS: readonly string[] = Object.freeze([
	'[a]: https://x.test "t"\n\n[a] and [b][a]',
	'<div class="x">a</div>',
	'a[^1]\n\n[^1]: note',
	'![a *b*](https://x.test/a.png)',
	'a <!-- b --> c',
	'<section>\n\na\n\n</section>',
	'a <span class="b">c</span>',
	'<ul><li>a<li>b</ul>',
	'- a\n\n[b]: /x',
	'</li>\n\na',
	'<b>a',
	'<b>*a</b>*',
	'<table>\n\na\n\n</table>',
	'a <a href="javascript:b()">c</a>',
	'- a\n\n  </li>\n- b',
	'- <input type=checkbox> a',
	'<script>\n\na\n\n</script>',
	'<p>\n\na\n\n</p>',
	'x <b onclick="y()">z</b>',
	'<a href="/x">[b](/y)</a>',
	'<div><a href="/x"><i><a href="/y">a</a></i></a></div>',
	'<p>\n\n<b title="a\n\n</p>',
	'<table>\n\n<b>\n\n</table>',
	'<table>a</table>',
	'<h1><h2>a</h2></h1>',
	'<ruby>\n\n<rt></rt>\n\n</ruby>',
	'<div title="a>\n\n<div title=" ><img src=/a>"></div>\n\n</div>',
	'<a href="/x">\n\n- <div><a href="/y">a</a></div>\n\n</a>',
	'<p>\n\n<div title="a\n\n</p>',
	'<table>\n\n</div>\n\n</table>',
])

/** Builds a text run. */
export function buildText(value: string): InlineNode {
	return { element: 'text', value }
}

/** Lists raw HTML that a page cannot carry as written, or that names no partner. */
export const RAW_THREATS: readonly string[] = Object.freeze([
	'<script>a()</script>',
	'<b onclick="a()">b</b>',
	'<a href="javascript:a()">b</a>',
	'<a href="java&#10;script:a()">b</a>',
	'<a href="data:text/html,a">b</a>',
	'<p style="color:red">b</p>',
	'<style>b{}</style>',
	'<iframe src="/a"></iframe>',
	'<svg onload=a()><path></svg>',
	'<img src=a onerror=a()>',
	'<object data="/a"></object>',
	'<base href="//a">',
	'<form action="/a"><input type="checkbox"></form>',
	'<input type="text" value="a">',
	'<button>b</button>',
	'<textarea></p></textarea>',
	'<title></li></title>',
	'<xmp></li></xmp>',
	'<template><b>a</b></template>',
	'<b>',
	'<b title="a',
	'<b>*a</b>*',
	'<div><b></div></b>',
	'</b>',
	'</p>',
	'</li>',
	'</ul>',
	'</blockquote>',
	'</details>',
	'<li>a',
	'<td>a</td>',
	'<!-- a',
	'<!-- a --></li>',
	'<b title="</li>">a</b>',
	'<kbd><!--0--></kbd>',
	'<div title="a',
	"<div title='a>",
	'"><img src=/a>',
	'--><b>a</b>',
	'<table>a</table>',
	'<h1><h2>a</h2></h1>',
	'<a href="/a"><i><a href="/b">c</a></i></a>',
])

/**
 * Lists the raw blocks of {@link buildRawSources}: constructs that no block ends, and blocks that
 * would end one or stand in it.
 */
export const RAW_FRAGMENTS: readonly string[] = Object.freeze([
	'<div title="a>',
	"<div title='a>",
	'<div title="a><!--',
	'<div title="a',
	'<details open',
	'<!-- a',
	'<![CDATA[ a',
	'<?a',
	'<div title=" ><img src=/a>"></div>',
	"<div title=' ><!DOCTYPE html>'></div>",
	'<div title="--> ]]> ?> <img src=/b>"></div>',
	'<div><!DOCTYPE html>">',
	'<div>',
	'</div>',
	'</details>',
	'*a*',
])

/** Builds a source of raw blocks from each ordered three of {@link RAW_FRAGMENTS}. */
export function buildRawSources(): readonly string[] {
	return RAW_FRAGMENTS.flatMap((first) =>
		RAW_FRAGMENTS.flatMap((second) =>
			RAW_FRAGMENTS.map((third) => `${first}\n\n${second}\n\n${third}`),
		),
	)
}

/**
 * Writes each element of a tree as its name and its attributes, and each comment and declaration as
 * its category, in source order.
 */
export function describeElements(node: HTMLNode): readonly string[] {
	return Array.from(walkNodes(node)).flatMap((child) =>
		child.category === 'element'
			? [JSON.stringify([child.name, child.attributes])]
			: child.category === 'text' || child.category === 'document'
				? []
				: [child.category],
	)
}

/**
 * Lists the start tags that the raw nodes of a document hold, each node scanned alone, and the plain
 * elements that {@link RAW_FRAGMENTS} build with Markdown.
 */
export function describeRawTags(document: MarkdownDocument): ReadonlySet<string> {
	const raw = Array.from(walkMarkdownNodes(document)).flatMap((node) =>
		node.element === 'html' || node.element === 'tag' ? (scanMarkup(node.value) ?? []) : [],
	)
	return new Set([
		'["p",[]]',
		'["em",[]]',
		...raw.flatMap((piece) =>
			typeof piece === 'string' || piece.final
				? []
				: [JSON.stringify([piece.name, piece.attributes])],
		),
	])
}

/** Lists loads that repeat raw HTML, one per shape of its tags. */
export const RAW_LOADS: readonly CostLoad[] = [
	buildRepeatedLoad('paired tags in a line', '<kbd>a</kbd> b '),
	buildRepeatedLoad('raw blocks around Markdown', '<details>\n\na\n\n</details>\n\n'),
	buildRepeatedLoad('start tags with no partner', '<b>'),
	buildRepeatedLoad('end tags with no partner', '</b>'),
	buildRepeatedLoad('crossed tags', '<b><u></b></u>'),
	buildRepeatedLoad('list items with no end tag', '<li>a', '<ul>', '</ul>'),
	buildRepeatedLoad('comments', '<!-- a -->', 'b '),
	buildRepeatedLoad('links around links', '<a href="/a">[b](/c)'),
	buildRepeatedLoad('attribute values that no quote ends', '<div title="a>\n\n'),
	buildRepeatedLoad('raw blocks in a raw table', '<b>\n\n', '<table>\n\n', '</table>'),
	buildRepeatedLoad('terms that close each other', '<dt>a<dd>b', '<dl>', '</dl>'),
]

/**
 * Lists loads whose text or attribute value holds lines without a word, 8 times as long as asked,
 * because a rescan of them costs little on a short load.
 */
export const BLANK_LOADS: readonly CostLoad[] = [
	buildRepeatedLoad('no-break space lines in a term', '\n\u00a0', '<dl><dt>a', 'b</dt></dl>'),
	buildRepeatedLoad(
		'line feeds in an attribute value',
		'\n',
		'<details><summary><abbr title="a',
		'">b</abbr></summary></details>',
	),
	buildRepeatedLoad(
		'line feeds in the raw block of a tight list',
		'\n\n',
		'<ul><li>a<dl><dt>b</dt></dl><pre>',
		'c</pre></li></ul>',
	),
].map(({ name, build }) => ({ name, build: (length) => build(length * 8) }))

/** Builds a page of tables, each one in the cell of the one around it. */
export function buildTableChain(depth: number): HTMLNode {
	return parseHTML(`${'<table><tr><td>'.repeat(depth)}a${'</td></tr></table>'.repeat(depth)}`)
}

/**
 * Projects a page with a handler that records each cell, and that gives each one `words` when they
 * are stated.
 */
export function foldCells(
	page: HTMLNode,
	words?: string,
): { readonly calls: readonly string[]; readonly document: MarkdownDocument } {
	const calls: string[] = []
	const projection = foldNode<MarkdownProjection>(page, {
		document: projectHTMLNode,
		element: (node, children) => {
			const projected = projectHTMLNode(node, children)
			if (node.name !== 'td') return projected
			calls.push(node.name)
			return words === undefined
				? projected
				: createProjection({ cells: [{ align: undefined, inlines: [buildText(words)] }] })
		},
		text: projectHTMLLeaf,
		comment: projectHTMLLeaf,
		doctype: projectHTMLLeaf,
	})
	return { calls, document: { element: 'document', children: projectionToBlocks(projection) } }
}

/** Takes a tree to a page and back. */
export function tripMarkdown(document: MarkdownDocument): MarkdownDocument {
	return projectHTML(renderMarkdownHTML(document))
}

/** Places two pages beside each other and inside each element that holds blocks. */
export function buildPagePairs(first: string, second: string): readonly string[] {
	return [
		`${first}${second}`,
		`<ul><li>${first}</li><li>${second}</li></ul>`,
		`<ol type="a"><li>${first}${second}</li></ol>`,
		`<blockquote>${first}</blockquote><details open><summary>${second}</summary>${first}</details>`,
		`<table><tr><td>${first}</td><td>${second}</td></tr></table>`,
	]
}

/** Places two Markdown sources beside each other and inside each block that holds blocks. */
export function buildSourcePairs(first: string, second: string): readonly string[] {
	const indented = second.replace(/^(?=.)/gm, '  ')
	return [
		`${first}\n\n${second}`,
		`- ${first.replace(/\n(?=.)/g, '\n  ')}\n${indented}\n- c`,
		`<details open>\n\n${first}\n\n</details>\n\n${second.replace(/^/gm, '> ')}`,
	]
}
