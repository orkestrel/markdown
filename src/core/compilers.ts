import type { MarkdownNode } from './types.js'
import {
	HTML,
	SAFE_ATTRIBUTES,
	SAFE_ELEMENTS,
	renderHTML as renderHTMLDocument,
} from '@orkestrel/html'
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
 * Markdown widens `@orkestrel/html`'s attribute floor by exactly `src`, because image
 * syntax is meaningless without its source. `src` is still a URL attribute, so the
 * floor refuses `javascript:`, `data:`, `vbscript:`, and `file:` values. It widens the element
 * floor by exactly `input`, for the box of a task item: `@orkestrel/html` keeps only a checkbox,
 * written disabled. Raw HTML of the source is text, so it gives no `input`. A stricter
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
	const slot = Symbol.for('@orkestrel/markdown:safeHTMLAttributes')
	if (!Array.isArray(Reflect.get(renderMarkdownHTML, slot))) {
		Reflect.set(renderMarkdownHTML, slot, Object.freeze([...SAFE_ATTRIBUTES, 'src']))
	}
	const cached: unknown = Reflect.get(renderMarkdownHTML, slot)
	const attributes = Array.isArray(cached) ? cached : [...SAFE_ATTRIBUTES, 'src']
	const place = Symbol.for('@orkestrel/markdown:safeHTMLElements')
	if (!Array.isArray(Reflect.get(renderMarkdownHTML, place))) {
		Reflect.set(renderMarkdownHTML, place, Object.freeze([...SAFE_ELEMENTS, 'input']))
	}
	const held: unknown = Reflect.get(renderMarkdownHTML, place)
	const elements = Array.isArray(held) ? held : [...SAFE_ELEMENTS, 'input']
	return renderHTMLDocument(
		new HTML(markdownToHTML(node)).sanitize({ attributes, elements }).document,
	)
}
