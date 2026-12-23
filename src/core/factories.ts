import type { ContractInterface } from '@orkestrel/contract'
import type {
	CodeBlockNode,
	CodeSpanNode,
	LineBreakNode,
	MarkdownDocument,
	MarkdownInterface,
	TextRun,
	ThematicBreakNode,
} from './types.js'
import { createContract } from '@orkestrel/contract'
import { Markdown } from './Markdown.js'
import {
	codeBlockShape,
	codeSpanShape,
	lineBreakShape,
	textRunShape,
	thematicBreakShape,
} from './shapers.js'

/**
 * Creates a stateful markdown handle from a markdown string or an already-parsed
 * {@link MarkdownDocument} — a typed AST plus the query, rewrite, and fold operations
 * {@link MarkdownInterface} exposes.
 *
 * @remarks
 * Given a `string`, runs a block phase (headings / paragraphs / lists / GFM tables /
 * fenced code / blockquotes / thematic breaks) then an inline phase (emphasis /
 * inline code / links / images / hard breaks) to build a render-agnostic
 * {@link MarkdownDocument}. Given a
 * {@link MarkdownDocument}, adopts it as-is without re-validation — gate an untrusted
 * value with `isMarkdownDocument` first. Pure + total parse (malformed markdown
 * degrades to text, never throws) and zero-dependency — a hand-written scanner, no
 * regex-only structural parse, linear-time (no ReDoS) apart from the empty cells that pad a
 * short table row.
 *
 * @param input - A markdown string to parse, or an already-parsed {@link MarkdownDocument}
 * @returns A working {@link MarkdownInterface}
 *
 * @example
 * ```ts
 * import { createMarkdown } from '@src/core'
 *
 * const markdown = createMarkdown('# Hi\n\nRead the [guide](./guide.md).')
 * markdown.document.children[0] // { element: 'heading', ... }
 * ```
 */
export function createMarkdown(input: string | MarkdownDocument): MarkdownInterface {
	return new Markdown(input)
}

/**
 * Compiles the {@link textRunShape} into a {@link ContractInterface} for
 * {@link TextRun} — a guard, coercing parser, JSON Schema, and seeded
 * generator from one shape declaration.
 *
 * @returns A `TextRun` contract bundling `schema` / `is` / `parse` / `generate`
 *
 * @example
 * ```ts
 * import { createTextContract } from '@src/core'
 *
 * const text = createTextContract()
 * text.is({ element: 'text', value: 'hi' }) // true
 * ```
 */
export function createTextContract(): ContractInterface<TextRun> {
	return createContract(textRunShape)
}

/**
 * Compiles the {@link codeSpanShape} into a {@link ContractInterface} for
 * {@link CodeSpanNode} — a guard, coercing parser, JSON Schema, and seeded
 * generator from one shape declaration.
 *
 * @returns A `CodeSpanNode` contract bundling `schema` / `is` / `parse` / `generate`
 *
 * @example
 * ```ts
 * import { createCodeSpanContract } from '@src/core'
 *
 * const codeSpan = createCodeSpanContract()
 * codeSpan.is({ element: 'code', value: 'const x = 1' }) // true
 * ```
 */
export function createCodeSpanContract(): ContractInterface<CodeSpanNode> {
	return createContract(codeSpanShape)
}

/**
 * Compiles the {@link lineBreakShape} into a {@link ContractInterface} for
 * {@link LineBreakNode}.
 *
 * @returns A `LineBreakNode` contract bundling `schema` / `is` / `parse` / `generate`
 *
 * @example
 * ```ts
 * import { createLineBreakContract } from '@src/core'
 *
 * createLineBreakContract().is({ element: 'break' }) // true
 * ```
 */
export function createLineBreakContract(): ContractInterface<LineBreakNode> {
	return createContract(lineBreakShape)
}

/**
 * Compiles the {@link codeBlockShape} into a {@link ContractInterface} for
 * {@link CodeBlockNode} — a guard, coercing parser, JSON Schema, and seeded
 * generator from one shape declaration.
 *
 * @returns A `CodeBlockNode` contract bundling `schema` / `is` / `parse` / `generate`
 *
 * @example
 * ```ts
 * import { createCodeBlockContract } from '@src/core'
 *
 * const codeBlock = createCodeBlockContract()
 * codeBlock.is({ element: 'fence', code: 'x' }) // true
 * ```
 */
export function createCodeBlockContract(): ContractInterface<CodeBlockNode> {
	return createContract(codeBlockShape)
}

/**
 * Compiles the {@link thematicBreakShape} into a {@link ContractInterface} for
 * {@link ThematicBreakNode} — a guard, coercing parser, JSON Schema, and
 * seeded generator from one shape declaration.
 *
 * @returns A `ThematicBreakNode` contract bundling `schema` / `is` / `parse` / `generate`
 *
 * @example
 * ```ts
 * import { createThematicBreakContract } from '@src/core'
 *
 * const thematicBreak = createThematicBreakContract()
 * thematicBreak.is({ element: 'rule' }) // true
 * ```
 */
export function createThematicBreakContract(): ContractInterface<ThematicBreakNode> {
	return createContract(thematicBreakShape)
}
