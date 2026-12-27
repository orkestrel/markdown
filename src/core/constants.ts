import type { MarkdownProjection } from './types.js'
import { SAFE_ATTRIBUTES, SAFE_ELEMENTS } from '@orkestrel/html'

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
 * Matches a decimal, hexadecimal, or named character reference anywhere in a text.
 *
 * @example
 * ```ts
 * MARKDOWN_ENTITY_PATTERN.test('a &amp; b') // true
 * ```
 */
export const MARKDOWN_ENTITY_PATTERN: RegExp =
	/&(?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{1,31});/

/**
 * Matches every backslash pair and every character reference in a text.
 *
 * @example
 * ```ts
 * '\\* &lt; b'.match(MARKDOWN_ESCAPE_PATTERN) // ['\\*', '&lt;']
 * ```
 */
export const MARKDOWN_ESCAPE_PATTERN: RegExp = new RegExp(
	String.raw`\\[\s\S]|${MARKDOWN_ENTITY_PATTERN.source}`,
	'g',
)

/**
 * Lists the element names that open an HTML block of condition `block`.
 *
 * @example
 * ```ts
 * HTML_BLOCK_NAMES.includes('div') // true
 * ```
 */
export const HTML_BLOCK_NAMES: readonly string[] = Object.freeze([
	'address',
	'article',
	'aside',
	'base',
	'basefont',
	'blockquote',
	'body',
	'caption',
	'center',
	'col',
	'colgroup',
	'dd',
	'details',
	'dialog',
	'dir',
	'div',
	'dl',
	'dt',
	'fieldset',
	'figcaption',
	'figure',
	'footer',
	'form',
	'frame',
	'frameset',
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6',
	'head',
	'header',
	'hr',
	'html',
	'iframe',
	'legend',
	'li',
	'link',
	'main',
	'menu',
	'menuitem',
	'nav',
	'noframes',
	'ol',
	'optgroup',
	'option',
	'p',
	'param',
	'search',
	'section',
	'summary',
	'table',
	'tbody',
	'td',
	'tfoot',
	'th',
	'thead',
	'title',
	'tr',
	'track',
	'ul',
])

/**
 * Lists the element names that open an HTML block of condition `literal`.
 *
 * @example
 * ```ts
 * HTML_LITERAL_NAMES.includes('pre') // true
 * ```
 */
export const HTML_LITERAL_NAMES: readonly string[] = Object.freeze([
	'pre',
	'script',
	'style',
	'textarea',
])

/**
 * Lists the element names that `htmlToMarkdown` keeps as raw HTML, because Markdown has no syntax for them.
 *
 * @remarks
 * A name of {@link HTML_BLOCK_NAMES} stands on lines of its own, and every other name stands in the
 * text. An `ol` and its `li` children are raw HTML only when the list holds a state that Markdown
 * cannot write, and so is an `img` that holds a size, so none of them is a member.
 *
 * @example
 * ```ts
 * HTML_CARRIED_NAMES.includes('kbd') // true
 * HTML_CARRIED_NAMES.includes('div') // false
 * ```
 */
export const HTML_CARRIED_NAMES: readonly string[] = Object.freeze([
	'abbr',
	'bdo',
	'cite',
	'dd',
	'details',
	'dfn',
	'dl',
	'dt',
	'figcaption',
	'figure',
	'ins',
	'kbd',
	'mark',
	'q',
	'rp',
	'rt',
	'ruby',
	'samp',
	'small',
	'sub',
	'summary',
	'sup',
	'u',
	'var',
])

/**
 * Lists the element names that hold the rows and columns of a raw table, and no content of their own.
 *
 * @example
 * ```ts
 * HTML_TABLE_NAMES.includes('tr') // true
 * HTML_TABLE_NAMES.includes('td') // false
 * ```
 */
export const HTML_TABLE_NAMES: readonly string[] = Object.freeze([
	'colgroup',
	'table',
	'tbody',
	'tfoot',
	'thead',
	'tr',
])

/**
 * Lists the elements that can hold each part of a table directly.
 *
 * @remarks
 * A browser moves a part that stands anywhere else.
 *
 * @example
 * ```ts
 * HTML_TABLE_HOLDERS.tr // ['table', 'tbody', 'tfoot', 'thead']
 * ```
 */
export const HTML_TABLE_HOLDERS: Readonly<Record<string, readonly string[]>> = Object.freeze({
	caption: Object.freeze(['table']),
	col: Object.freeze(['colgroup', 'table']),
	colgroup: Object.freeze(['table']),
	tbody: Object.freeze(['table']),
	td: Object.freeze(['table', 'tbody', 'tfoot', 'thead', 'tr']),
	tfoot: Object.freeze(['table']),
	th: Object.freeze(['table', 'tbody', 'tfoot', 'thead', 'tr']),
	thead: Object.freeze(['table']),
	tr: Object.freeze(['table', 'tbody', 'tfoot', 'thead']),
})

