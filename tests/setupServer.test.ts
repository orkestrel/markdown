import type { HTMLDocument } from '@orkestrel/html'
import type { MarkdownDocument } from '@src/core'
import { Markdown, parseMarkdown } from '@src/core'
import { describe, expect, it } from 'vitest'
import { buildProjection } from './setup.js'
import {
	ADOPTION_CASES,
	MARKDOWN_AREAS,
	MARKDOWN_CONDITIONS,
	MARKDOWN_ITERATOR_EVENTS,
	MARKDOWN_ITERATOR_SCENARIOS,
	MARKDOWN_ITERATOR_STATES,
	MARKDOWN_SPOKEN_RULES,
	MATRIX_DIRECTORY,
	SURFACE_CASES,
	WORKSPACE_ROOT,
	adopt,
	PARITY_AXES,
	PARITY_INLINE,
	PARITY_PARTS,
	buildAddressSource,
	buildParitySource,
	buildStrikeSource,
	matchesRoundTrip,
	buildElement,
	buildMarkdownIteratorContext,
	buildMarkdownSubject,
	buildText,
	collectMarkdownCases,
	extractSurfaceNames,
	projectKbdNode,
} from './setupServer.js'
import { executeScenarios } from '@orkestrel/test'

// The subject is `tests/setupServer.ts`, the helpers the `guides` project transcribes from the
// guide's fences. Each expectation is a literal fixture written from the guide's claim, so a
// helper that drifts from the fence it stands for fails here before the guide suite reads it.

describe('adopt', () => {
	it('adopts a valid document as the handle document itself', () => {
		const document: MarkdownDocument = {
			element: 'document',
			children: [{ element: 'paragraph', children: [{ element: 'text', value: 'Ada' }] }],
		}
		const markdown = adopt(document)

		expect(markdown).toBeInstanceOf(Markdown)
		expect(markdown?.document).toBe(document)
	})

	it.each(ADOPTION_CASES)('refuses $label', ({ candidate }) => {
		expect(adopt(candidate)).toBeUndefined()
	})
})

describe('projectKbdNode', () => {
	it('projects a kbd element as one code span over its children raw text', () => {
		const projection = projectKbdNode(buildElement('kbd'), [
			buildText('Ctrl'),
			buildText('+'),
			buildText('C'),
		])

		expect(projection).toEqual({
			blocks: [],
			inlines: [{ element: 'code', value: 'Ctrl+C' }],
			text: 'Ctrl+C',
			cells: [],
			rows: [],
		})
	})

	it('drops the markup of a nested child and keeps its text inside the code span', () => {
		const strong = buildProjection({
			inlines: [
				{ element: 'emphasis', strong: true, children: [{ element: 'text', value: 'Esc' }] },
			],
			text: 'Esc',
		})

		expect(projectKbdNode(buildElement('kbd'), [strong]).inlines).toEqual([
			{ element: 'code', value: 'Esc' },
		])
	})

	it('delegates an element other than kbd to the default projection', () => {
		expect(projectKbdNode(buildElement('b'), [buildText('Esc')]).inlines).toEqual([
			{ element: 'emphasis', strong: true, children: [{ element: 'text', value: 'Esc' }] },
		])
		expect(projectKbdNode(buildElement('hr'), [])).toEqual({
			blocks: [{ element: 'rule' }],
			inlines: [],
			text: '',
			cells: [],
			rows: [],
		})
	})

	it('delegates the document root to the default projection', () => {
		const root: HTMLDocument = { category: 'document', children: [] }

		expect(projectKbdNode(root, [buildText('Esc')]).inlines).toEqual([
			{ element: 'text', value: 'Esc' },
		])
	})
})

describe('extractSurfaceNames', () => {
	it('reads the first body cell of every table in source order', () => {
		const source = [
			'## Surface',
			'',
			'| Name | Kind |',
			'| --- | --- |',
			'| `scanLink` | function |',
			'| **LinkScan** | interface |',
			'',
			'## Types',
			'',
			'| Name | Kind |',
			'| --- | --- |',
			'| `MarkdownHandlerMap<T>` | type |',
		].join('\n')

		expect(extractSurfaceNames(source)).toEqual(['scanLink', 'LinkScan', 'MarkdownHandlerMap<T>'])
	})

	it.each(SURFACE_CASES)('finds no name in $label', ({ source }) => {
		expect(extractSurfaceNames(source)).toEqual([])
	})
})

