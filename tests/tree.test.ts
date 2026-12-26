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
	STRIKE_AXES,
	buildMarkdownIteratorContext,
	buildMarkdownSubject,
	collectMarkdownCases,
	collectStrikeCases,
} from './setupServer.js'

describe('the strike decision matrix', () => {
	const matrix = readMatrix(MATRIX_DIRECTORY, 'strike')
	const cases = collectStrikeCases()
	const subjects = cases.map(({ subject }) => subject)

	it('registers strike.md as a structurally sound conflict-free matrix', () => {
		expect(listMatrices(MATRIX_DIRECTORY)).toContain('strike')
		expect(scanMatrix(matrix).map(describeMatrixFinding)).toEqual([])
	})

	it.each(Object.entries(STRIKE_AXES))('covers every value of the %s axis', (column, values) => {
		const named = values.filter((value) => scanMatrixUnlisted(matrix, column, [value]).length === 0)
		expect(named).toEqual(values)
	})

	it('matches real reader and writer behavior over the full product with zero idle rows', () => {
		expect(cases).toHaveLength(
			Object.values(STRIKE_AXES).reduce((product, values) => product * values.length, 1),
		)
		expect(scanMatrixCases(matrix, cases, 'ruled').map(describeMatrixFinding)).toEqual([])
		expect(scanMatrixIdle(matrix, subjects, 'ruled').map(describeMatrixFinding)).toEqual([])
	})

	it('catches a dropped row, a changed outcome, a conflict, an unlisted value, and an idle row (controls)', () => {
		expect(
			scanMatrixCases(dropMatrixRow(matrix, 'strike-5'), cases, 'ruled').length,
		).toBeGreaterThan(0)
		expect(
			scanMatrixCases(replaceMatrixOutcome(matrix, 'strike-5', 'element', 'text'), cases, 'ruled')
				.length,
		).toBeGreaterThan(0)
		expect(
			scanMatrix(appendMatrixConflict(matrix, 'strike-5', 'element', 'text')).length,
		).toBeGreaterThan(0)
		expect(scanMatrixUnlisted(matrix, 'run', ['four'])).toHaveLength(1)
		expect(
			scanMatrixIdle(
				matrix,
				subjects.filter((subject) => subject.beside !== 'crossed'),
				'ruled',
			).map((finding) => finding.id),
		).toEqual(['strike-7', 'strike-10'])
	})
})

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
		expect(listMatrices(MATRIX_DIRECTORY)).toEqual(['markdown', 'strike'])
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
