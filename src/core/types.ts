import type { EscapeStyle } from '@orkestrel/csv'
import type { ElementNode } from '@orkestrel/html'

//  Markdown AST
//
// A {@link MarkdownInterface} parses a markdown document into a typed AST — a
// discriminated union of node values keyed by their `element` (the axis that
// varies: never `kind` / `type`). The AST is the primary contract
// (render-agnostic, exhaustively testable); three separate projections carry it out
// to sanitized HTML, out to canonical markdown, and in from an HTML AST. Block nodes
// carry document structure;
// {@link InlineNode}s carry the inline content of a heading / paragraph / list item
// / table cell. Every node is plain readonly data — no behaviour.

/**
 * Names the horizontal alignment of a GFM table column, as declared by its delimiter row
 * (`:---` left, `---:` right, `:---:` center). A bare `---` delimiter is represented
 * by `null` in {@link TableNode.align}: the positional array requires one entry per
 * column, JSON cannot carry `undefined` in an array, and the bare delimiter is an
 * explicit no-alignment marker rather than an omitted value.
 *
 * @remarks
 * The other place absence appears is {@link MarkdownCell.align}, which holds
 * `undefined` when the projected cell declared no alignment. That member is a plain
 * optional property on one cell rather than an entry in a positional array, so it
 * takes the ordinary `undefined` instead of the in-band `null` marker.
 */
export type TableAlign = 'left' | 'right' | 'center'

/**
 * Represents the parsed parts of a single list-item line — the value the block phase's
 * list detector returns for a `-` / `*` / `+` bullet or a `1.` / `1)` ordinal line.
 */
export interface ListItemMatch {
	/** Holds `true` for an ordered (`1.` / `1)`) item, `false` for a bullet (`-` / `*` / `+`). */
	readonly ordered: boolean
	/** Holds the ordinal of an ordered item (its number); `1` for a bullet. */
	readonly start: number
	/** Holds the item's text after the marker. */
	readonly content: string
	/** Holds the leading-space indent of the marker. */
	readonly indent: number
	/** Holds the full marker width (indent + bullet/ordinal + the following space) — the continuation indent. */
	readonly marker: number
}

/**
 * Represents the parsed parts of a single ATX heading line — the value the block phase's heading
 * detector returns for a `#` … `######` line.
 */
export interface HeadingMatch {
	/** Holds the heading's level, 1 to 6. */
	readonly level: number
	/** Holds the heading's raw inline text, with an optional closing `#` run stripped. */
	readonly text: string
	/** Holds the offset of {@link HeadingMatch.text} inside the original line. */
	readonly offset: number
}

/**
 * Represents the parsed parts of a fenced-code opening line — the value the block phase's fence
 * detector returns for a ```` ``` ```` or `~~~` opener.
 */
export interface FenceMatch {
	/** Holds the exact fence run; a closer must repeat the same character at least as long. */
	readonly marker: string
	/** Holds the first word of the info string, or `undefined` when the fence declares none. */
	readonly lang: string | undefined
	/** Holds the info string after its first word, or `undefined` when no other word follows. */
	readonly meta: string | undefined
}

/** Represents one parsed whole-input fenced code block and its optional language tag. */
export interface FenceBlock {
	/** Holds the fence's declared language tag when present. */
	readonly language?: string
	/** Holds the literal body text between the opening and closing fence lines. */
	readonly text: string
}

/** Names the start condition of an HTML block, in the order of CommonMark 0.31.2 section 4.6. */
export type HTMLBlockCondition =
	| 'literal'
	| 'comment'
	| 'instruction'
	| 'declaration'
	| 'cdata'
	| 'block'
	| 'complete'

/**
 * Represents the located extent of one inline code span — the value the inline phase's code
 * scanner returns for a matched backtick run.
 */
export interface CodeSpanMatch {
	/** Holds the span's literal text, with one padding space stripped from each end. */
	readonly value: string
	/** Holds the index one past the span's closing backtick run, exclusive. */
	readonly end: number
}

/** Represents the resolved address and title of a link, an image, or a definition. */
export interface LinkResource {
	/** Holds the resolved address. */
	readonly href: string
	/** Holds the resolved title, which is absent when the source holds none or an empty one. */
	readonly title?: string
}

/** Represents one read part of a link — a destination, a title, or a label. */
export interface LinkPartMatch {
	/** Holds the part's text; a destination and a title are resolved, and a label is as written. */
	readonly value: string
	/** Holds the index one past the part's syntax, exclusive. */
	readonly end: number
}

/** Represents a link resource and the source offset where it ends. */
export interface LinkResourceMatch extends LinkResource {
	/** Holds the index one past the resource's syntax, exclusive. */
	readonly end: number
}

/**
 * Represents the located syntax bounds and the resource of one link, image, autolink, or bare
 * address — the value the inline phase's link locators return.
 */
export interface LinkBounds extends LinkResourceMatch {
	/** Holds the index of the label's closing `]`, of an autolink's `>`, or one past a bare address. */
	readonly close: number
}

/** Represents the marker of a task item read from the start of a paragraph. */
export interface TaskMarkerMatch {
	/** Holds `true` for `[x]` or `[X]`, `false` for `[ ]`. */
	readonly checked: boolean
	/** Holds the index of the first content character after the marker. */
	readonly end: number
}

/** Represents one place where a bare address can stand inside open brackets. */
export interface AddressCandidate {
	/** Holds the index of the first character of a scheme or of `www.`, or of the `@` of a mailbox. */
	readonly index: number
	/** Holds the first index that the local part of a mailbox can take. */
	readonly from: number
}

/** Represents one link reference definition read from the start of a text. */
export interface LinkDefinition extends LinkResourceMatch {
	/** Holds the label as written, between its brackets. */
	readonly label: string
}

