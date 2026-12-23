import type {
	CodeBlockNode,
	CodeSpanNode,
	HTMLBlockNode,
	HTMLTagNode,
	LineBreakNode,
	ListItemMatch,
	TableAlign,
	TextRun,
	ThematicBreakNode,
} from '@src/core'
import type { Infer } from '@orkestrel/contract'
import {
	codeBlockShape,
	codeSpanShape,
	htmlBlockShape,
	htmlTagShape,
	isBlockNode,
	lineBreakShape,
	listItemMatchShape,
	tableAlignShape,
	textRunShape,
	thematicBreakShape,
} from '@src/core'
import { arrayShape, createContract, nullableShape, seededRandom } from '@orkestrel/contract'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { TEST_SEED } from '../../setup.js'

// Each shape here compiles (through createContract) into a guard / parser /
// schema / generator that must agree in lockstep. These
// shapes are the non-recursive slice of the markdown AST (types.ts) — every
// field shapes directly, no lazy/self-referential node.

describe('textRunShape', () => {
	const contract = createContract(textRunShape)

	it('is: accepts a valid TextRun', () => {
		expect(contract.is({ element: 'text', value: 'hi' })).toBe(true)
	})

	it('is: rejects wrong element, missing field, wrong type, extra key', () => {
		expect(contract.is({ element: 'code', value: 'hi' })).toBe(false)
		expect(contract.is({ element: 'text' })).toBe(false)
		expect(contract.is({ element: 'text', value: 1 })).toBe(false)
		expect(contract.is({ element: 'text', value: 'hi', extra: true })).toBe(false)
	})

	it('exposes a closed object schema with element literal and required value', () => {
		expect(contract.schema.type).toBe('object')
		expect(contract.schema.required).toEqual(['element', 'value'])
		expect(contract.schema.additionalProperties).toBe(false)
		expect(contract.schema.properties?.element?.enum).toEqual(['text'])
		expect(contract.schema.properties?.value?.type).toBe('string')
	})

	it('generates deterministic values accepted by the guard', () => {
		const a = contract.generate(seededRandom(TEST_SEED))
		const b = contract.generate(seededRandom(TEST_SEED))
		const c = contract.generate(seededRandom(TEST_SEED + 1))

		expect(contract.is(a)).toBe(true)
		expect(a).toEqual(b)
		expect(a).not.toEqual(c)
	})

	it('parses valid values to structurally-equal rebuilt copies', () => {
		const input = { element: 'text', value: 'hi' }
		const parsed = contract.parse(input)

		expect(parsed).toEqual(input)
		expect(parsed).not.toBe(input)
	})

	it('returns undefined when parsing garbage input', () => {
		expect(contract.parse(null)).toBeUndefined()
		expect(contract.parse({ element: 'text' })).toBeUndefined()
		expect(contract.parse({ element: 'paragraph', value: 'x' })).toBeUndefined()
	})

	it('matches TextRun both ways in Infer<typeof textRunShape>', () => {
		expectTypeOf<Infer<typeof textRunShape>>().toEqualTypeOf<TextRun>()
		expectTypeOf<TextRun>().toEqualTypeOf<Infer<typeof textRunShape>>()
	})
})

describe('codeSpanShape', () => {
	const contract = createContract(codeSpanShape)

	it('is: accepts a valid CodeSpanNode', () => {
		expect(contract.is({ element: 'code', value: 'const x = 1' })).toBe(true)
	})

	it('is: rejects wrong element, missing field, wrong type, extra key', () => {
		expect(contract.is({ element: 'text', value: 'x' })).toBe(false)
		expect(contract.is({ element: 'code' })).toBe(false)
		expect(contract.is({ element: 'code', value: 42 })).toBe(false)
		expect(contract.is({ element: 'code', value: 'x', lang: 'ts' })).toBe(false)
	})

	it('exposes a closed object schema with element literal and required value', () => {
		expect(contract.schema.type).toBe('object')
		expect(contract.schema.required).toEqual(['element', 'value'])
		expect(contract.schema.additionalProperties).toBe(false)
		expect(contract.schema.properties?.element?.enum).toEqual(['code'])
	})

	it('generates deterministic values accepted by the guard', () => {
		const a = contract.generate(seededRandom(TEST_SEED))
		const b = contract.generate(seededRandom(TEST_SEED))

		expect(contract.is(a)).toBe(true)
		expect(a).toEqual(b)
	})

	it('parses valid values to structurally-equal rebuilt copies and rejects garbage', () => {
		const input = { element: 'code', value: 'x' }

		expect(contract.parse(input)).toEqual(input)
		expect(contract.parse(input)).not.toBe(input)
		expect(contract.parse({ element: 'code' })).toBeUndefined()
		expect(contract.parse('nope')).toBeUndefined()
	})

	it('matches CodeSpanNode both ways in Infer<typeof codeSpanShape>', () => {
		expectTypeOf<Infer<typeof codeSpanShape>>().toEqualTypeOf<CodeSpanNode>()
		expectTypeOf<CodeSpanNode>().toEqualTypeOf<Infer<typeof codeSpanShape>>()
	})
})

