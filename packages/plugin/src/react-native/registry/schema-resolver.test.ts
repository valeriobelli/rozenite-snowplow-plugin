import { beforeEach, expect, it, vi } from 'vitest'

import { IGLU_CENTRAL_URL } from '../../shared/constants'
import type { IgluKey } from '../validation/parts'
import { formatIgluUri } from '../validation/parts'

import type { Answer, RegistryClient } from './registry-client'
import type { Registry, RegistryList } from './registry-list'
import { createRegistryList } from './registry-list'
import { createSchemaResolver } from './schema-resolver'

const ACME = 'https://acme.test/api'
const BACKUP = 'https://backup.test/api'

const acmeKey: IgluKey = { format: 'jsonschema', name: 'button_click', vendor: 'com.acme', version: [1, 0, 0] }
const mobileKey: IgluKey = {
	format: 'jsonschema',
	name: 'screen_view',
	vendor: 'com.snowplowanalytics.mobile',
	version: [1, 0, 0],
}

const schemaOf = (key: IgluKey, extra: Record<string, unknown> = {}) => ({
	self: { format: key.format, name: key.name, vendor: key.vendor, version: key.version.join('-') },
	...extra,
})

interface Call {
	registry: Registry
	signal: AbortSignal
	uri: string
}

let list: RegistryList
let answers: Map<string, Answer>
let calls: Call[]
let client: RegistryClient & { fetchSchema: ReturnType<typeof vi.fn<RegistryClient['fetchSchema']>> }

// Answers keyed by `${registry url} ${iglu uri}`; anything unlisted is missing.
const answer = (url: string, key: IgluKey, value: Answer) => answers.set(`${url} ${formatIgluUri(key)}`, value)

beforeEach(() => {
	list = createRegistryList()
	answers = new Map()
	calls = []
	client = {
		fetchSchema: vi.fn<RegistryClient['fetchSchema']>((registry, key, { signal }) => {
			const uri = formatIgluUri(key)

			calls.push({ registry, signal, uri })

			return Promise.resolve(answers.get(`${registry.url} ${uri}`) ?? { kind: 'missing' })
		}),
		test: vi.fn<RegistryClient['test']>(),
	}
})

const resolver = () => createSchemaResolver({ client, list })

it('returns the first registry that has the schema, with its name', async () => {
	list.addConfig([
		{ name: 'Acme', url: ACME },
		{ name: 'Backup', url: BACKUP },
	])
	answer(ACME, acmeKey, { kind: 'failed', reason: 'HTTP 500' })
	answer(BACKUP, acmeKey, { kind: 'schema', schema: schemaOf(acmeKey) })
	answer(IGLU_CENTRAL_URL, acmeKey, { kind: 'schema', schema: schemaOf(acmeKey, { central: true }) })

	await expect(resolver().resolve(acmeKey)).resolves.toEqual({
		registry: 'Backup',
		schema: schemaOf(acmeKey),
		status: 'found',
	})
	expect(calls.map(({ registry }) => registry.url)).toEqual([ACME, BACKUP])
})

it('is unverifiable when one registry failed and none has it', async () => {
	list.addConfig([{ name: 'Acme', url: ACME }])
	answer(ACME, acmeKey, { kind: 'failed', reason: 'HTTP 500' })

	await expect(resolver().resolve(acmeKey)).resolves.toEqual({ reason: 'Acme: HTTP 500', status: 'unverifiable' })
})

it('explains not-found by setup', async () => {
	await expect(resolver().resolve(mobileKey)).resolves.toEqual({
		reason: 'Not in Iglu Central: check the name and version',
		status: 'not-found',
	})
	expect(calls.map(({ registry }) => registry.url)).toEqual([IGLU_CENTRAL_URL])

	calls = []
	await expect(resolver().resolve(acmeKey)).resolves.toEqual({
		reason: 'No registry configured for this schema',
		status: 'not-checked',
	})
	expect(calls).toEqual([])

	list.addConfig([{ name: 'Acme', url: ACME }])
	await expect(resolver().resolve(acmeKey)).resolves.toEqual({
		reason: 'Not found, or private (no key set)',
		status: 'not-found',
	})

	list.setPanelConfig({ keys: { [ACME]: 'secret-key' }, registries: [] })
	await expect(resolver().resolve(acmeKey)).resolves.toEqual({
		reason: 'Not found, or not readable with this key',
		status: 'not-found',
	})
})