/** Represents every construct of one inline window that binds tighter than emphasis, by start index. */
export interface InlineBounds {
	/** Holds each code span. */
	readonly codes: ReadonlyMap<number, CodeSpanMatch>
	/** Holds each link, image, and autolink; an image starts at its `!`. */
	readonly links: ReadonlyMap<number, LinkBounds>
	/** Holds the index one past each raw HTML tag, exclusive. */
	readonly tags: ReadonlyMap<number, number>
	/** Holds each bare address outside link text and outside the alternative content of an image. */
	readonly addresses: ReadonlyMap<number, LinkBounds>
}

/**
 * Represents the located content and syntax bounds of one emphasis or struck run — the value the
 * inline phase's emphasis locator returns for a matched marker run.
 */
export interface EmphasisBounds {
	/** Holds `true` for a doubled marker (`**strong**`, `~~struck~~`), `false` for a single one. */
	readonly strong: boolean
	/** Holds the index of the run's first content character. */
	readonly open: number
	/** Holds the index of the closing marker run's first character. */
	readonly close: number
	/** Holds the index one past the closing marker run, exclusive. */
	readonly end: number
}

/**
 * Represents the scanned result of one `[text](href)` link — the node the inline phase's link
 * scanner built from {@link LinkBounds} and where the scan resumes.
 */
export interface LinkScan {
	/** Holds the scanned link, its text already scanned into inline children. */
	readonly node: LinkNode
	/** Holds the index one past the destination's closing `)`, exclusive. */
	readonly end: number
}

/**
 * Represents the scanned result of one emphasis run — the node the inline phase's emphasis
 * scanner built from {@link EmphasisBounds} and where the scan resumes.
 */
export interface EmphasisScan {
	/** Holds the scanned emphasis run, its content already scanned into inline children. */
	readonly node: EmphasisNode
	/** Holds the index one past the closing marker run, exclusive. */
	readonly end: number
}

/** Represents an inline construct and the source offset where scanning resumes. */
export interface MarkdownInlineScan {
	readonly node: InlineNode
	readonly end: number
}

/**
 * Represents the result of collecting one GFM table — the node the construct scanner built and
 * where the block phase resumes.
 */
export interface TableCollection {
	/** Holds the collected table. */
	readonly node: TableNode
	/** Holds the index of the first line after the table. */
	readonly next: number
}

/**
 * Represents the result of collecting one list — the node the construct scanner built and where
 * the block phase resumes.
 */
export interface ListCollection {
	/** Holds the collected list. */
	readonly node: ListNode
	/** Holds the index of the first line after the list. */
	readonly next: number
}

/**
 * Addresses a half-open region of the original markdown string, in UTF-16 code units —
 * `start` inclusive, `end` exclusive. The provenance a parse records for a node and
 * {@link MarkdownInterface.span} reads back.
 *
 * @remarks
 * The coordinates address the string the handle was constructed from, never the line
 * text a later phase walks, so `markdown.slice(span.start, span.end)` returns the
 * original source region the node was produced from. That region is not the node's
 * value: it carries the syntax the value drops, such as a `\` escape marker, and the
 * characters that normalization removed, such as a trailing space the paragraph phase
 * trimmed. The text node of `'a \nb'` has the `value` `a\nb` and reports
 * `{ start: 0, end: 4 }`, which slices the whole `a \nb`. Read a value off the node
 * and a region off the source; never derive either from the other. The region's length
 * is `end - start`; no length member exists to drift from the two offsets.
 */
export interface MarkdownSpan {
	/** Holds the first code unit of the region, inclusive. */
	readonly start: number
	/** Holds the code unit one past the region's last, exclusive. */
	readonly end: number
}

/**
 * Maps one run of a {@link MarkdownSource} back to the region of the original
 * markdown string it was taken from.
 *
 * @remarks
 * `offset` addresses {@link MarkdownSource.text}; `start` and `end` address the
 * original string. The run's original length derives from `end - start` rather than
 * being stored beside them, so no length member exists to drift. The run's derived
 * extent ends where the next segment's `offset` begins, so a run may cover more of the
 * original than it holds derived: the separator run `joinSources` records over a
 * normalized `\r\n` terminator is one derived code unit over a two-unit original
 * region. Several derived units can map to one original unit, as the spaces of a partly
 * consumed tab do.
 *
 * `projectMarkdownSpan` resolves a derived position `p` against that shape by the following
 * rules rather than by a single affine relation:
 *
 * - strictly inside the run, `p` projects to `start + (p - offset)`;
 * - at the run's derived end, `p` projects to `end`, so the boundary claims the run's
 *   whole original region instead of the prefix an affine step would reach — which is
 *   how the preceding one-unit `\r\n` separator run reports its two-unit region;
 * - a zero-width `p` that coincides with a later segment's `offset` resolves through the
 *   last segment whose `offset` equals `p`, skipping every earlier segment at that
 *   position whatever its extent, so a discontinuous abutment reports that final run's
 *   `start` rather than the earlier run's `end`.
 *
 * The mapping is therefore affine strictly inside a run and clamped at its end.
 */
export interface MarkdownSegment {
	/** Holds the first code unit of the run inside {@link MarkdownSource.text}. */
	readonly offset: number
	/** Holds the first code unit of the original-string region the run was produced from, inclusive. */
	readonly start: number
	/** Holds the code unit one past that region's last, exclusive. */
	readonly end: number
}

/**
 * Pairs a piece of derived markdown text with the runs mapping it back to the
 * original string — what `splitLines` returns per line, so every phase downstream of
 * it keeps original coordinates instead of reconstructing them from node values.
 *
 * @remarks
 * `text` is the line a parser reads: its terminator, `>` quote marker, or leading
 * indent already removed. `segments` run in ascending `offset` order, one run per
 * contiguous stretch of the original; a piece assembled from separate stretches
 * carries one segment per stretch.
 *
 * The runs need not cover every position of `text`. `joinSources` records a segment
 * for its separator only where the two sides leave a gap in the original, so joining
 * two abutting regions with a separator leaves that separator's derived position
 * uncovered. `projectMarkdownSpan` resolves a range's two boundaries against the runs
 * independently: it reports `undefined` when either boundary lands in an uncovered
 * position, and it bridges an uncovered interior when both boundaries resolve. Test
 * coverage with `projectMarkdownSpan` rather than assuming it.
 */
