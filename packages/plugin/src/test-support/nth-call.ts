import { assert } from 'vitest'

export const nthCall = <Call>(calls: readonly Call[], index: number): Call => {
	const call = calls[index]

	assert.isDefined(call, `no call at index ${index}`)

	return call
}
