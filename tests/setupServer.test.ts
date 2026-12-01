import type { HTMLDocument } from '@orkestrel/html'
import type { MarkdownDocument } from '@src/core'
import { Markdown } from '@src/core'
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
	appendMatrixConflict,
	buildElement,
	buildMarkdownIteratorContext,
	buildMarkdownSubject,
	buildMatrixSubjects,
	buildText,
	collectMarkdownCases,
	dropMatrixRow,
	extractSurfaceNames,
	projectKbdNode,
	replaceMatrixOutcome,
	replaceMatrixRow,
	replaceMatrixWhy,
	selectMatrixTransitionRows,
} from './setupServer.js'
import { executeScenarios } from '@orkestrel/test'
import { readMatrix } from '@orkestrel/test/server'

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
			inlines: [{ element: 'codeSpan', value: 'Ctrl+C' }],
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
			{ element: 'codeSpan', value: 'Esc' },
		])
	})

	it('delegates an element other than kbd to the default projection', () => {
		expect(projectKbdNode(buildElement('b'), [buildText('Esc')]).inlines).toEqual([
			{ element: 'emphasis', strong: true, children: [{ element: 'text', value: 'Esc' }] },
		])
		expect(projectKbdNode(buildElement('hr'), [])).toEqual({
			blocks: [{ element: 'thematicBreak' }],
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

	it('clones and mutates matrices cleanly through drop, replace, conflict, select, and subject helpers', () => {
		const matrix = readMatrix(MATRIX_DIRECTORY, 'markdown')
		const dropped = dropMatrixRow(matrix, 'markdown-1')
		expect(dropped.rows.length).toBe(matrix.rows.length - 1)
		expect(() => dropMatrixRow(matrix, 'missing-id')).toThrow('Missing matrix row: missing-id')

		const replaced = replaceMatrixRow(matrix, 'markdown-1', (row) => ({ ...row, why: 'Updated' }))
		expect(replaced.rows.find((row) => row.id === 'markdown-1')?.why).toBe('Updated')
		expect(() => replaceMatrixRow(matrix, 'missing-id', (row) => row)).toThrow('Missing matrix row')

		const altered = replaceMatrixOutcome(matrix, 'markdown-1', 'element', 'paragraph')
		expect(
			altered.rows.find((row) => row.id === 'markdown-1')?.outcomes.find((o) => o.key === 'element')
				?.value,
		).toBe('paragraph')

		const updatedWhy = replaceMatrixWhy(matrix, 'markdown-1', 'Custom rationale')
		expect(updatedWhy.rows.find((row) => row.id === 'markdown-1')?.why).toBe('Custom rationale')

		const conflicted = appendMatrixConflict(matrix, 'markdown-1', 'element', 'paragraph')
		expect(conflicted.rows.length).toBe(matrix.rows.length + 1)
		expect(() => appendMatrixConflict(matrix, 'missing-id', 'element', 'paragraph')).toThrow(
			'Missing matrix row',
		)

		const transitionsOnly = selectMatrixTransitionRows(matrix)
		expect(transitionsOnly.rows.length).toBe(5)

		const subjects = buildMatrixSubjects({ area: ['block', 'fence'], flag: [true, false] })
		expect(subjects).toHaveLength(4)

		const defaultSubject = buildMarkdownSubject({ condition: 'sevenHashes' })
		expect(defaultSubject.condition).toBe('sevenHashes')
		expect(defaultSubject.from).toBe('na')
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
