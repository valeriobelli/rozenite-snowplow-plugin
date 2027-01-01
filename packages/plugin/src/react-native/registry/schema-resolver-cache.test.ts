import * as Effect from 'effect/Effect'
import * as Fiber from 'effect/Fiber'
import { expect, it, vi } from 'vitest'

import { IGLU_CENTRAL_URL } from '../../shared/constants'
import {
	ACME,
	acmeKey,
	BACKUP,
	createResolverHarness,
	mobileKey,
	schemaOf,
} from '../../test-support/schema-resolver-harness'
import { formatIgluUri } from '../validation/parts'

import type { Answer } from './client'

const deferred = () => {
	const { promise, resolve } = Promise.withResolvers<Answer>()

	return { promise, settle: resolve }
}

it('caches schemas and 404s, but not failures', async () => {
	const { answer, calls, list, resolver } = createResolverHarness()

	list.addConfig([
		{ name: 'Acme', url: ACME },
		{ name: 'Backup', url: BACKUP },
	])

	answer(ACME, acmeKey, { kind: 'failed', reason: 'HTTP 500' })
	answer(BACKUP, mobileKey, { kind: 'schema', schema: schemaOf(mobileKey) })

	const schemas = resolver()

	await Effect.runPromise(schemas.resolve(acmeKey))
	await Effect.runPromise(schemas.resolve(acmeKey))
	await Effect.runPromise(schemas.resolve(mobileKey))
	await Effect.runPromise(schemas.resolve(mobileKey))

	expect(calls().map(({ registry, uri }) => `${registry.url} ${uri}`)).toEqual([
		`${ACME} ${formatIgluUri(acmeKey)}`,
		`${BACKUP} ${formatIgluUri(acmeKey)}`,
		`${IGLU_CENTRAL_URL} ${formatIgluUri(acmeKey)}`,
		`${ACME} ${formatIgluUri(acmeKey)}`,
		`${ACME} ${formatIgluUri(mobileKey)}`,
		`${BACKUP} ${formatIgluUri(mobileKey)}`,
	])
})

it('shares a request in progress', async () => {
	const { client, resolver } = createResolverHarness()
	const pending = deferred()

	client.fetchSchema.mockImplementationOnce(() => Effect.promise(() => pending.promise))

	const schemas = resolver()
	const first = Effect.runPromise(schemas.resolve(mobileKey))
	const second = Effect.runPromise(schemas.resolve(mobileKey))

	pending.settle({ kind: 'schema', schema: schemaOf(mobileKey) })

	await expect(Promise.all([first, second])).resolves.toEqual([
		{ registry: 'Iglu Central', schema: schemaOf(mobileKey), status: 'found' },
		{ registry: 'Iglu Central', schema: schemaOf(mobileKey), status: 'found' },
	])

	expect(client.fetchSchema).toHaveBeenCalledTimes(1)
})

it('aborts a request when the only check waiting for it is interrupted, and does not cache it', async () => {
	const { client, resolver } = createResolverHarness()
	const pending = deferred()
	const signals: AbortSignal[] = []

	client.fetchSchema.mockImplementationOnce(() =>
		Effect.promise((signal) => {
			signals.push(signal)

			return pending.promise
		})
	)

	const schemas = resolver()
	const check = Effect.runFork(schemas.resolve(mobileKey))

	await vi.waitFor(() => expect(signals).toHaveLength(1))
	await Effect.runPromise(Fiber.interrupt(check))
	expect(signals[0]?.aborted).toBe(true)
	pending.settle({ kind: 'missing' })

	await Effect.runPromise(schemas.resolve(mobileKey))
	expect(client.fetchSchema).toHaveBeenCalledTimes(2)
})

it('keeps a shared request running while another check still waits for it', async () => {
	const { client, resolver } = createResolverHarness()
	const pending = deferred()

	client.fetchSchema.mockImplementationOnce(() => Effect.promise(() => pending.promise))

	const schemas = resolver()
	const interrupted = Effect.runFork(schemas.resolve(mobileKey))
	const waiting = Effect.runPromise(schemas.resolve(mobileKey))

	await vi.waitFor(() => expect(client.fetchSchema).toHaveBeenCalledTimes(1))
	await Effect.runPromise(Fiber.interrupt(interrupted))
	pending.settle({ kind: 'schema', schema: schemaOf(mobileKey) })

	await expect(waiting).resolves.toMatchObject({ registry: 'Iglu Central', status: 'found' })
	expect(client.fetchSchema).toHaveBeenCalledTimes(1)
})

it('does not mark a registry for a redirect answered after its check was interrupted on reset', async () => {
	const { client, list, resolver } = createResolverHarness()
	const pending = deferred()
	const markRedirected = vi.spyOn(list, 'markRedirected')

	list.setPanelConfig({ keys: { [ACME]: 'secret-key' }, registries: [{ name: 'Acme', url: ACME }] })
	client.fetchSchema.mockImplementationOnce(() => Effect.promise(() => pending.promise))

	const schemas = resolver()
	const check = Effect.runFork(schemas.resolve(acmeKey))

	await vi.waitFor(() => expect(client.fetchSchema).toHaveBeenCalledTimes(1))
	schemas.reset({ bypassCache: false })
	await Effect.runPromise(Fiber.interrupt(check))
	pending.settle({ kind: 'failed', reason: 'redirected', redirected: true })
	await Effect.runPromise(Effect.yieldNow)
	expect(markRedirected).not.toHaveBeenCalled()
})

it('bypasses the HTTP cache after a reset that asks for it', async () => {
	const { client, resolver } = createResolverHarness()
	const schemas = resolver()

	await Effect.runPromise(schemas.resolve(mobileKey))
	schemas.reset({ bypassCache: true })
	await Effect.runPromise(schemas.resolve(mobileKey))
	schemas.reset({ bypassCache: false })
	await Effect.runPromise(schemas.resolve(mobileKey))

	expect(client.fetchSchema.mock.calls.map(([, , { bypassCache }]) => bypassCache)).toEqual([false, true, false])
})
