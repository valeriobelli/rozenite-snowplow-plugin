import { vi } from 'vitest'

import type { Answer, RegistryClient } from '../react-native/registry/client'
import type { Registry, RegistryList } from '../react-native/registry/list'
import { createRegistryList } from '../react-native/registry/list'
import type { SchemaResolver } from '../react-native/registry/schema-resolver'
import { createSchemaResolver } from '../react-native/registry/schema-resolver'
import type { IgluKey } from '../react-native/validation/parts'
import { formatIgluUri } from '../react-native/validation/parts'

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