/**
 * Lists the element names of the headings.
 *
 * @example
 * ```ts
 * HTML_HEADING_NAMES.includes('h2') // true
 * ```
 */
export const HTML_HEADING_NAMES: readonly string[] = Object.freeze([
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6',
])

/**
 * Matches the name of an element that holds no Markdown block — a `p`, a heading, or a `ruby`.
 *
 * @example
 * ```ts
 * HTML_BLOCKLESS_PATTERN.test('h2') // true
 * HTML_BLOCKLESS_PATTERN.test('hr') // false
 * ```
 */
export const HTML_BLOCKLESS_PATTERN = /^(?:p|h[1-6]|ruby)$/

/**
 * Matches raw HTML that opens with a void element that `htmlToMarkdown` writes as a raw tag.
 *
 * @example
 * ```ts
 * HTML_VOID_PATTERN.test('<img src="/a" width="3">') // true
 * HTML_VOID_PATTERN.test('<kbd>') // false
 * ```
 */
export const HTML_VOID_PATTERN = /^<(?:br|img|input)\b/

/**
 * Lists the element names that `renderMarkdownHTML` lets `sanitize` keep.
 *
 * @remarks
 * It widens `SAFE_ELEMENTS` of `@orkestrel/html` by `input`, and `sanitize` keeps only a
 * checkbox, written disabled.
 *
 * @example
 * ```ts
 * MARKDOWN_ELEMENTS.includes('input') // true
 * ```
 */
export const MARKDOWN_ELEMENTS: readonly string[] = Object.freeze([...SAFE_ELEMENTS, 'input'])

/**
 * Lists the attribute names that `renderMarkdownHTML` lets `sanitize` keep.
 *
 * @remarks
 * It widens `SAFE_ATTRIBUTES` of `@orkestrel/html` by the source of an image, the state of a
 * `details` and of an ordered list, and the `data-meta` of a code block. Every refusal of
 * `sanitize` holds for them.
 *
 * @example
 * ```ts
 * MARKDOWN_ATTRIBUTES.includes('open') // true
 * MARKDOWN_ATTRIBUTES.includes('style') // false
 * ```
 */
export const MARKDOWN_ATTRIBUTES: readonly string[] = Object.freeze([
	...SAFE_ATTRIBUTES,
	'src',
	'open',
	'reversed',
	'type',
	'value',
	'data-meta',
])

/**
 * Caps how deep unescaped parentheses nest in a bare link address.
 *
 * @example
 * ```ts
 * LINK_PARENTHESES_LIMIT // 32
 * ```
 */
export const LINK_PARENTHESES_LIMIT = 32

/**
 * Caps the characters between the brackets of a link label.
 *
 * @example
 * ```ts
 * LINK_LABEL_LIMIT // 999
 * ```
 */
export const LINK_LABEL_LIMIT = 999

/**
 * Caps the empty cells a table adds to its short rows before a further row is refused.
 *
 * @example
 * ```ts
 * TABLE_PAD_LIMIT // 524288
 * ```
 */
export const TABLE_PAD_LIMIT = 524_288

/**
 * Matches a link reference definition that stands on one layout line and captures its label and address.
 *
 * @example
 * ```ts
 * LAYOUT_DEFINITION_PATTERN.exec('[g]: https://x.dev')?.[1] // 'g'
 * ```
 */
export const LAYOUT_DEFINITION_PATTERN: RegExp =
	/^[ \t]{0,3}\[([^\]\n]+)\]:[ \t]*(?:<([^\n<>\\]*(?:\\.[^\n<>\\]*)*)>|([^\s]+))(?:[ \t]+(?:"([^"\n]*)"|'([^'\n]*)'|\(([^()\n]*)\)))?[ \t]*$/u

/**
 * Defines the default column tab-stop width used when expanding leading indentation.
 *
 * @example
 * ```ts
 * DEFAULT_LAYOUT_TAB // 4
 * ```
 */
export const DEFAULT_LAYOUT_TAB = 4

/**
 * Matches an inner run of at least two spaces or tabs between visible characters.
 *
 * @example
 * ```ts
 * LAYOUT_GUTTER_PATTERN.test('Name    Value') // true
 * ```
 */
export const LAYOUT_GUTTER_PATTERN: RegExp = /\S[ \t]{2,}\S/

/**
 * Matches a whitespace-delimited equals sign, dash, or arrow.
 *
 * @example
 * ```ts
 * LAYOUT_OPERATOR_PATTERN.test('source -> target') // true
 * ```
 */