it('treats com.snowplowanalyticsfake as a custom vendor', async () => {
	await expect(resolver().resolve({ ...acmeKey, vendor: 'com.snowplowanalyticsfake' })).resolves.toEqual({
		reason: 'No registry configured for this schema',
		status: 'not-checked',
	})
	await expect(resolver().resolve({ ...acmeKey, vendor: 'com.snowplowanalytics' })).resolves.toMatchObject({
		status: 'not-found',
	})
})

it('keeps com.acme not-checked when Iglu Central is down', async () => {
	answer(IGLU_CENTRAL_URL, acmeKey, { kind: 'failed', reason: 'network error' })

	await expect(resolver().resolve(acmeKey)).resolves.toMatchObject({ status: 'not-checked' })
	expect(client.fetchSchema).toHaveBeenCalledTimes(0)
})

it('is unverifiable for a Snowplow vendor when Iglu Central is down', async () => {
	answer(IGLU_CENTRAL_URL, mobileKey, { kind: 'failed', reason: 'network error' })

	await expect(resolver().resolve(mobileKey)).resolves.toEqual({
		reason: 'Iglu Central: network error',
		status: 'unverifiable',
	})
	expect(client.fetchSchema).toHaveBeenCalledTimes(1)
})

it('marks the registry when a keyed request was redirected', async () => {
	const markRedirected = vi.spyOn(list, 'markRedirected')

	list.setPanelConfig({ keys: { [ACME]: 'secret-key' }, registries: [{ name: 'Acme', url: ACME }] })
	answer(ACME, acmeKey, { kind: 'failed', reason: 'redirected', redirected: true })

	await expect(resolver().resolve(acmeKey)).resolves.toMatchObject({ status: 'unverifiable' })
	expect(markRedirected).toHaveBeenCalledWith(ACME)
})

it('caches schemas and 404s, but not failures', async () => {
	list.addConfig([
		{ name: 'Acme', url: ACME },
		{ name: 'Backup', url: BACKUP },
	])
	answer(ACME, acmeKey, { kind: 'failed', reason: 'HTTP 500' })
	answer(BACKUP, mobileKey, { kind: 'schema', schema: schemaOf(mobileKey) })

	const schemas = resolver()

	await schemas.resolve(acmeKey)
	await schemas.resolve(acmeKey)
	await schemas.resolve(mobileKey)
	await schemas.resolve(mobileKey)

	expect(calls.map(({ registry, uri }) => `${registry.url} ${uri}`)).toEqual([
		`${ACME} ${formatIgluUri(acmeKey)}`,
		`${BACKUP} ${formatIgluUri(acmeKey)}`,
		`${IGLU_CENTRAL_URL} ${formatIgluUri(acmeKey)}`,
		`${ACME} ${formatIgluUri(acmeKey)}`,
		`${ACME} ${formatIgluUri(mobileKey)}`,
		`${BACKUP} ${formatIgluUri(mobileKey)}`,
	])
})

const deferred = () => {
	const { promise, resolve } = Promise.withResolvers<Answer>()

	return { promise, settle: resolve }
}

it('shares a request in progress', async () => {
	const pending = deferred()

	client.fetchSchema.mockImplementationOnce(() => pending.promise)

	const schemas = resolver()
	const first = schemas.resolve(mobileKey)
	const second = schemas.resolve(mobileKey)

	pending.settle({ kind: 'schema', schema: schemaOf(mobileKey) })
	await expect(Promise.all([first, second])).resolves.toEqual([
		{ registry: 'Iglu Central', schema: schemaOf(mobileKey), status: 'found' },
		{ registry: 'Iglu Central', schema: schemaOf(mobileKey), status: 'found' },
	])
	expect(client.fetchSchema).toHaveBeenCalledTimes(1)
})