describe('htmlBlockShape and htmlTagShape', () => {
	const block = createContract(htmlBlockShape)
	const tag = createContract(htmlTagShape)

	it('accepts its own node and rejects the other, a missing value, and an extra key', () => {
		expect(block.is({ element: 'html', value: '<div>' })).toBe(true)
		expect(tag.is({ element: 'tag', value: '<b>' })).toBe(true)
		expect(block.is({ element: 'tag', value: '<b>' })).toBe(false)
		expect(tag.is({ element: 'html', value: '<div>' })).toBe(false)
		expect(block.is({ element: 'html' })).toBe(false)
		expect(tag.is({ element: 'tag', value: 1 })).toBe(false)
		expect(block.is({ element: 'html', value: '', extra: true })).toBe(false)
	})

	it('generates values the guard accepts and the parser rebuilds', () => {
		const value = block.generate(seededRandom(TEST_SEED))
		expect(block.is(value)).toBe(true)
		expect(block.parse(value)).toEqual(value)
		const other = tag.generate(seededRandom(TEST_SEED))
		expect(tag.is(other)).toBe(true)
		expect(tag.parse(other)).toEqual(other)
	})

	it('infers the two node types', () => {
		expectTypeOf<Infer<typeof htmlBlockShape>>().toEqualTypeOf<HTMLBlockNode>()
		expectTypeOf<Infer<typeof htmlTagShape>>().toEqualTypeOf<HTMLTagNode>()
	})
})

describe('codeBlockShape', () => {
	const contract = createContract(codeBlockShape)

	it('is: accepts with and without optional lang', () => {
		expect(contract.is({ element: 'fence', code: 'x' })).toBe(true)
		expect(contract.is({ element: 'fence', code: 'x', lang: 'ts' })).toBe(true)
	})

	it('accepts a fence with and without meta', () => {
		const fence = { element: 'fence', code: 'x', lang: 'ts', meta: 'a b' }
		expect(contract.is(fence)).toBe(true)
		expect(contract.parse(fence)).toEqual(fence)
		expect(contract.is({ element: 'fence', code: 'x', meta: 5 })).toBe(false)
		expect(contract.schema.required).not.toContain('meta')
	})

	it('is: rejects wrong element, missing required field, wrong type, extra key', () => {
		expect(contract.is({ element: 'text', code: 'x' })).toBe(false)
		expect(contract.is({ element: 'fence' })).toBe(false)
		expect(contract.is({ element: 'fence', code: 1 })).toBe(false)
		expect(contract.is({ element: 'fence', code: 'x', lang: 5 })).toBe(false)
		expect(contract.is({ element: 'fence', code: 'x', extra: true })).toBe(false)
	})

	it('requires code while keeping lang optional in its schema', () => {
		expect(contract.schema.type).toBe('object')
		expect(contract.schema.required).toEqual(['element', 'code'])
		expect(contract.schema.required).not.toContain('lang')
		expect(contract.schema.additionalProperties).toBe(false)
	})

	it('generates deterministic values accepted by the guard', () => {
		const a = contract.generate(seededRandom(TEST_SEED))
		const b = contract.generate(seededRandom(TEST_SEED))

		expect(contract.is(a)).toBe(true)
		expect(a).toEqual(b)
	})

	it('parses valid values with and without lang and rejects garbage', () => {
		const withoutLang = { element: 'fence', code: 'x' }
		const withLang = { element: 'fence', code: 'x', lang: 'ts' }

		expect(contract.parse(withoutLang)).toEqual(withoutLang)
		expect(contract.parse(withLang)).toEqual(withLang)
		expect(contract.parse(withLang)).not.toBe(withLang)
		expect(contract.parse({ element: 'fence' })).toBeUndefined()
	})

	it('matches CodeBlockNode both ways in Infer<typeof codeBlockShape>', () => {
		expectTypeOf<Infer<typeof codeBlockShape>>().toEqualTypeOf<CodeBlockNode>()
		expectTypeOf<CodeBlockNode>().toEqualTypeOf<Infer<typeof codeBlockShape>>()
	})
})

