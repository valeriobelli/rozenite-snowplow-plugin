import * as Effect from 'effect/Effect'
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

it('returns the first registry that has the schema, with its name', async () => {
	const { answer, calls, list, resolver } = createResolverHarness()

	list.addConfig([
		{ name: 'Acme', url: ACME },
		{ name: 'Backup', url: BACKUP },
	])

	answer(ACME, acmeKey, { kind: 'failed', reason: 'HTTP 500' })
	answer(BACKUP, acmeKey, { kind: 'schema', schema: schemaOf(acmeKey) })
	answer(IGLU_CENTRAL_URL, acmeKey, { kind: 'schema', schema: schemaOf(acmeKey, { central: true }) })

	await expect(Effect.runPromise(resolver().resolve(acmeKey))).resolves.toEqual({
		registry: 'Backup',
		schema: schemaOf(acmeKey),
		status: 'found',
	})

	expect(calls().map(({ registry }) => registry.url)).toEqual([ACME, BACKUP])
})

it('is unverifiable when one registry failed and none has it', async () => {
	const { answer, list, resolver } = createResolverHarness()

	list.addConfig([{ name: 'Acme', url: ACME }])
	answer(ACME, acmeKey, { kind: 'failed', reason: 'HTTP 500' })

	await expect(Effect.runPromise(resolver().resolve(acmeKey))).resolves.toEqual({
		reason: 'Acme: HTTP 500',
		status: 'unverifiable',
	})
})

it('explains not-found by setup', async () => {
	const { calls, forgetCalls, list, resolver } = createResolverHarness()

	await expect(Effect.runPromise(resolver().resolve(mobileKey))).resolves.toEqual({
		reason: 'Not in Iglu Central: check the name and version',
		status: 'not-found',
	})

	expect(calls().map(({ registry }) => registry.url)).toEqual([IGLU_CENTRAL_URL])

	forgetCalls()

	await expect(Effect.runPromise(resolver().resolve(acmeKey))).resolves.toEqual({
		reason: 'No registry configured for this schema',
		status: 'not-checked',
	})

	expect(calls()).toEqual([])

	list.addConfig([{ name: 'Acme', url: ACME }])

	await expect(Effect.runPromise(resolver().resolve(acmeKey))).resolves.toEqual({
		reason: 'Not found, or private (no key set)',
		status: 'not-found',
	})

	list.setPanelConfig({ keys: { [ACME]: 'secret-key' }, registries: [] })

	await expect(Effect.runPromise(resolver().resolve(acmeKey))).resolves.toEqual({
		reason: 'Not found, or not readable with this key',
		status: 'not-found',
	})
})

it('treats com.snowplowanalyticsfake as a custom vendor', async () => {
	const { resolver } = createResolverHarness()

	await expect(
		Effect.runPromise(resolver().resolve({ ...acmeKey, vendor: 'com.snowplowanalyticsfake' }))
	).resolves.toEqual({
		reason: 'No registry configured for this schema',
		status: 'not-checked',
	})

	await expect(
		Effect.runPromise(resolver().resolve({ ...acmeKey, vendor: 'com.snowplowanalytics' }))
	).resolves.toMatchObject({
		status: 'not-found',
	})
})

it('never sends a custom vendor to Iglu Central, even when it is down', async () => {
	const { answer, client, resolver } = createResolverHarness()

	answer(IGLU_CENTRAL_URL, acmeKey, { kind: 'failed', reason: 'network error' })

	await expect(Effect.runPromise(resolver().resolve(acmeKey))).resolves.toMatchObject({ status: 'not-checked' })
	expect(client.fetchSchema).toHaveBeenCalledTimes(0)
})

it('is unverifiable for a Snowplow vendor when Iglu Central is down', async () => {
	const { answer, client, resolver } = createResolverHarness()

	answer(IGLU_CENTRAL_URL, mobileKey, { kind: 'failed', reason: 'network error' })

	await expect(Effect.runPromise(resolver().resolve(mobileKey))).resolves.toEqual({
		reason: 'Iglu Central: network error',
		status: 'unverifiable',
	})

	expect(client.fetchSchema).toHaveBeenCalledTimes(1)
})

it('marks the registry when a keyed request was redirected', async () => {
	const { answer, list, resolver } = createResolverHarness()
	const markRedirected = vi.spyOn(list, 'markRedirected')

	list.setPanelConfig({ keys: { [ACME]: 'secret-key' }, registries: [{ name: 'Acme', url: ACME }] })
	answer(ACME, acmeKey, { kind: 'failed', reason: 'redirected', redirected: true })

	await expect(Effect.runPromise(resolver().resolve(acmeKey))).resolves.toMatchObject({ status: 'unverifiable' })
	expect(markRedirected).toHaveBeenCalledWith(ACME)
})

it('treats a client whose effect dies as a failed registry', async () => {
	const { client, resolver } = createResolverHarness()

	client.fetchSchema.mockReturnValueOnce(Effect.die(new Error('boom')))

	await expect(Effect.runPromise(resolver().resolve(mobileKey))).resolves.toEqual({
		reason: 'Iglu Central: unexpected error',
		status: 'unverifiable',
	})
})

it('treats a client that throws synchronously as a failed registry, and asks again next time', async () => {
	const { answer, client, resolver } = createResolverHarness()

	client.fetchSchema.mockImplementationOnce(() => {
		throw new Error('boom')
	})

	answer(IGLU_CENTRAL_URL, mobileKey, { kind: 'schema', schema: schemaOf(mobileKey) })

	const schemas = resolver()

	await expect(Effect.runPromise(schemas.resolve(mobileKey))).resolves.toEqual({
		reason: 'Iglu Central: unexpected error',
		status: 'unverifiable',
	})

	await expect(Effect.runPromise(schemas.resolve(mobileKey))).resolves.toMatchObject({
		registry: 'Iglu Central',
		status: 'found',
	})

	expect(client.fetchSchema).toHaveBeenCalledTimes(2)
})