it('abandons requests in progress on reset and does not cache their answers', async () => {
	const pending = deferred()
	const signals: AbortSignal[] = []

	client.fetchSchema.mockImplementationOnce((_registry, _key, { signal }) => {
		signals.push(signal)

		return pending.promise
	})

	const schemas = resolver()
	const first = schemas.resolve(mobileKey)

	schemas.reset({ bypassCache: false })
	expect(signals[0]?.aborted).toBe(true)
	pending.settle({ kind: 'missing' })
	await expect(first).resolves.toEqual({ status: 'abandoned' })

	await schemas.resolve(mobileKey)
	expect(client.fetchSchema).toHaveBeenCalledTimes(2)
})

it('does not mark a registry for a redirect answered after a reset', async () => {
	const pending = deferred()
	const markRedirected = vi.spyOn(list, 'markRedirected')

	list.setPanelConfig({ keys: { [ACME]: 'secret-key' }, registries: [{ name: 'Acme', url: ACME }] })
	client.fetchSchema.mockImplementationOnce(() => pending.promise)

	const schemas = resolver()
	const first = schemas.resolve(acmeKey)

	schemas.reset({ bypassCache: false })
	pending.settle({ kind: 'failed', reason: 'redirected', redirected: true })
	await expect(first).resolves.toEqual({ status: 'abandoned' })
	expect(markRedirected).not.toHaveBeenCalled()
})

it('bypasses the HTTP cache after a reset that asks for it', async () => {
	const schemas = resolver()

	await schemas.resolve(mobileKey)
	schemas.reset({ bypassCache: true })
	await schemas.resolve(mobileKey)
	schemas.reset({ bypassCache: false })
	await schemas.resolve(mobileKey)

	expect(client.fetchSchema.mock.calls.map(([, , { bypassCache }]) => bypassCache)).toEqual([false, true, false])
})

it('follows $supersededBy once, on the same registry', async () => {
	const newer: IgluKey = { ...acmeKey, version: [1, 0, 1] }

	list.addConfig([
		{ name: 'Acme', url: ACME },
		{ name: 'Backup', url: BACKUP },
	])
	answer(ACME, acmeKey, { kind: 'schema', schema: schemaOf(acmeKey, { $supersededBy: '1-0-1' }) })
	answer(ACME, newer, { kind: 'schema', schema: schemaOf(newer, { $supersededBy: '1-0-2' }) })
	answer(BACKUP, newer, { kind: 'schema', schema: schemaOf(newer, { backup: true }) })

	await expect(resolver().resolve(acmeKey)).resolves.toEqual({
		registry: 'Acme',
		schema: schemaOf(newer, { $supersededBy: '1-0-2' }),
		status: 'found',
		validatedWith: '1-0-1',
	})
	expect(calls.map(({ registry, uri }) => `${registry.url} ${uri}`)).toEqual([
		`${ACME} ${formatIgluUri(acmeKey)}`,
		`${ACME} ${formatIgluUri(newer)}`,
	])
})

it('fails the registry when the superseding version is missing there', async () => {
	list.addConfig([{ name: 'Acme', url: ACME }])
	answer(ACME, acmeKey, { kind: 'schema', schema: schemaOf(acmeKey, { $supersededBy: '1-0-1' }) })

	await expect(resolver().resolve(acmeKey)).resolves.toMatchObject({ status: 'unverifiable' })
})

it.each(['1-0-0', '0-9', 'x'])('fails the registry when the superseding version is %s', async (version) => {
	list.addConfig([{ name: 'Acme', url: ACME }])
	answer(ACME, acmeKey, { kind: 'schema', schema: schemaOf(acmeKey, { $supersededBy: version }) })

	await expect(resolver().resolve(acmeKey)).resolves.toEqual({
		reason: `Acme: superseded by an invalid version "${version}"`,
		status: 'unverifiable',
	})
	expect(calls).toHaveLength(2)
})

it('treats a client that rejects as a failed registry', async () => {
	client.fetchSchema.mockRejectedValueOnce(new Error('boom'))

	await expect(resolver().resolve(mobileKey)).resolves.toEqual({
		reason: 'Iglu Central: unexpected error',
		status: 'unverifiable',
	})
})
