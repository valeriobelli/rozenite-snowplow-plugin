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

it('names a superseding value that is not a string without quoting it', async () => {
	list.addConfig([{ name: 'Acme', url: ACME }])
	answer(ACME, acmeKey, { kind: 'schema', schema: schemaOf(acmeKey, { $supersededBy: { version: '1-0-1' } }) })

	await expect(resolver().resolve(acmeKey)).resolves.toEqual({
		reason: 'Acme: superseded by a value that is not a version',
		status: 'unverifiable',
	})
})

it('cuts a long superseding value to 40 characters', async () => {
	list.addConfig([{ name: 'Acme', url: ACME }])
	answer(ACME, acmeKey, { kind: 'schema', schema: schemaOf(acmeKey, { $supersededBy: 'v'.repeat(100) }) })

	await expect(resolver().resolve(acmeKey)).resolves.toEqual({
		reason: `Acme: superseded by an invalid version "${'v'.repeat(40)}"`,
		status: 'unverifiable',
	})
})

it('abandons a reset during the $supersededBy follow-up and asks again next time', async () => {
	const newer: IgluKey = { ...mobileKey, version: [1, 0, 1] }
	const pending = Promise.withResolvers<Answer>()

	answer(IGLU_CENTRAL_URL, mobileKey, { kind: 'schema', schema: schemaOf(mobileKey, { $supersededBy: '1-0-1' }) })
	answer(IGLU_CENTRAL_URL, newer, { kind: 'schema', schema: schemaOf(newer) })
	client.fetchSchema.mockImplementationOnce((registry, key, { signal }) => {
		calls.push({ registry, signal, uri: formatIgluUri(key) })

		return Promise.resolve({ kind: 'schema', schema: schemaOf(mobileKey, { $supersededBy: '1-0-1' }) })
	})
	client.fetchSchema.mockImplementationOnce(() => pending.promise)

	const schemas = resolver()
	const first = schemas.resolve(mobileKey)

	await vi.waitFor(() => expect(client.fetchSchema).toHaveBeenCalledTimes(2))
	schemas.reset({ bypassCache: false })
	pending.resolve({ kind: 'schema', schema: schemaOf(newer) })
	await expect(first).resolves.toEqual({ status: 'abandoned' })

	await expect(schemas.resolve(mobileKey)).resolves.toMatchObject({ status: 'found', validatedWith: '1-0-1' })
	expect(client.fetchSchema).toHaveBeenCalledTimes(4)
})
