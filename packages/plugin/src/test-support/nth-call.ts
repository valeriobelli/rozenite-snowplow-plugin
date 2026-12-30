import { assert } from 'vitest'

// Fails loudly instead of comparing two undefined values when a mock was never called.
export const nthCall = <Call>(calls: readonly Call[], index: number): Call => {
	const call = calls[index]

	assert.isDefined(call, `no call at index ${index}`)

	return call
}