describe('lineBreakShape', () => {
	const contract = createContract(lineBreakShape)

	it('is: accepts only an exact LineBreakNode', () => {
		expect(contract.is({ element: 'break' })).toBe(true)
		expect(contract.is({ element: 'text' })).toBe(false)
		expect(contract.is({ element: 'break', extra: true })).toBe(false)
		expect(contract.is('break')).toBe(false)
	})

	it('exposes a closed object schema requiring only the break element literal', () => {
		expect(contract.schema.type).toBe('object')
		expect(contract.schema.required).toEqual(['element'])
		expect(contract.schema.additionalProperties).toBe(false)
		expect(contract.schema.properties?.element?.enum).toEqual(['break'])
	})

	it('parses valid input while dropping extra keys and rejecting invalid input', () => {
		const input = { element: 'break' }
		const parsed = contract.parse(input)
		expect(parsed).toEqual(input)
		expect(parsed).not.toBe(input)
		const parsedExtra = contract.parse({ element: 'break', extra: true })
		expect(parsedExtra).toEqual(input)
		expect(contract.is(parsedExtra)).toBe(true)
		expect(contract.parse({ element: 'text' })).toBeUndefined()
		expect(contract.parse(undefined)).toBeUndefined()
	})

	it('generates deterministic values accepted by the guard and parser', () => {
		const generated = contract.generate(seededRandom(TEST_SEED))
		expect(generated).toEqual({ element: 'break' })
		expect(contract.is(generated)).toBe(true)
		expect(contract.parse(generated)).toEqual(generated)
	})

	it('matches LineBreakNode both ways in Infer<typeof lineBreakShape>', () => {
		expectTypeOf<Infer<typeof lineBreakShape>>().toEqualTypeOf<LineBreakNode>()
		expectTypeOf<LineBreakNode>().toEqualTypeOf<Infer<typeof lineBreakShape>>()
	})
})

describe('thematicBreakShape', () => {
	const contract = createContract(thematicBreakShape)

	it('is: accepts a valid ThematicBreakNode', () => {
		expect(contract.is({ element: 'rule' })).toBe(true)
	})

	it('is: rejects wrong element, wrong type, extra key', () => {
		expect(contract.is({ element: 'text' })).toBe(false)
		expect(contract.is('rule')).toBe(false)
		expect(contract.is({ element: 'rule', extra: true })).toBe(false)
	})

	it('exposes a closed object schema requiring only the element literal', () => {
		expect(contract.schema.type).toBe('object')
		expect(contract.schema.required).toEqual(['element'])
		expect(contract.schema.additionalProperties).toBe(false)
		expect(contract.schema.properties?.element?.enum).toEqual(['rule'])
	})

	it('generates deterministic values accepted by the guard', () => {
		const a = contract.generate(seededRandom(TEST_SEED))
		const b = contract.generate(seededRandom(TEST_SEED))

		expect(contract.is(a)).toBe(true)
		expect(a).toEqual(b)
		expect(a).toEqual({ element: 'rule' })
	})

	it('parses valid values to structurally-equal rebuilt copies and rejects garbage', () => {
		const input = { element: 'rule' }

		expect(contract.parse(input)).toEqual(input)
		expect(contract.parse(input)).not.toBe(input)
		expect(contract.parse({ element: 'heading' })).toBeUndefined()
		expect(contract.parse(undefined)).toBeUndefined()
	})

	it('matches ThematicBreakNode both ways in Infer<typeof thematicBreakShape>', () => {
		expectTypeOf<Infer<typeof thematicBreakShape>>().toEqualTypeOf<ThematicBreakNode>()
		expectTypeOf<ThematicBreakNode>().toEqualTypeOf<Infer<typeof thematicBreakShape>>()
	})
})

