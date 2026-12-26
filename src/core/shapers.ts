import {
	booleanShape,
	integerShape,
	literalShape,
	objectShape,
	optionalShape,
	stringShape,
} from '@orkestrel/contract'

// Shapers are `ContractShape` values, not functions
// or types — a JSON-Schema blueprint the compilers (factories.ts) turn into a
// guard / parser / schema / generator in lockstep. Only the non-recursive
// parts of the markdown AST (types.ts) can be expressed here: a shape tree has
// no lazy/self-referential node, so any type whose fields recurse into
// `BlockNode` / `InlineNode` / `MarkdownNode` (EmphasisNode, StrikeNode, LinkNode,
// ImageNode, HeadingNode, ParagraphNode, ListItemNode, ListNode, TableNode,
// BlockquoteNode, MarkdownDocument) is skipped here and stays guard-only
// (validators.ts) through `lazyOf`. DefinitionNode is guard-only too.

/**
 * Describes the shape of a {@link TextRun} — a plain-text leaf inline run.
 *
 * @example
 * ```ts
 * import { createContract } from '@orkestrel/contract'
 * import { textRunShape } from '@src/core'
 *
 * const text = createContract(textRunShape)
 * text.is({ element: 'text', value: 'hi' }) // true
 * ```
 */
export const textRunShape = objectShape({
	element: literalShape(['text']),
	value: stringShape(),
})

/**
 * Describes the shape of a {@link CodeSpanNode} — an inline code span (`` `code` ``).
 *
 * @example
 * ```ts
 * import { createContract } from '@orkestrel/contract'
 * import { codeSpanShape } from '@src/core'
 *
 * const codeSpan = createContract(codeSpanShape)
 * codeSpan.is({ element: 'code', value: 'const x = 1' }) // true
 * ```
 */
export const codeSpanShape = objectShape({
	element: literalShape(['code']),
	value: stringShape(),
})

/**
 * Describes the shape of an {@link HTMLTagNode}.
 *
 * @example
 * ```ts
 * import { createContract } from '@orkestrel/contract'
 * import { htmlTagShape } from '@src/core'
 *
 * createContract(htmlTagShape).is({ element: 'tag', value: '<b>' }) // true
 * ```
 */
export const htmlTagShape = objectShape({
	element: literalShape(['tag']),
	value: stringShape(),
})

/**
 * Describes the shape of an {@link HTMLBlockNode}.
 *
 * @example
 * ```ts
 * import { createContract } from '@orkestrel/contract'
 * import { htmlBlockShape } from '@src/core'
 *
 * createContract(htmlBlockShape).is({ element: 'html', value: '<div>' }) // true
 * ```
 */
export const htmlBlockShape = objectShape({
	element: literalShape(['html']),
	value: stringShape(),
})

/**
 * Describes the shape of a {@link LineBreakNode} — a GFM hard line-break leaf.
 *
 * @example
 * ```ts
 * import { createContract } from '@orkestrel/contract'
 * import { lineBreakShape } from '@src/core'
 *
 * const lineBreak = createContract(lineBreakShape)
 * lineBreak.is({ element: 'break' }) // true
 * ```
 */
export const lineBreakShape = objectShape({
	element: literalShape(['break']),
})

/**
 * Describes the shape of a {@link CodeBlockNode} — a fenced code block. `lang` is
 * optional (absent when the opening fence carries no info-string), and `meta` is optional
 * (absent when the info string holds one word at most).
 *
 * @example
 * ```ts
 * import { createContract } from '@orkestrel/contract'
 * import { codeBlockShape } from '@src/core'
 *
 * const codeBlock = createContract(codeBlockShape)
 * codeBlock.is({ element: 'fence', code: 'x' })                    // true
 * codeBlock.is({ element: 'fence', code: 'x', lang: 'ts' })        // true
 * ```
 */
export const codeBlockShape = objectShape({
	element: literalShape(['fence']),
	lang: optionalShape(stringShape()),
	meta: optionalShape(stringShape()),
	code: stringShape(),
})

/**
 * Describes the shape of a {@link ThematicBreakNode} — a horizontal rule. Carries no
 * fields beyond its `element` discriminant.
 *
 * @example
 * ```ts
 * import { createContract } from '@orkestrel/contract'
 * import { thematicBreakShape } from '@src/core'
 *
 * const thematicBreak = createContract(thematicBreakShape)
 * thematicBreak.is({ element: 'rule' }) // true
 * ```
 */
export const thematicBreakShape = objectShape({
	element: literalShape(['rule']),
})

/**
 * Describes the shape of a {@link TableAlign} — the per-column GFM table alignment
 * literal. Absence is no member of it, so the shape refuses the `null` a bare `---`
 * delimiter takes in a `TableNode`'s `align` list.
 *
 * @example
 * ```ts
 * import { createContract } from '@orkestrel/contract'
 * import { tableAlignShape } from '@src/core'
 *
 * const tableAlign = createContract(tableAlignShape)
 * tableAlign.is('left')   // true
 * tableAlign.is('center') // true
 * tableAlign.is('top')    // false
 * ```
 */
export const tableAlignShape = literalShape(['left', 'right', 'center'])

/**
 * Describes the shape of {@link ListItemMatch} — the parsed parts of a single list-item
 * line the block phase's list detector returns. Fully non-recursive (no
 * nested node fields), so every field shapes directly.
 *
 * @example
 * ```ts
 * import { createContract } from '@orkestrel/contract'
 * import { listItemMatchShape } from '@src/core'
 *
 * const listItemParts = createContract(listItemMatchShape)
 * listItemParts.is({ ordered: false, start: 1, content: 'hi', indent: 0, marker: 2 }) // true
 * ```
 */
export const listItemMatchShape = objectShape({
	ordered: booleanShape(),
	start: integerShape(),
	content: stringShape(),
	indent: integerShape(),
	marker: integerShape(),
})
