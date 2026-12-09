import type { MarkdownLineIteratorInterface } from './types.js'
import { pinMembers } from '@orkestrel/contract'

/**
 * Keeps a block parse's line cursor and its unconsumed lookahead.
 *
 * @remarks
 * Acts as a borrowed one-line-lookahead view over a caller-supplied iterator and defines no
 * `return` method, so an early exit through a `break` statement or the `Iterator.prototype.take`
 * method leaves the underlying iterator open for outer loops and caller-owned cleanup.
 *
 * @example
 * ```ts
 * import { MarkdownLineIterator } from '@orkestrel/markdown'
 *
 * const cursor = new MarkdownLineIterator([0, 1].values())
 * cursor.value // 0
 * cursor.next() // { value: 0, done: false }
 * cursor.value // 1
 * ```
 */
export class MarkdownLineIterator
	extends Iterator<number, undefined>
	implements MarkdownLineIteratorInterface
{
	readonly #indices: IteratorObject<number>
	#lookahead: IteratorResult<number>

	constructor(indices: IteratorObject<number>) {
		super()
		this.#indices = indices
		this.#lookahead = indices.next()
	}

	get value(): number | undefined {
		return this.#lookahead.done ? undefined : this.#lookahead.value
	}

	next(): IteratorResult<number, undefined> {
		const result = this.#lookahead
		if (result.done) return { done: true, value: undefined }
		this.#lookahead = this.#indices.next()
		return result
	}

	static {
		pinMembers(MarkdownLineIterator.prototype, 'MarkdownLineIterator')
	}
}
