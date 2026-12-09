import { describe, expect, it } from 'vitest'
import { MarkdownLineIterator } from '@src/core'
import { yieldCompletedMarkdownIndices, yieldTrackedMarkdownIndices } from '../../setup.js'

describe('MarkdownLineIterator', () => {
	it('retains the next line across block boundaries', () => {
		const indices = new MarkdownLineIterator(['a', 'b', 'c'].keys())
		expect(indices.value).toBe(0)
		expect(indices.next()).toEqual({ value: 0, done: false })
		expect(indices.value).toBe(1)
		expect(indices.toArray()).toEqual([1, 2])
		expect(indices.value).toBeUndefined()
		expect(indices.next()).toEqual({ done: true, value: undefined })
	})

	it('leaves a caller-supplied generator open when a for-of loop breaks early and finishes when drained', () => {
		const state = { closed: 0 }
		const cursor = new MarkdownLineIterator(yieldTrackedMarkdownIndices(state))
		const seen: number[] = []
		for (const index of cursor) {
			seen.push(index)
			break
		}
		expect(seen).toEqual([0])
		expect(state.closed).toBe(0)
		expect(cursor.value).toBe(1)
		expect(cursor.toArray()).toEqual([1, 2])
		expect(state.closed).toBe(1)
		expect(cursor.value).toBeUndefined()
		expect(cursor.next()).toEqual({ done: true, value: undefined })
	})

	it('leaves a caller-supplied generator open when Iterator.prototype.take stops early and finishes when drained', () => {
		const state = { closed: 0 }
		const cursor = new MarkdownLineIterator(yieldTrackedMarkdownIndices(state))
		expect(cursor.take(1).toArray()).toEqual([0])
		expect(state.closed).toBe(0)
		expect(cursor.value).toBe(1)
		expect(cursor.toArray()).toEqual([1, 2])
		expect(state.closed).toBe(1)
		expect(cursor.value).toBeUndefined()
		expect(cursor.next()).toEqual({ done: true, value: undefined })
	})

	it('normalizes exhausted next steps to undefined even when the source returns a value', () => {
		const cursor = new MarkdownLineIterator(yieldCompletedMarkdownIndices())
		expect(cursor.next()).toEqual({ done: false, value: 0 })
		expect(cursor.value).toBeUndefined()
		expect(cursor.next()).toEqual({ done: true, value: undefined })
	})

	it('pins prototype members as non-configurable and next as non-writable without defining return', () => {
		const valueDescriptor = Object.getOwnPropertyDescriptor(MarkdownLineIterator.prototype, 'value')
		const nextDescriptor = Object.getOwnPropertyDescriptor(MarkdownLineIterator.prototype, 'next')
		const returnDescriptor = Object.getOwnPropertyDescriptor(
			MarkdownLineIterator.prototype,
			'return',
		)
		expect(valueDescriptor?.configurable).toBe(false)
		expect(nextDescriptor?.configurable).toBe(false)
		expect(nextDescriptor?.writable).toBe(false)
		expect(returnDescriptor).toBeUndefined()
	})
})