export const LAYOUT_OPERATOR_PATTERN: RegExp = /\s(?:=|--|[-–—]|->)\s/

/**
 * Matches text that opens with a number after optional parentheses, a sign, and a currency symbol.
 *
 * @example
 * ```ts
 * LAYOUT_QUANTITY_PATTERN.test('($12.50)') // true
 * ```
 */
export const LAYOUT_QUANTITY_PATTERN: RegExp = /^[(\s]*[+-]?[$€£¥]?\d/u

/**
 * Matches text that opens with a number after an optional sign and currency symbol.
 *
 * @example
 * ```ts
 * LAYOUT_NUMERAL_PATTERN.test('-$12') // true
 * ```
 */
export const LAYOUT_NUMERAL_PATTERN: RegExp = /^[+-]?[$€£¥]?\d/u

/**
 * Matches a sentence end that more text follows.
 *
 * @example
 * ```ts
 * LAYOUT_SENTENCE_PATTERN.test('First. Second') // true
 * ```
 */
export const LAYOUT_SENTENCE_PATTERN: RegExp = /[.?!]\s+\S/u

/**
 * Matches a sentence end or semicolon that more text follows.
 *
 * @example
 * ```ts
 * LAYOUT_CLAUSE_PATTERN.test('First; second') // true
 * ```
 */
export const LAYOUT_CLAUSE_PATTERN: RegExp = /[.?!;]\s+\S/u

/**
 * Matches text that holds both a digit and a whitespace-delimited slash.
 *
 * @example
 * ```ts
 * LAYOUT_RATIO_PATTERN.test('8 / 12 units') // true
 * ```
 */
export const LAYOUT_RATIO_PATTERN: RegExp = /^(?=\D*\d).*\s\/\s/su

/**
 * Matches the opening character a delimited header cell can carry.
 *
 * @example
 * ```ts
 * LAYOUT_CELL_PATTERN.test('% change') // true
 * ```
 */
export const LAYOUT_CELL_PATTERN: RegExp = /^[A-Za-z0-9$€£¥%#(]/u

/**
 * Matches text that opens with a Unicode letter.
 *
 * @example
 * ```ts
 * LAYOUT_LETTER_PATTERN.test('Metric') // true
 * ```
 */
export const LAYOUT_LETTER_PATTERN: RegExp = /^\p{L}/u

/**
 * Matches a bullet outline marker and captures its symbol and content.
 *
 * @example
 * ```ts
 * OUTLINE_BULLET_PATTERN.exec('- item')?.[2] // 'item'
 * ```
 */
export const OUTLINE_BULLET_PATTERN: RegExp = /^([-*+•])(?:[ \t]+([^\r\n]*)|$)/

/**
 * Matches a parenthesized or bracketed outline marker and captures its token and content.
 *
 * @example
 * ```ts
 * OUTLINE_WRAPPED_PATTERN.exec('(2) Details')?.[1] // '2'
 * ```
 */
export const OUTLINE_WRAPPED_PATTERN: RegExp =
	/^(?:\(([0-9]{1,9}|[a-z]{1,8}|[A-Z]{1,8})\)|\[([0-9]{1,9}|[a-z]{1,8}|[A-Z]{1,8})\])(?:[ \t]+([^\r\n]*)|$)/

/**
 * Matches an outline marker closed by a period or parenthesis and captures its parts.
 *
 * @example
 * ```ts
 * OUTLINE_SUFFIXED_PATTERN.exec('iv. Notes')?.[1] // 'iv'
 * ```
 */
export const OUTLINE_SUFFIXED_PATTERN: RegExp =
	/^([0-9]{1,9}|[a-z]{1,8}|[A-Z]{1,8})([.)])(?:[ \t]+([^\r\n]*)|$)/

/**
 * Matches a numbered part, chapter, section, or appendix line and captures its marker and title.
 *
 * @example
 * ```ts
 * DIVISION_HEADER_PATTERN.exec('Part II Design')?.[2] // 'Design'
 * ```
 */
export const DIVISION_HEADER_PATTERN: RegExp =
	/^[ \t]*((?:Part|Chapter|Section|Appendix)[ \t]+(?:[IVXLCDM]+|[0-9]+(?:\.[0-9]+)*|[A-Z])(?:[.:])?)(?:[ \t]+((?![ \t])[^\r\n]+|[ \t]))?$/

/**
 * Matches a dotted-number header line and captures its marker and title.
 *
 * @example
 * ```ts
 * DOTTED_HEADER_PATTERN.exec('2.1 Overview')?.[1] // '2.1'
 * ```
 */
export const DOTTED_HEADER_PATTERN: RegExp =
	/^[ \t]*(\d+(?:\.\d+)+[.)]?)[ \t]+((?![ \t])[^\r\n]+|[ \t])$/
