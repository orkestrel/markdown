import type { MarkdownProjection } from './types.js'

/**
 * Holds the frozen empty HTML-to-markdown projection from which projection factories
 * default every absent field.
 *
 * @example
 * ```ts
 * EMPTY_PROJECTION.blocks // []
 * Object.isFrozen(EMPTY_PROJECTION) // true
 * ```
 */
export const EMPTY_PROJECTION: MarkdownProjection = Object.freeze({
	blocks: Object.freeze([]),
	inlines: Object.freeze([]),
	text: '',
	cells: Object.freeze([]),
	rows: Object.freeze([]),
})

/**
 * Caps recursive blockquote and nested list depth when parsing markdown and layout blocks.
 *
 * @example
 * ```ts
 * MARKDOWN_MAX_DEPTH // 64
 * ```
 */
export const MARKDOWN_MAX_DEPTH = 64

/**
 * Defines the default column tab-stop width used when expanding leading indentation.
 *
 * @example
 * ```ts
 * DEFAULT_LAYOUT_TAB // 4
 * ```
 */
export const DEFAULT_LAYOUT_TAB = 4