describe('tableAlignShape', () => {
	const contract = createContract(tableAlignShape)

	it('is: accepts each allowed literal, rejects other values', () => {
		expect(contract.is('left')).toBe(true)
		expect(contract.is('right')).toBe(true)
		expect(contract.is('center')).toBe(true)
		expect(contract.is('top')).toBe(false)
		expect(contract.is('')).toBe(false)
		expect(contract.is(1)).toBe(false)
		expect(contract.is(undefined)).toBe(false)
	})

	it('exposes an enum schema of the three alignment literals', () => {
		expect(contract.schema.enum).toEqual(['left', 'right', 'center'])
	})

	it('generates deterministic values accepted by the guard', () => {
		const a = contract.generate(seededRandom(TEST_SEED))
		const b = contract.generate(seededRandom(TEST_SEED))

		expect(contract.is(a)).toBe(true)
		expect(a).toBe(b)
	})

	it('parses allowed literals by identity and returns undefined for garbage', () => {
		expect(contract.parse('left')).toBe('left')
		expect(contract.parse('top')).toBeUndefined()
		expect(contract.parse(1)).toBeUndefined()
	})

	it('matches TableAlign both ways in Infer<typeof tableAlignShape>', () => {
		expectTypeOf<Infer<typeof tableAlignShape>>().toEqualTypeOf<TableAlign>()
		expectTypeOf<TableAlign>().toEqualTypeOf<Infer<typeof tableAlignShape>>()
	})
})

describe('table alignment array contract', () => {
	const contract = createContract(arrayShape(nullableShape(tableAlignShape), { min: 1, max: 1 }))

	it('accepts null entries and rejects undefined entries in the table guard', () => {
		expect(isBlockNode({ element: 'table', header: [], rows: [], align: [null] })).toBe(true)
		expect(isBlockNode({ element: 'table', header: [], rows: [], align: [undefined] })).toBe(false)
	})

	it('generates alignment arrays accepted by the table guard', () => {
		const align = contract.generate(seededRandom(0))
		const table = { element: 'table', header: [], rows: [], align }

		expect(align).toEqual([null])
		expect(contract.is(align)).toBe(true)
		expect(isBlockNode(table)).toBe(true)
	})
})

describe('listItemMatchShape', () => {
	const contract = createContract(listItemMatchShape)
	const valid = { ordered: false, start: 1, content: 'hi', indent: 0, marker: 2 }

	it('is: accepts a valid ListItemMatch value', () => {
		expect(contract.is(valid)).toBe(true)
		expect(contract.is({ ...valid, ordered: true, start: 3 })).toBe(true)
	})

	it('is: rejects missing field, wrong type, extra key', () => {
		const { ordered: _ordered, ...missingOrdered } = valid
		expect(contract.is(missingOrdered)).toBe(false)
		expect(contract.is({ ...valid, ordered: 'false' })).toBe(false)
		expect(contract.is({ ...valid, content: 1 })).toBe(false)
		expect(contract.is({ ...valid, extra: true })).toBe(false)
	})

	it('exposes a closed object schema with all five fields required', () => {
		expect(contract.schema.type).toBe('object')
		expect(contract.schema.required).toEqual(['ordered', 'start', 'content', 'indent', 'marker'])
		expect(contract.schema.additionalProperties).toBe(false)
		expect(contract.schema.properties?.start?.type).toBe('integer')
		expect(contract.schema.properties?.indent?.type).toBe('integer')
		expect(contract.schema.properties?.marker?.type).toBe('integer')
		expect(contract.schema.properties?.ordered?.type).toBe('boolean')
		expect(contract.schema.properties?.content?.type).toBe('string')
	})

	it('generates deterministic values accepted by the guard', () => {
		const a = contract.generate(seededRandom(TEST_SEED))
		const b = contract.generate(seededRandom(TEST_SEED))
		const c = contract.generate(seededRandom(TEST_SEED + 1))

		expect(contract.is(a)).toBe(true)
		expect(a).toEqual(b)
		expect(a).not.toEqual(c)
	})

	it('parses valid values, coerces numeric-string integer fields, and rejects garbage', () => {
		expect(contract.parse(valid)).toEqual(valid)
		expect(contract.parse(valid)).not.toBe(valid)
		expect(contract.parse({ ...valid, start: '1', indent: '0', marker: '2' })).toEqual(valid)
		expect(contract.parse({ ...valid, start: '1.5' })).toBeUndefined()
		expect(contract.parse({ ...valid, content: {} })).toBeUndefined()
		expect(contract.parse(null)).toBeUndefined()
	})

	it('matches ListItemMatch both ways in Infer<typeof listItemMatchShape>', () => {
		expectTypeOf<Infer<typeof listItemMatchShape>>().toEqualTypeOf<ListItemMatch>()
		expectTypeOf<ListItemMatch>().toEqualTypeOf<Infer<typeof listItemMatchShape>>()
	})
})