describe('markdown matrix and iterator server helpers', () => {
	it('exposes workspace paths and non-empty markdown rule catalogs', () => {
		expect(WORKSPACE_ROOT.length).toBeGreaterThan(0)
		expect(MATRIX_DIRECTORY).toContain('matrices')
		expect(MARKDOWN_AREAS.length).toBe(6)
		expect(MARKDOWN_CONDITIONS.length).toBeGreaterThan(20)
		expect(MARKDOWN_ITERATOR_STATES).toEqual(['primed', 'exhausted'])
		expect(MARKDOWN_ITERATOR_EVENTS).toEqual(['peek', 'consume'])
		expect(MARKDOWN_SPOKEN_RULES.length).toBeGreaterThan(0)
	})

	it('builds complete markdown subjects with default and overridden fields', () => {
		const defaultSubject = buildMarkdownSubject({ condition: 'sevenHashes' })
		expect(defaultSubject.condition).toBe('sevenHashes')
		expect(defaultSubject.from).toBe('na')
	})

	it('builds the source of a strike subject for each door', () => {
		const subject = { run: 'uneven', flank: 'spaced', beside: 'crossed' }
		expect(buildStrikeSource({ ...subject, door: 'markdown' })).toBe('A ~~ late *load ~ due* B')
		expect(buildStrikeSource({ ...subject, door: 'html' })).toBe(
			'A <del><s> late <em>load </s></del> due</em> B',
		)
	})

	it('builds the source of an address subject for its place', () => {
		const subject = { kind: 'www', before: 'line', domain: 'short', end: 'paired' }
		expect(buildAddressSource({ ...subject, place: 'item' })).toBe(
			'- late\n  www.harborline/(x) due',
		)
		expect(buildAddressSource({ ...subject, place: 'loose' })).toBe(
			'[ late\nwww.harborline/(x) due ]',
		)
	})

	it('builds the source of a parity subject where its construct can stand', () => {
		const subject = { door: 'markdown', construct: 'loose', form: 'native' }
		expect(buildParitySource({ ...subject, stand: 'item' })).toBe('- - Weigh\n\n  - Load')
		expect(buildParitySource({ ...subject, stand: 'cell' })).toBeUndefined()
		expect(buildParitySource({ ...subject, form: 'unsafe', stand: 'block' })).toBeUndefined()
		expect(
			buildParitySource({ door: 'html', construct: 'kbd', form: 'canonical', stand: 'heading' }),
		).toBe('<h3>Press <kbd>Weigh</kbd> once</h3>')
	})

	it('gives every parity construct a source, and lists every one it gives', () => {
		const named = Object.values(PARITY_PARTS).flatMap((parts) => Object.keys(parts))
		expect([...new Set(named)].toSorted()).toEqual([...(PARITY_AXES.construct ?? [])].toSorted())
		expect(named).toEqual(expect.arrayContaining([...PARITY_INLINE]))
	})

	it('tells a document that its Markdown gives back from one that it does not', () => {
		const text = { element: 'text', value: 'a' } as const
		expect(matchesRoundTrip(parseMarkdown('a *b*'))).toBe(true)
		expect(
			matchesRoundTrip({
				element: 'document',
				children: [{ element: 'paragraph', children: [text, text] }],
			}),
		).toBe(false)
	})

	it('collects markdown parser/renderer/iterator cases and iterator contexts', async () => {
		const cases = collectMarkdownCases()
		expect(cases.length).toBe(37)
		const firstScenario = MARKDOWN_ITERATOR_SCENARIOS[0]
		if (firstScenario === undefined) throw new Error('Expected scenario')
		const ctx = buildMarkdownIteratorContext(firstScenario)
		expect(ctx.iterator.value).toBe(0)
		await expect(
			executeScenarios(MARKDOWN_ITERATOR_SCENARIOS, buildMarkdownIteratorContext),
		).resolves.toBeUndefined()
	})
})