export interface MarkdownSource {
	/** Holds the derived text a parser reads. */
	readonly text: string
	/** Holds the runs mapping `text` back to the original string, in ascending `offset` order. */
	readonly segments: readonly MarkdownSegment[]
}

/**
 * Represents a run of plain text — the leaf inline node. `value` is the decoded text with
 * markdown escapes (`\*`, `\_`, …) already resolved to their literal characters;
 * html's text encoder escapes `&`, `<`, `>` on the way out; `"` and `'` stay literal
 * in character data.
 */
export interface TextRun {
	readonly element: 'text'
	/** Holds the literal text content (escapes resolved, not yet HTML-escaped). */
	readonly value: string
}

/**
 * Represents emphasized inline content — `*italic*` / `_italic_` (`strong: false`) or
 * `**bold**` / `__bold__` (`strong: true`). `children` are the nested inline nodes,
 * so emphasis composes (a `**bold _and italic_**` is a strong node wrapping a text
 * node and an emphasis node).
 */
export interface EmphasisNode {
	readonly element: 'emphasis'
	/** Holds `true` for strong (`**` / `__`, → `<strong>`); `false` for ordinary emphasis (`*` / `_`, → `<em>`). */
	readonly strong: boolean
	/** Holds the emphasized inline content. */
	readonly children: readonly InlineNode[]
}

/**
 * Represents struck inline content — `~struck~` or `~~struck~~`, rendered as a `del` element.
 * `children` are the nested inline nodes.
 */
export interface StrikeNode {
	readonly element: 'strike'
	/** Holds the struck inline content. */
	readonly children: readonly InlineNode[]
}

/**
 * Represents an inline code span — `` `code` ``. `value` is the verbatim span text; no inner
 * markdown is parsed (code is literal), and the renderer HTML-escapes it inside a
 * `<code>` element.
 */
export interface CodeSpanNode {
	readonly element: 'code'
	/** Holds the verbatim code text (no inner markdown; HTML-escaped at render). */
	readonly value: string
}

/**
 * Represents a GFM hard line break — two or more trailing spaces before a newline in
 * markdown source, a `br` element in HTML.
 */
export interface LineBreakNode {
	readonly element: 'break'
}

/**
 * Represents an inline link — `[text](href)`. `children` are the inline nodes of the link text.
 * At render, html's floor removes a refused `href` attribute and the link keeps its
 * text; {@link htmlToMarkdown} instead stores a refused destination as `''`.
 */
export interface LinkNode {
	readonly element: 'link'
	/** Holds the link destination (sanitized + attribute-escaped at render). */
	readonly href: string
	/** Holds the link title, if any. */
	readonly title?: string
	/** Holds the inline content of the link text. */
	readonly children: readonly InlineNode[]
}

/**
 * Represents an inline image — `![alt](src)`. `children` are the inline nodes of the
 * alternative content and `src` is the image destination.
 */
export interface ImageNode {
	readonly element: 'image'
	/** Holds the image destination. */
	readonly src: string
	/** Holds the image title, if any. */
	readonly title?: string
	/** Holds the inline alternative content. */
	readonly children: readonly InlineNode[]
}

/**
 * Represents one raw HTML tag, comment, processing instruction, declaration, or CDATA section inside
 * inline content. A start tag and its end tag are two nodes with the content between them.
 */
export interface HTMLTagNode {
	readonly element: 'tag'
	/** Holds the verbatim source. */
	readonly value: string
}

/** Represents a node that can appear inside inline content (a heading / paragraph / cell / list item / link text). */
export type InlineNode =
	| TextRun
	| EmphasisNode
	| StrikeNode
	| CodeSpanNode
	| LineBreakNode
	| LinkNode
	| ImageNode
	| HTMLTagNode

/**
 * Represents an ATX heading — `#` … `######`. `level` is 1–6 (the number of leading `#`),
 * `children` the inline content of the heading text.
 */
export interface HeadingNode {
	readonly element: 'heading'
	/** Holds the heading level, 1 (`#`) through 6 (`######`). */
	readonly level: number
	/** Holds the inline content of the heading text. */
	readonly children: readonly InlineNode[]
}

/** Represents a paragraph — a run of non-blank lines that is not another block; `children` its inline content. */
export interface ParagraphNode {
	readonly element: 'paragraph'
	/** Holds the inline content of the paragraph. */
	readonly children: readonly InlineNode[]
}

/** Represents one item of a {@link ListNode} — `children` the block content of the item (typically one paragraph, plus any nested list). */
export interface ListItemNode {
	readonly element: 'entry'
	/** Holds whether the box of a task item is checked, which is absent for any other item. */
	readonly checked?: boolean
	/** Holds the block content of the list item (its text as a paragraph, plus any nested list). */
	readonly children: readonly BlockNode[]
}

/**
 * Represents a list — bulleted (`-` / `*` / `+`, `ordered: false`) or numbered (`1.` / `1)`,
 * `ordered: true`). `start` is the first ordinal of an ordered list (usually `1`).
 * Nesting is expressed by a {@link ListNode} appearing in a {@link ListItemNode}'s
 * `children`.
 */
export interface ListNode {
	readonly element: 'list'
	/** Holds `true` for an ordered (numbered) list (→ `<ol>`); `false` for a bulleted list (→ `<ul>`). */
	readonly ordered: boolean
	/** Holds the starting ordinal of an ordered list (the first item's number); `1` for a bulleted list. */
	readonly start: number
	/**
	 * Holds `true` when the list is loose, which writes each paragraph of an item in a `p`, and is
	 * absent for a tight list.
	 *
	 * @remarks
	 * A list is loose when a blank line stands between two items, or between two blocks of one item
	 * (CommonMark 0.31.2 section 5.3). It is also loose when two blocks of an item cannot be written
	 * without a blank line between them, as `matchesLooseItem` reports.
	 */
	readonly loose?: boolean
	/** Holds the list's items, in order. */
	readonly items: readonly ListItemNode[]
}

