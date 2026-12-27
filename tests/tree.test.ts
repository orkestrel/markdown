import {
	appendMatrixConflict,
	describeMatrixFinding,
	dropMatrixRow,
	executeScenarios,
	filterMatrixDistinct,
	filterMatrixRows,
	replaceMatrixOutcome,
	replaceMatrixWhy,
	scanMatrix,
	scanMatrixCases,
	scanMatrixIdle,
	scanMatrixSpoken,
	scanMatrixTransitions,
	scanMatrixUnlisted,
} from '@orkestrel/test'
import { listMatrices, readMatrix } from '@orkestrel/test/server'
import { describe, expect, it } from 'vitest'
import {
	MARKDOWN_AREAS,
	MARKDOWN_CONDITIONS,
	MARKDOWN_ITERATOR_EVENTS,
	MARKDOWN_ITERATOR_SCENARIOS,
	MARKDOWN_ITERATOR_STATES,
	MARKDOWN_SPOKEN_RULES,
	MATRIX_DIRECTORY,
	PRODUCT_MATRICES,
	buildMarkdownIteratorContext,
	buildMarkdownSubject,
	collectMarkdownCases,
} from './setupServer.js'

describe.each(PRODUCT_MATRICES)(
	'the $name decision matrix',
	({ name, axes, collect, size, control }) => {
		const matrix = readMatrix(MATRIX_DIRECTORY, name)
		const cases = collect()
		const subjects = cases.map(({ subject }) => subject)

		it('is a structurally sound conflict-free matrix', () => {
			expect(listMatrices(MATRIX_DIRECTORY)).toContain(name)
			expect(scanMatrix(matrix).map(describeMatrixFinding)).toEqual([])
		})

		it.each(Object.entries(axes))('covers every value of the %s axis', (column, values) => {
			const named = values.filter(
				(value) => scanMatrixUnlisted(matrix, column, [value]).length === 0,
			)
			expect(named).toEqual(values)
		})

		it('matches real reader and writer behavior over the product with zero idle rows', () => {
			expect(cases).toHaveLength(size)
			expect(scanMatrixCases(matrix, cases, 'ruled').map(describeMatrixFinding)).toEqual([])
			expect(scanMatrixIdle(matrix, subjects, 'ruled').map(describeMatrixFinding)).toEqual([])
		})

		it('catches a dropped row, a changed outcome, a conflict, an unlisted value, and an idle row (controls)', () => {
			const { row, outcome, value, column, absent, idle } = control
			// The planted row speaks of these cases, and the untouched matrix finds nothing in them.
			const sample = cases.slice(0, 1000)
			expect(scanMatrixCases(matrix, sample, 'ruled')).toEqual([])
			expect(scanMatrixCases(dropMatrixRow(matrix, row), sample, 'ruled')).not.toEqual([])
			expect(
				scanMatrixCases(replaceMatrixOutcome(matrix, row, outcome, value), sample, 'ruled'),
			).not.toEqual([])
			expect(scanMatrix(appendMatrixConflict(matrix, row, outcome, value))).not.toEqual([])
			expect(scanMatrixUnlisted(matrix, column, ['unlisted'])).toHaveLength(1)
			expect(
				scanMatrixIdle(
					matrix,
					subjects.filter((subject) => subject[column] !== absent),
					'ruled',
				).map((finding) => finding.id),
			).toEqual(idle)
		})
	},
)

