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
import type { IgluKey } from '../validation/parts'
import { formatIgluUri } from '../validation/parts'

import type { Answer } from './client'

it('follows $supersededBy only one hop, as Enrich does, on the same registry', async () => {
	const { answer, calls, list, resolver } = createResolverHarness()

	const newer: IgluKey = { ...acmeKey, version: [1, 0, 1] }

	list.addConfig([
		{ name: 'Acme', url: ACME },
		{ name: 'Backup', url: BACKUP },
	])

	answer(ACME, acmeKey, { kind: 'schema', schema: schemaOf(acmeKey, { $supersededBy: '1-0-1' }) })
	answer(ACME, newer, { kind: 'schema', schema: schemaOf(newer, { $supersededBy: '1-0-2' }) })
	answer(BACKUP, newer, { kind: 'schema', schema: schemaOf(newer, { backup: true }) })

	await expect(Effect.runPromise(resolver().resolve(acmeKey))).resolves.toEqual({
		registry: 'Acme',
		schema: schemaOf(newer, { $supersededBy: '1-0-2' }),
		status: 'found',
		validatedWith: '1-0-1',
	})

	expect(calls().map(({ registry, uri }) => `${registry.url} ${uri}`)).toEqual([
		`${ACME} ${formatIgluUri(acmeKey)}`,
		`${ACME} ${formatIgluUri(newer)}`,
	])
})

it('fails the registry when the superseding version is missing there', async () => {
	const { answer, list, resolver } = createResolverHarness()

	list.addConfig([{ name: 'Acme', url: ACME }])
	answer(ACME, acmeKey, { kind: 'schema', schema: schemaOf(acmeKey, { $supersededBy: '1-0-1' }) })

	await expect(Effect.runPromise(resolver().resolve(acmeKey))).resolves.toMatchObject({ status: 'unverifiable' })
})

it.each(['1-0-0', '0-9', 'x'])('fails the registry when the superseding version is %s', async (version) => {
	const { answer, calls, list, resolver } = createResolverHarness()

	list.addConfig([{ name: 'Acme', url: ACME }])
	answer(ACME, acmeKey, { kind: 'schema', schema: schemaOf(acmeKey, { $supersededBy: version }) })

	await expect(Effect.runPromise(resolver().resolve(acmeKey))).resolves.toEqual({
		reason: `Acme: superseded by an invalid version "${version}"`,
		status: 'unverifiable',
	})

	expect(calls()).toHaveLength(2)
})

it('names a superseding value that is not a string without quoting it', async () => {
	const { answer, list, resolver } = createResolverHarness()

	list.addConfig([{ name: 'Acme', url: ACME }])
	answer(ACME, acmeKey, { kind: 'schema', schema: schemaOf(acmeKey, { $supersededBy: { version: '1-0-1' } }) })

	await expect(Effect.runPromise(resolver().resolve(acmeKey))).resolves.toEqual({
		reason: 'Acme: superseded by a value that is not a version',
		status: 'unverifiable',
	})
})

it('cuts a long superseding value from the registry to 40 characters before it reaches the panel', async () => {
	const { answer, list, resolver } = createResolverHarness()

	list.addConfig([{ name: 'Acme', url: ACME }])
	answer(ACME, acmeKey, { kind: 'schema', schema: schemaOf(acmeKey, { $supersededBy: 'v'.repeat(100) }) })

	await expect(Effect.runPromise(resolver().resolve(acmeKey))).resolves.toEqual({
		reason: `Acme: superseded by an invalid version "${'v'.repeat(40)}"`,
		status: 'unverifiable',
	})
})

it('stops at a $supersededBy follow-up interrupted on reset, and asks again next time', async () => {
	const { answer, client, record, resolver } = createResolverHarness()

	const newer: IgluKey = { ...mobileKey, version: [1, 0, 1] }
	const pending = Promise.withResolvers<Answer>()

	answer(IGLU_CENTRAL_URL, mobileKey, { kind: 'schema', schema: schemaOf(mobileKey, { $supersededBy: '1-0-1' }) })
	answer(IGLU_CENTRAL_URL, newer, { kind: 'schema', schema: schemaOf(newer) })

	client.fetchSchema.mockImplementationOnce((registry, key) => {
		record({ registry, uri: formatIgluUri(key) })

		return Effect.succeed({ kind: 'schema', schema: schemaOf(mobileKey, { $supersededBy: '1-0-1' }) })
	})

	client.fetchSchema.mockImplementationOnce(() => Effect.promise(() => pending.promise))

	const schemas = resolver()
	const check = Effect.runFork(schemas.resolve(mobileKey))

	await vi.waitFor(() => expect(client.fetchSchema).toHaveBeenCalledTimes(2))
	schemas.reset({ bypassCache: false })
	await Effect.runPromise(Fiber.interrupt(check))
	pending.resolve({ kind: 'schema', schema: schemaOf(newer) })

	await expect(Effect.runPromise(schemas.resolve(mobileKey))).resolves.toMatchObject({
		status: 'found',
		validatedWith: '1-0-1',
	})

	expect(client.fetchSchema).toHaveBeenCalledTimes(4)
})