/**
 * Represents a GFM table — `header` the inline content of each header cell, `rows` the body
 * rows (each a list of cells, each cell inline content), `align` the per-column
 * alignment from the delimiter row. A short body row is padded with empty cells; an
 * over-long one is truncated to the header's column count.
 */
export interface TableNode {
	readonly element: 'table'
	/** Holds the header row — one cell of inline content per column. */
	readonly header: ReadonlyArray<readonly InlineNode[]>
	/** Holds the body rows — each a list of cells, each cell inline content. */
	readonly rows: ReadonlyArray<ReadonlyArray<readonly InlineNode[]>>
	/**
	 * Holds the per-column alignment from the delimiter row, in column order. `null`
	 * represents a bare `---` delimiter because this positional array requires one
	 * entry per column, JSON cannot carry `undefined` in an array, and the delimiter
	 * is an explicit no-alignment marker rather than an omitted value.
	 */
	readonly align: ReadonlyArray<TableAlign | null>
}

/**
 * Represents a fenced code block — ```` ```lang ````. `code` is the verbatim block content (no
 * inner markdown; the closing fence and the trailing newline are stripped), `lang`
 * the info-string language tag (the first word after the opening fence), and `meta` the
 * rest of the info string; each is absent when the info string holds none.
 *
 * @remarks
 * `lang` and `meta` hold the decoded info string of CommonMark 0.31.2 section 4.5, divided at
 * its first space or tab. `meta` mirrors the `Code.meta` field of mdast.
 */
export interface CodeBlockNode {
	readonly element: 'fence'
	/** Holds the info-string language tag (first word after the opening fence), if any. */
	readonly lang?: string
	/** Holds the info string after its first word, if any. */
	readonly meta?: string
	/** Holds the verbatim code content (no inner markdown; HTML-escaped at render). */
	readonly code: string
}

/** Represents a blockquote — `>`-prefixed lines; `children` the block content parsed from the de-quoted lines (so quotes nest). */
export interface BlockquoteNode {
	readonly element: 'blockquote'
	/** Holds the block content of the quote (the `>`-stripped lines, re-parsed as blocks). */
	readonly children: readonly BlockNode[]
}

/** Represents a thematic break — a horizontal rule (`---` / `***` / `___` on its own line). */
export interface ThematicBreakNode {
	readonly element: 'rule'
}

/**
 * Represents a link reference definition — `[label]: href "title"`. A repeated label keeps its
 * node, and the first definition of a label resolves every reference to it.
 */
export interface DefinitionNode {
	readonly element: 'definition'
	/** Holds the label as written. */
	readonly label: string
	/** Holds the resolved address. */
	readonly href: string
	/** Holds the resolved title, if any. */
	readonly title?: string
}

/**
 * Represents a raw HTML block. A start tag and its end tag can stand in two blocks with Markdown
 * blocks between them.
 */
export interface HTMLBlockNode {
	readonly element: 'html'
	/** Holds the verbatim source lines. */
	readonly value: string
}

/** Represents a node that can appear at the block level of a document (or inside a list item / blockquote). */
export type BlockNode =
	| HeadingNode
	| ParagraphNode
	| ListNode
	| TableNode
	| CodeBlockNode
	| BlockquoteNode
	| ThematicBreakNode
	| DefinitionNode
	| HTMLBlockNode

/**
 * Represents the root of a parsed markdown AST — the ordered block children of the whole
 * document. The value {@link MarkdownInterface.document} holds.
 */
export interface MarkdownDocument {
	readonly element: 'document'
	/** Holds the document's top-level block nodes, in source order. */
	readonly children: readonly BlockNode[]
}

/**
 * Represents any node in a markdown AST — the {@link MarkdownDocument} root, a {@link BlockNode},
 * a {@link ListItemNode}, or an {@link InlineNode}. The exhaustive set every
 * projection's `switch` covers.
 */
export type MarkdownNode = MarkdownDocument | BlockNode | ListItemNode | InlineNode

/**
 * Represents one projected table cell — the inline content and alignment of a `th` / `td`.
 *
 * @remarks
 * {@link htmlToMarkdown} derives a projected table's header row from the source HTML
 * structure rather than from any flag a cell carries: the header is the first
 * `th`-bearing row, and every row after it becomes a body row.
 */
export interface MarkdownCell {
	/** Holds the alignment the cell's `text-align` style or `align` attribute declared; `undefined` when neither did. */
	readonly align: TableAlign | undefined
	/** Holds the cell's inline content — a table cell is inline-only, so block content flattens to text. */
	readonly inlines: readonly InlineNode[]
}

/**
 * Represents what one HTML node projects to on the way to markdown — the fold value
 * `htmlToMarkdown` carries up the AST.
 *
 * @remarks
 * A node projects to several things at once because markdown decides late what a
 * given HTML subtree becomes: a `td`'s content is inline in a table and a paragraph
 * outside one, and a `code` body is a code span in prose and a verbatim code block
 * under a `pre`. Rather than guess, each node reports every view its ancestors could
 * need, and the ancestor that knows the context takes the one it wants.
 *
 * - `blocks` / `inlines` — the block and inline views. They are exclusive by
 *   construction: when a node contributes a block, the inline runs around it
 *   are wrapped into paragraphs, so `blocks` being non-empty means `inlines` is
 *   empty and no interleaving is ever lost.
 * - `text` — the raw, uncollapsed, unescaped subtree text a code span and a
 *   `pre > code` body need verbatim. An `UNSAFE_ELEMENTS` subtree contributes none
 *   of it, so a script body can never resurface as prose.
 * - `cells` / `rows` — table structure in flight. A cell travels up to its `tr` and a
 *   row up to its `table`, passing through the `thead` / `tbody` wrappers between
 *   them untouched; whatever never reaches a table degrades to paragraphs.
 */
