import type { MarkdownNode } from './types.js'
import { HTML, renderHTML as renderHTMLDocument } from '@orkestrel/html'
import { MARKDOWN_ATTRIBUTES, MARKDOWN_ELEMENTS } from './constants.js'
import { markdownToHTML } from './helpers.js'

// The class-driving half of the outbound direction. `helpers.ts` owns the pure
// {@link markdownToHTML} projection, which imports no implementation class and stays a
// leaf; the following sanitize-and-serialize pipeline constructs `@orkestrel/html`'s `HTML`
// class, so it sits over the leaves and consumes them.

/**
 * Renders a {@link MarkdownNode} to sanitized canonical HTML.
 *
 * @remarks
 * Sanitization is unconditional: the function takes one argument and declares no
 * options, so no call shape opts out of it.
 *
 * {@link MARKDOWN_ATTRIBUTES} widens `@orkestrel/html`'s attribute floor by the source of an image,
 * the state of a `details` and of an ordered list, and the `data-meta` of a code block. `src` is
 * still a URL attribute, so the floor refuses `javascript:`, `data:`, `vbscript:`, and `file:`
 * values. {@link MARKDOWN_ELEMENTS} widens the element floor by exactly `input`: `@orkestrel/html`
 * keeps only a checkbox, written disabled. Raw HTML of the source reaches the page as elements
 * under the same floor, and as text where {@link markdownToHTML} cannot weave it. A stricter
 * consumer can compose {@link markdownToHTML} with `@orkestrel/html`'s `HTML` class
 * directly.
 *
 * @param node - The markdown document or bare node to render
 * @returns Sanitized canonical HTML
 *
 * @example
 * ```ts
 * renderMarkdownHTML({ element: 'paragraph', children: [{ element: 'text', value: 'a & b' }] })
 * // '<p>a &amp; b</p>'
 * ```
 */
export function renderMarkdownHTML(node: MarkdownNode): string {
	return renderHTMLDocument(
		new HTML(markdownToHTML(node)).sanitize({
			attributes: MARKDOWN_ATTRIBUTES,
			elements: MARKDOWN_ELEMENTS,
		}).document,
	)
}
