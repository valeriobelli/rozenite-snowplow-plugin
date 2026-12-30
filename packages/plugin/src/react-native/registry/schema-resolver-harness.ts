import { vi } from 'vitest'

import type { IgluKey } from '../validation/parts'
import { formatIgluUri } from '../validation/parts'

import type { Answer, RegistryClient } from './client'
import type { Registry, RegistryList } from './list'
import { createRegistryList } from './list'
import type { SchemaResolver } from './schema-resolver'
import { createSchemaResolver } from './schema-resolver'

export const ACME = 'https://acme.test/api'

export const BACKUP = 'https://backup.test/api'

export const acmeKey: IgluKey = { format: 'jsonschema', name: 'button_click', vendor: 'com.acme', version: [1, 0, 0] }

export const mobileKey: IgluKey = {
	format: 'jsonschema',
	name: 'screen_view',
	vendor: 'com.snowplowanalytics.mobile',
	version: [1, 0, 0],
}

export const schemaOf = (key: IgluKey, extra: Record<string, unknown> = {}) => ({
	self: { format: key.format, name: key.name, vendor: key.vendor, version: key.version.join('-') },
	...extra,
})

export interface Call {
	registry: Registry
	signal: AbortSignal
	uri: string
}

export interface ResolverHarness {
	answer: (url: string, key: IgluKey, value: Answer) => void
	calls: () => Call[]
	client: RegistryClient & { fetchSchema: ReturnType<typeof vi.fn<RegistryClient['fetchSchema']>> }
	forgetCalls: () => void
	list: RegistryList
	record: (call: Call) => void
	resolver: () => SchemaResolver
}

export const createResolverHarness = (): ResolverHarness => {
	const list = createRegistryList()
	const answers = new Map<string, Answer>()
	const calls = new Map<number, Call>()

	const record = (call: Call) => {
		calls.set(calls.size, call)
	}

	const client = {
		fetchSchema: vi.fn<RegistryClient['fetchSchema']>((registry, key, { signal }) => {
			const uri = formatIgluUri(key)

			record({ registry, signal, uri })

			return Promise.resolve(answers.get(`${registry.url} ${uri}`) ?? { kind: 'missing' })
		}),
		test: vi.fn<RegistryClient['test']>(),
	}

	return {
		answer: (url, key, value) => {
			answers.set(`${url} ${formatIgluUri(key)}`, value)
		},
		calls: () => [...calls.values()],
		client,
		forgetCalls: () => {
			calls.clear()
		},
		list,
		record,
		resolver: () => createSchemaResolver({ client, list }),
	}
}