export interface MarkdownProjection {
	/** Holds the node's block content, with any surrounding inline runs already wrapped into paragraphs. */
	readonly blocks: readonly BlockNode[]
	/** Holds the node's inline content; empty whenever `blocks` is not. */
	readonly inlines: readonly InlineNode[]
	/** Holds the raw subtree text, whitespace uncollapsed and escapes unresolved. */
	readonly text: string
	/** Holds the cells this node contributes to an enclosing row. */
	readonly cells: readonly MarkdownCell[]
	/** Holds the rows this node contributes to an enclosing table — each its cells, in column order. */
	readonly rows: ReadonlyArray<readonly MarkdownCell[]>
	/** Pairs each `th` and `td` under this node, outside a nested table, with its cell; absent without one. */
	readonly slots?: ReadonlyArray<readonly [element: ElementNode, cell: MarkdownCell]>
	/** Holds `true` when a paragraph of `blocks` stands in a `p`, and is absent otherwise. */
	readonly spaced?: boolean
}

/**
 * Represents a fold handler for one AST element — receives the node and its children
 * already folded to `T`, and produces the node's own `T`. The building block of a
 * {@link MarkdownHandlerMap} catamorphism table.
 */
export type MarkdownHandler<TNode, T> = (node: TNode, children: readonly T[]) => T

/**
 * Represents the total catamorphism table for {@link MarkdownInterface.fold} — one
 * {@link MarkdownHandler} per AST element, keyed by its `element` discriminant. Every
 * key is required: a fold is total over the AST, so there is no element it can skip.
 */
export interface MarkdownHandlerMap<T> {
	/** Folds a {@link MarkdownDocument} root from its already-folded block children. */
	readonly document: MarkdownHandler<MarkdownDocument, T>
	/** Folds a {@link HeadingNode} from its already-folded inline children. */
	readonly heading: MarkdownHandler<HeadingNode, T>
	/** Folds a {@link ParagraphNode} from its already-folded inline children. */
	readonly paragraph: MarkdownHandler<ParagraphNode, T>
	/** Folds a {@link ThematicBreakNode} (leaf — always called with an empty children list). */
	readonly rule: MarkdownHandler<ThematicBreakNode, T>
	/** Folds a {@link BlockquoteNode} from its already-folded block children. */
	readonly blockquote: MarkdownHandler<BlockquoteNode, T>
	/** Folds a {@link CodeBlockNode} (leaf — always called with an empty children list). */
	readonly fence: MarkdownHandler<CodeBlockNode, T>
	/** Folds a {@link ListNode} from its already-folded item children. */
	readonly list: MarkdownHandler<ListNode, T>
	/** Folds a {@link ListItemNode} from its already-folded block children. */
	readonly entry: MarkdownHandler<ListItemNode, T>
	/**
	 * Folds a {@link TableNode} from its cells' already-folded inline nodes, flattened
	 * to one folded `T` per inline node — header cells first (column order), then body
	 * rows' cells (row order, then column order). It is not a leaf: recover cell
	 * boundaries from `node.header[c].length` / `node.rows[r][c].length` against the
	 * flat `children` list.
	 */
	readonly table: MarkdownHandler<TableNode, T>
	/** Folds a {@link DefinitionNode} (leaf — always called with an empty children list). */
	readonly definition: MarkdownHandler<DefinitionNode, T>
	/** Folds an {@link HTMLBlockNode} (leaf — always called with an empty children list). */
	readonly html: MarkdownHandler<HTMLBlockNode, T>
	/** Folds a {@link TextRun} (leaf — always called with an empty children list). */
	readonly text: MarkdownHandler<TextRun, T>
	/** Folds an {@link EmphasisNode} from its already-folded inline children. */
	readonly emphasis: MarkdownHandler<EmphasisNode, T>
	/** Folds a {@link StrikeNode} from its already-folded inline children. */
	readonly strike: MarkdownHandler<StrikeNode, T>
	/** Folds a {@link CodeSpanNode} (leaf — always called with an empty children list). */
	readonly code: MarkdownHandler<CodeSpanNode, T>
	/** Folds a {@link LineBreakNode} (leaf — always called with an empty children list). */
	readonly break: MarkdownHandler<LineBreakNode, T>
	/** Folds a {@link LinkNode} from its already-folded inline children. */
	readonly link: MarkdownHandler<LinkNode, T>
	/** Folds an {@link ImageNode} from its already-folded alternative content. */
	readonly image: MarkdownHandler<ImageNode, T>
	/** Folds an {@link HTMLTagNode} (leaf — always called with an empty children list). */
	readonly tag: MarkdownHandler<HTMLTagNode, T>
}

/**
 * Represents a copy-on-write node rewrite applied bottom-up by {@link MarkdownInterface.map} —
 * receives one node (its own children already rewritten) and returns its
 * replacement (the same node, unchanged, or a new node).
 */
export type MarkdownRewriteHandler = (node: MarkdownNode) => MarkdownNode

/**
 * Pairs a parsed document with the {@link MarkdownSpan} of each of its nodes — what
 * `parseMarkdownProvenance` returns, and what `parseMarkdown` projects the document out of.
 *
 * @remarks
 * `spans` is keyed by node identity, so it addresses the nodes of that document and
 * no other. A node the parse merged from adjacent scanner output — the text run
 * `coalesceText` joins — is present and carries the region enclosing its parts, from
 * the first part's `start` to the last part's `end`, which can include original text
 * lying between them. Absence means the parse recorded no region for the node, not
 * that the node was assembled from more than one region. Destructure it as
 * `const [document, spans] = parseMarkdownProvenance(markdown)`.
 */
export type MarkdownParseResult = readonly [
	document: MarkdownDocument,
	spans: ReadonlyMap<MarkdownNode, MarkdownSpan>,
]

