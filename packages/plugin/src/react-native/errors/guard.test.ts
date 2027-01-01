import * as Effect from 'effect/Effect'
import { afterEach, expect, it, vi } from 'vitest'

import { guard, logUnexpected } from './guard'

const consoleLog = vi.spyOn(console, 'log').mockImplementation(vi.fn<() => void>())

const fail = (message: string) => () => {
	throw new TypeError(message)
}

const logged = () => consoleLog.mock.calls.map((call) => call.map(String).join(' '))

afterEach(() => {
	consoleLog.mockClear()
})

it('keeps an error from reaching the caller and logs it as a warning', () => {
	expect(() =>
		guard(() => {
			throw new Error('store broke')
		})
	).not.toThrow()

	expect(logged()).toEqual([expect.stringMatching(/WARN.*rozenite-snowplow-plugin: unexpected error.*store broke/su)])
})

it('logs each distinct error once', () => {
	guard(fail('first'))
	guard(fail('first'))
	guard(fail('second'))

	expect(logged()).toEqual([expect.stringContaining('first'), expect.stringContaining('second')])
})

it('logs nothing when the run succeeds', () => {
	guard(vi.fn<() => void>())

	expect(logged()).toEqual([])
})

it('turns a failed or dying effect into a logged warning', () => {
	Effect.runSync(logUnexpected(Effect.fail('lookup failed')))
	Effect.runSync(logUnexpected(Effect.die(new RangeError('resolver died'))))

	expect(logged()).toEqual([expect.stringContaining('lookup failed'), expect.stringContaining('resolver died')])
})
