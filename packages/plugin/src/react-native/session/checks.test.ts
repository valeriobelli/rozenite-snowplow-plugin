import * as Effect from 'effect/Effect'
import { expect, it, vi } from 'vitest'

import { openChecks } from './checks'

it('starts a check after the caller returns', async () => {
	const checks = openChecks()
	const ran = vi.fn<() => void>()

	checks.start('1', Effect.sync(ran))

	expect(ran).not.toHaveBeenCalled()
	await vi.waitFor(() => expect(ran).toHaveBeenCalledTimes(1))
})

it('runs one check per key at a time, and a new one once it ends', async () => {
	const checks = openChecks()
	const gate = Promise.withResolvers<null>()
	const ran = vi.fn<(label: string) => void>()

	checks.start(
		'1',
		Effect.promise(() => {
			ran('first')

			return gate.promise
		})
	)

	checks.start(
		'1',
		Effect.sync(() => ran('skipped'))
	)

	checks.start(
		'2',
		Effect.sync(() => ran('other key'))
	)

	await vi.waitFor(() => expect(ran.mock.calls.flat()).toEqual(['first', 'other key']))
	gate.resolve(null)
	await Effect.runPromise(Effect.yieldNow)

	checks.start(
		'1',
		Effect.sync(() => ran('after'))
	)

	await vi.waitFor(() => expect(ran.mock.calls.flat()).toEqual(['first', 'other key', 'after']))
})

it('interrupts running checks on close', async () => {
	const checks = openChecks()
	const started = vi.fn<() => void>()
	const interrupted = vi.fn<() => void>()

	checks.start(
		'1',
		Effect.onInterrupt(Effect.andThen(Effect.sync(started), Effect.never), () => Effect.sync(interrupted))
	)

	await vi.waitFor(() => expect(started).toHaveBeenCalledTimes(1))

	checks.close()

	await vi.waitFor(() => expect(interrupted).toHaveBeenCalledTimes(1))
})