/**
 * Pairs a rewritten value with the input node each rewritten node was produced from —
 * what `rewriteMarkdownDocument` returns, so provenance survives a rewrite instead of ending at
 * it. `T` is the rewritten value: the document for a whole-document rewrite.
 *
 * @remarks
 * `derivations` is keyed by the nodes of the output, and each entry names the direct
 * input the rewrite drew that output from. {@link MarkdownInterface.map} resolves each
 * output node against the source handle's own spans in a fixed order, and follows no
 * second derivation edge:
 *
 * - the output identity's own span in the source handle wins, whatever the map says,
 *   so an identity the rewrite reused — one node returned for several inputs, or a
 *   node the handler moved elsewhere in the tree — keeps the region it already had;
 * - otherwise the span of the direct input the entry names, where that input has one;
 * - otherwise none. Where the output identity holds no region of its own, a node mapped
 *   to `undefined`, a node whose direct input has no span, and a node with no entry at
 *   all each report `undefined`. Own-region resolution runs first, so an identity that
 *   does hold a region keeps it in every one of those cases.
 *
 * An absent entry does not by itself mean the output node kept its identity. A node
 * the handler synthesized beneath its replacement is absent too, and it reports no
 * span because the rewrite named no input for it.
 */
export type MarkdownDerivation<T> = readonly [
	value: T,
	derivations: ReadonlyMap<MarkdownNode, MarkdownNode | undefined>,
]

/**
 * Represents a stateful, parsed markdown document: the typed {@link MarkdownDocument} AST plus
 * the query, rewrite, and fold operations over it.
 *
 * @remarks
 * - **Immutable.** {@link MarkdownInterface.map} never mutates the stored AST — it
 *   returns a new {@link MarkdownInterface} instance; the document root invariant
 *   (`element: 'document'`) always holds.
 * - **Traversal order.** `walk` / `find` / `filter` / `reduce` walk the AST
 *   depth-first, pre-order, root-inclusive; `stream` is shallow — only the
 *   document's direct block children.
 * - **`stream`.** Returns a web-standard {@link ReadableStream} over the top-level
 *   blocks — a fresh, pull-based source per call: exactly one block is enqueued per
 *   `pull`, so a slow consumer's backpressure is respected and no work happens ahead
 *   of demand. Cancellable through the returned stream's own `cancel()`, async-iterable
 *   wherever the platform supports it (Node, Deno, and browsers that ship the
 *   proposal), and pipeable through any {@link TransformStream} / {@link WritableStream}.
 * - **The surface.** `document` (the AST root), `walk` (the deep traversal), `find` /
 *   `filter` / `reduce` (queries built on `walk`), `span` (the region of the original
 *   markdown a node was parsed from), `map` (the bottom-up rewrite), `fold` (the
 *   total catamorphism), and `stream` (the shallow, backpressured top-level source).
 */
export interface MarkdownInterface {
	/** Holds the stored {@link MarkdownDocument} AST root. */
	readonly document: MarkdownDocument
	/**
	 * Returns the deep traversal — a lazy, depth-first, pre-order, root-inclusive
	 * {@link Generator} over every {@link MarkdownNode} in the document. The sync
	 * `for (const node of markdown.walk())` surface is also consumable by
	 * `for await (const node of markdown.walk())` (JavaScript accepts a sync
	 * iterable in a `for await`), so async pipelines need no separate iterator.
	 * Contrast with {@link stream}: `walk` is deep, every-node, and sync; `stream`
	 * is shallow (top-level blocks only) and backpressure-respecting.
	 */
	walk(): Generator<MarkdownNode>
	/**
	 * Finds the first node (depth-first, pre-order) narrowed by a type guard, and returns
	 * `undefined` when no node matches; a second overload takes a plain predicate.
	 */
	find<T extends MarkdownNode>(guard: (node: MarkdownNode) => node is T): T | undefined
	/** Finds the first node (depth-first, pre-order) matching a predicate. */
	find(predicate: (node: MarkdownNode) => boolean): MarkdownNode | undefined
	/**
	 * Collects every node (depth-first, pre-order) narrowed by a type guard; a second
	 * overload takes a plain predicate.
	 */
	filter<T extends MarkdownNode>(guard: (node: MarkdownNode) => node is T): readonly T[]
	/** Collects every node (depth-first, pre-order) matching a predicate. */
	filter(predicate: (node: MarkdownNode) => boolean): readonly MarkdownNode[]
	/**
	 * Reads the region of the original markdown string a node was produced from.
	 *
	 * @param node - A node of this handle's document.
	 * @returns A fresh {@link MarkdownSpan}, or `undefined` when this handle holds no
	 * region for the node.
	 *
	 * @remarks
	 * Provenance is per handle and per node identity, so a node reports a region only
	 * where this handle holds coordinates for it. A handle constructed from an adopted
	 * {@link MarkdownDocument} reports `undefined` for every node: it parsed no string,
	 * so no coordinates exist to report. A text run the parse joined from adjacent
	 * scanner output reports the region enclosing its parts rather than `undefined`;
	 * only a rewrite output that holds no region of its own and was assembled from
	 * separate source nodes reports `undefined`. The region a node does report is the
	 * original source it was produced from, which can include syntax its value drops
	 * and characters that normalization removed. Each call returns a fresh value rather
	 * than the stored one.
	 */
	span(node: MarkdownNode): MarkdownSpan | undefined
	/** Rewrites the AST bottom-up (copy-on-write) and returns a new {@link MarkdownInterface}. */
	map(rewrite: MarkdownRewriteHandler): MarkdownInterface
	/** Folds the AST depth-first, pre-order into an accumulator through a reducer callback. */
	reduce<T>(callback: (accumulator: T, node: MarkdownNode) => T, initial: T): T
	/** Runs a total catamorphism over the document using a {@link MarkdownHandlerMap} table. */
	fold<T>(handlers: MarkdownHandlerMap<T>): T
	/**
	 * Returns a web-standard {@link ReadableStream} over the document's top-level block nodes
	 * (shallow, source order) — a lazy, pull-based, backpressure-respecting source. A
	 * fresh, independently-replayable stream every call; never mutates the document.
	 */
	stream(): ReadableStream<BlockNode>
}

/**
 * Declares a borrowed one-line-lookahead cursor over a block parse's line indices, exposing the
 * unconsumed `value` property beside standard iterator stepping through the `next` method.
 *
 * @remarks
 * Exposes only the `value` property and the `next` method without declaring a `return` method, so
 * an early exit through a `break` statement or the `Iterator.prototype.take` method leaves the
 * underlying iterator open for outer loops and caller-owned cleanup.
 */