describe('the markdown decision and transition matrix', () => {
	const matrix = readMatrix(MATRIX_DIRECTORY, 'markdown')
	const transitions = filterMatrixRows(matrix, (row) =>
		row.checks.some((check) => check.field === 'from'),
	)
	const transitionGuards = [
		{ area: 'iterator', condition: 'transition', hasNext: true },
		{ area: 'iterator', condition: 'transition', hasNext: false },
	]

	it('registers markdown.md as a structurally sound conflict-free matrix', () => {
		expect(listMatrices(MATRIX_DIRECTORY)).toEqual([
			'address',
			'markdown',
			'parity',
			'strike',
			'task',
		])
		expect(scanMatrix(matrix).map(describeMatrixFinding)).toEqual([])
	})

	it('covers every declared area, condition, state, and event catalog', () => {
		expect(scanMatrixUnlisted(matrix, 'area', MARKDOWN_AREAS).map(describeMatrixFinding)).toEqual(
			[],
		)
		expect(
			scanMatrixUnlisted(matrix, 'condition', MARKDOWN_CONDITIONS).map(describeMatrixFinding),
		).toEqual([])
		expect(
			scanMatrixUnlisted(matrix, 'from', MARKDOWN_ITERATOR_STATES).map(describeMatrixFinding),
		).toEqual([])
		expect(
			scanMatrixUnlisted(matrix, 'event', MARKDOWN_ITERATOR_EVENTS).map(describeMatrixFinding),
		).toEqual([])
	})

	it('proves the MarkdownLineIterator transition table is deterministic, total, and reachable', async () => {
		expect(
			scanMatrixTransitions(transitions, {
				states: MARKDOWN_ITERATOR_STATES,
				events: MARKDOWN_ITERATOR_EVENTS,
				initial: ['primed'],
				terminal: ['exhausted'],
				from: 'from',
				event: 'event',
				to: 'to',
				guards: transitionGuards,
			}).map(describeMatrixFinding),
		).toEqual([])

		await expect(
			executeScenarios(MARKDOWN_ITERATOR_SCENARIOS, buildMarkdownIteratorContext),
		).resolves.toBeUndefined()
	})

	it('matches real markdown parser, renderer, and iterator behavior with zero idle rows', () => {
		const cases = filterMatrixDistinct(collectMarkdownCases())
		const subjects = cases.map(({ subject }) => subject)

		expect(cases.length).toBeGreaterThanOrEqual(37)
		expect(scanMatrixCases(matrix, cases, 'ruled').map(describeMatrixFinding)).toEqual([])
		expect(scanMatrixIdle(matrix, subjects, 'ruled').map(describeMatrixFinding)).toEqual([])
	})

	it('grounds every spoken rationale concept in its matching condition column', () => {
		expect(scanMatrixSpoken(matrix, MARKDOWN_SPOKEN_RULES).map(describeMatrixFinding)).toEqual([])
	})

	it('catches dropped rows, conflicting outcomes, transition gaps, unlisted entries, idle rows, and ungrounded prose (controls)', () => {
		const cases = filterMatrixDistinct(collectMarkdownCases())
		const subjects = cases.map(({ subject }) => subject)

		expect(
			scanMatrixCases(dropMatrixRow(matrix, 'markdown-1'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(
				replaceMatrixOutcome(matrix, 'markdown-1', 'element', 'paragraph'),
				cases,
				'ruled',
			).length,
		).toBeGreaterThan(0)
		expect(
			scanMatrix(appendMatrixConflict(matrix, 'markdown-1', 'element', 'paragraph')).length,
		).toBe(2)
		expect(
			scanMatrixTransitions(dropMatrixRow(transitions, 'markdown-35'), {
				states: MARKDOWN_ITERATOR_STATES,
				events: MARKDOWN_ITERATOR_EVENTS,
				initial: ['primed'],
				terminal: ['exhausted'],
				from: 'from',
				event: 'event',
				to: 'to',
				guards: transitionGuards,
			}).length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixUnlisted(matrix, 'condition', [...MARKDOWN_CONDITIONS, 'unknownCondition']),
		).toHaveLength(1)
		expect(
			scanMatrixIdle(
				matrix,
				subjects.filter((subject) => subject.condition !== 'hashNoSpace'),
				'ruled',
			).map((finding) => finding.id),
		).toEqual(['markdown-3'])
		expect(
			scanMatrixSpoken(
				replaceMatrixWhy(
					matrix,
					'markdown-1',
					'ATX headings behave differently when flag is true.',
				),
				MARKDOWN_SPOKEN_RULES,
			).map((finding) => finding.id),
		).toEqual(['markdown-1'])
		expect(
			scanMatrixCases(
				matrix,
				[
					{
						label: 'planted',
						subject: buildMarkdownSubject({ condition: 'unknown' }),
						observed: {},
					},
				],
				'ruled',
			).length,
		).toBeGreaterThan(0)
	})
})