export interface MarkdownLineIteratorInterface extends IteratorObject<number, undefined> {
	/** Holds the next unconsumed line index, or the `undefined` value after the source iterator completes. */
	readonly value: number | undefined
	/**
	 * Returns the lookahead step and advances the underlying iterator by one position.
	 *
	 * @returns The consumed line-index step, or the `{ done: true, value: undefined }` step when exhausted.
	 *
	 * @example
	 * ```ts
	 * import { MarkdownLineIterator } from '@orkestrel/markdown'
	 *
	 * const cursor = new MarkdownLineIterator([0, 1].values())
	 * cursor.value // 0
	 * cursor.next() // { value: 0, done: false }
	 * cursor.value // 1
	 * ```
	 */
	next(): IteratorResult<number, undefined>
}

// === Delimiter and layout document AST

/**
 * Names the exact marker character that opened a list block (`-`, `*`, `+` for unordered
 * bullets; `.` or `)` for ordered numerals) so adjacent lists with distinct delimiters split
 * cleanly per CommonMark.
 */
export type ListDelimiter = '-' | '*' | '+' | '.' | ')'

/**
 * Names the numbering or bullet system of an extracted outline marker (`OutlineMarker`).
 */
export type OutlineFormat =
	| 'bullet'
	| 'decimal'
	| 'lowerAlpha'
	| 'upperAlpha'
	| 'lowerRoman'
	| 'upperRoman'

/**
 * Names the punctuation wrapper or bullet character of an extracted outline marker.
 */
export type OutlineDelimiter = '-' | '*' | '+' | '•' | '.' | ')' | '()' | '[]'

/**
 * Represents one syntactic outline marker stripped from the start of a line alongside its
 * visual indent, format, delimiter, optional numeric ordinal, and original UTF-16 span.
 */
export interface OutlineMarker {
	/** Holds the exact marker text as written on the source line. */
	readonly text: string
	/** Holds the structural marker format. */
	readonly format: OutlineFormat
	/** Holds the marker's punctuation wrapper or bullet symbol. */
	readonly delimiter: OutlineDelimiter
	/** Holds the 1-based ordinal for numbered, alphabetic, or Roman markers, when defined. */
	readonly ordinal?: number
	/** Holds the expanded column indent before the marker in source columns. */
	readonly indent: number
	/** Holds the half-open UTF-16 span covering the marker in the original string. */
	readonly span: MarkdownSpan
}

/**
 * Names how a `LayoutTable` was delimited in source text (`pipe`, `whitespace`-aligned,
 * `comma`, `tab`, or `semicolon`-separated columns).
 */
export type LayoutTableFormat = 'pipe' | 'whitespace' | 'comma' | 'tab' | 'semicolon'

/**
 * Names whether a `LayoutPair` placed its label before its separator (`forward`) or its value
 * before `--` (`rotated`).
 */
export type LayoutPairDirection = 'forward' | 'rotated'

/**
 * Configures plain-text and PDF layout parsing (`parseLayout` and `parseLayoutProvenance`).
 */
export interface LayoutOptions {
	/** Holds the tab stop width in columns used when expanding leading indentation; defaults to 4. */
	readonly tab?: number
}

/**
 * Represents a section heading or document division (`Part` header, ATX/Setext heading, or numbered
 * header) together with the hierarchical body blocks nested under it.
 */
export interface LayoutSection {
	readonly structure: 'section'
	/** Holds the normalized section depth (1 through 6). */
	readonly level: number
	/** Holds the optional stripped section or outline prefix (such as `#`, `Part I`, or `1.`). */
	readonly marker?: MarkdownSource
	/** Holds the unwrapped section title with provenance intact. */
	readonly title: MarkdownSource
	/** Holds the nested layout blocks belonging to this section. */
	readonly children: readonly LayoutNode[]
}

/**
 * Represents one entry inside a hierarchical `LayoutOutline`, carrying its separated
 * `OutlineMarker`, its unwrapped `content`, and any nested child blocks.
 */
export interface LayoutOutlineEntry {
	readonly structure: 'entry'
	/** Holds the syntactic outline marker isolated from the entry body. */
	readonly marker: OutlineMarker
	/** Holds the unwrapped item body with its original UTF-16 source mapping. */
	readonly content: MarkdownSource
	/** Holds nested outlines or sub-blocks indented under this entry. */
	readonly children: readonly LayoutNode[]
}

/**
 * Represents a contiguous outline run sharing one marker `format` and `delimiter`.
 */
export interface LayoutOutline {
	readonly structure: 'outline'
	/** Holds the shared outline numbering or bullet format. */
	readonly format: OutlineFormat
	/** Holds the shared outline delimiter wrapper or bullet symbol. */
	readonly delimiter: OutlineDelimiter
	/** Holds the outline's entries in source order. */
	readonly entries: readonly LayoutOutlineEntry[]
}

/**
 * Represents a delimited (`pipe`, `comma`, `tab`, `semicolon`) or `whitespace`-aligned
 * multi-column table in a plain-text or PDF layout.
 */
export interface LayoutTable {
	readonly structure: 'table'
	/** Holds how columns were delimited (`pipe`, `whitespace`, `comma`, `tab`, or `semicolon`). */
	readonly format: LayoutTableFormat
	/** Holds each column's unwrapped header cell source. */
	readonly header: readonly MarkdownSource[]
	/** Holds each body row as column-ordered unwrapped cell sources. */
	readonly rows: ReadonlyArray<readonly MarkdownSource[]>
	/** Holds per-column alignment markers (or `null` when undeclared). */
	readonly align: ReadonlyArray<TableAlign | null>
}

/**
 * Represents a standalone blank-line-delimited label-above-value card block.
 */
export interface LayoutCard {
	readonly structure: 'card'
	/** Holds the label line source. */
	readonly label: MarkdownSource
	/** Holds the paired value line source immediately below it. */
	readonly value: MarkdownSource
}

/**
 * Represents an explicit inline key-value line (`label: value`, `label :: value`, `[label] => value`, or `value -- label`).
 */
export interface LayoutPair {
	readonly structure: 'pair'
	/** Holds whether the line is `forward` (`label: value`) or `rotated` (`value -- label`). */
	readonly direction: LayoutPairDirection
	/** Holds the label source. */
	readonly label: MarkdownSource
	/** Holds the value source. */
	readonly value: MarkdownSource
}

/**
 * Pairs one extracted stacked column label with its aligned vertical value.
 */
export interface LayoutStackedEntry {
	/** Holds the stacked column header label source. */
	readonly label: MarkdownSource
	/** Holds the aligned value source beneath the header block. */
	readonly value: MarkdownSource
}

/**
 * Represents a vertical stacked column block where short label lines precede aligned value lines.
 *
 * @remarks
 * Sets `interrupted` to `true` when non-sentence label lines were gathered across an interjected
 * prose note so downstream consumers can require corroboration or reject silent alignment shifts.
 */
export interface LayoutStacked {
	readonly structure: 'stacked'
	/** Holds the matched label-to-value entries in column order. */
	readonly entries: readonly LayoutStackedEntry[]
	/** Holds `true` when label lines spanned an interjected prose note; `false` otherwise. */
	readonly interrupted: boolean
}

/**
 * Represents an unwrapped flowing paragraph (hyphenation and wrapped continuations joined with
 * original UTF-16 `MarkdownSegment` provenance preserved).
 */
export interface LayoutParagraph {
	readonly structure: 'paragraph'
	/** Holds the unwrapped paragraph source and segments mapping back to the raw document. */
	readonly source: MarkdownSource
}

/**
 * Represents a verbatim fenced or indented code block preserved without unwrapping.
 */
export interface LayoutCode {
	readonly structure: 'code'
	/** Holds the optional info-string language tag when present. */
	readonly lang?: string
	/** Holds the verbatim code body source and its original UTF-16 segments. */
	readonly source: MarkdownSource
}

/**
 * Represents a blockquote region in a layout document, wrapping nested parsed `LayoutNode` blocks.
 */
export interface LayoutQuote {
	readonly structure: 'quote'
	/** Holds the nested layout blocks inside the quote. */
	readonly children: readonly LayoutNode[]
}

/**
 * Represents a horizontal thematic break dividing layout sections.
 */
export interface LayoutRule {
	readonly structure: 'rule'
}

/**
 * Represents any block node in a parsed `LayoutDocument`, discriminated by `structure`.
 */
export type LayoutNode =
	| LayoutSection
	| LayoutOutline
	| LayoutTable
	| LayoutCard
	| LayoutPair
	| LayoutStacked
	| LayoutParagraph
	| LayoutCode
	| LayoutQuote
	| LayoutRule

/**
 * Represents the root of a parsed plain-text or PDF layout document.
 */
export interface LayoutDocument {
	readonly structure: 'document'
	/** Holds top-level layout sections and blocks in source order. */
	readonly children: readonly LayoutNode[]
}

/**
 * Represents any node stored inside a `LayoutDocument` AST that carries UTF-16 provenance.
 */
export type LayoutTreeNode = LayoutDocument | LayoutNode | LayoutOutlineEntry

/**
 * Pairs a parsed `LayoutDocument` with the exact UTF-16 `MarkdownSpan` of every node in it.
 */
export type LayoutParseResult = readonly [
	document: LayoutDocument,
	spans: ReadonlyMap<LayoutTreeNode, MarkdownSpan>,
]

/**
 * Configures {@link parseCSVLayout} — delimited input delimiter, quoting, escaping, and trimming.
 *
 * @remarks
 * - `delimiter`: Single-character field delimiter (`','`, `'\t'`, or `';'`). Default: `','`.
 * - `quote`: Field-quoting character. Default: `'"'`.
 * - `escape`: Quote escape convention (`'double'` or `'backslash'`). Default: `'double'`.
 * - `trim`: If `true`, trims unquoted leading and trailing spaces and tabs per cell; if `false`, preserves them verbatim. Default: `true`.
 *
 * @example
 * ```ts
 * import type { CSVLayoutOptions } from '@orkestrel/markdown'
 *
 * const options: CSVLayoutOptions = { delimiter: '\t', trim: true }
 * ```
 */
export interface CSVLayoutOptions {
	/** Sets the single-character field delimiter. Default: `','`. */
	readonly delimiter?: ',' | '\t' | ';'
	/** Sets the field-quoting character. Default: `'"'`. */
	readonly quote?: string
	/** Sets how embedded quotes are escaped inside quoted fields. Default: `'double'`. */
	readonly escape?: EscapeStyle
	/** If `true`, trims unquoted leading and trailing spaces and tabs; if `false`, preserves them verbatim. Default: `true`. */
	readonly trim?: boolean
}

/**
 * Pairs a parsed delimited {@link LayoutTable} with its UTF-16 provenance map and row-level
 * quarantine counts.
 *
 * @example
 * ```ts
 * import type { CSVLayoutResult } from '@orkestrel/markdown'
 *
 * const result: CSVLayoutResult = {
 *   table: {
 *     structure: 'table',
 *     format: 'comma',
 *     header: [{ text: 'a', segments: [] }],
 *     rows: [],
 *     align: [null],
 *   },
 *   spans: new Map(),
 *   quarantined: 0,
 *   faults: 0,
 * }
 * ```
 */
export interface CSVLayoutResult {
	/** Holds the parsed rectangular header and body rows as a `LayoutTable`. */
	readonly table: LayoutTable
	/** Maps the parsed `table` node to its original-input half-open UTF-16 region. */
	readonly spans: ReadonlyMap<LayoutTreeNode, MarkdownSpan>
	/** Counts body rows omitted due to tokenizer errors or mismatched field count. */
	readonly quarantined: number
	/** Counts total tokenizer faults across the entire input without capping. */
	readonly faults: number
}
