import { UNSTRUCT_EVENT_SCHEMA } from '../react-native/payload-fields'

export const ACME = 'https://acme.test/api'

export const SECRET = 'secret-key'

interface Served {
	key: null | string
	schema: Record<string, unknown>
}

interface Request {
	cache: RequestCache | undefined
	key: null | string
	url: string
}

export interface FakeRegistry {
	// Requests that have been answered.
	answered: () => number
	fetch: typeof fetch
	// Holds the next request for url until the returned function is called.
	hold: (url: string) => () => void
	requests: () => Request[]
	serve: (name: string, properties: Record<string, unknown>, key?: null | string) => void
}

export const schemaUrl = (name: string) => `${ACME}/schemas/com.acme/${name}/jsonschema/1-0-0`

export const selfDescribing = (eid: string, name: string, data: unknown): Record<string, unknown> => ({
	e: 'ue',
	eid,
	ue_pr: JSON.stringify({
		data: { data, schema: `iglu:com.acme/${name}/jsonschema/1-0-0` },
		schema: UNSTRUCT_EVENT_SCHEMA,
	}),
})

const schemaOf = (name: string, properties: Record<string, unknown>) => ({
	properties,
	self: { format: 'jsonschema', name, vendor: 'com.acme', version: '1-0-0' },
	type: 'object',
})

const answer = (entry: Served | undefined, key: null | string) => {
	if (entry === undefined || (entry.key !== null && entry.key !== key)) {
		return new Response('not found', { status: 404 })
	}

	return new Response(JSON.stringify(entry.schema), { status: 200 })
}

export const createFakeRegistry = (): FakeRegistry => {
	const served = new Map<string, Served>()
	const log = new Map<number, Request>()
	const gates = new Map<string, Promise<void>>()
	const answered = new Set<number>()

	const fakeFetch = async (input: globalThis.Request | string | URL, init?: RequestInit) => {
		const url = typeof input === 'string' ? input : 'unsupported'
		const key = new Headers(init?.headers).get('apikey')

		const gate = gates.get(url)
		const id = log.size

		gates.delete(url)
		log.set(id, { cache: init?.cache, key, url })
		await gate
		answered.add(id)

		return answer(served.get(url), key)
	}

	return {
		answered: () => answered.size,
		fetch: fakeFetch,
		hold: (url) => {
			const release = new Map<'release', () => void>()

			gates.set(
				url,
				new Promise((resolve) => {
					release.set('release', resolve)
				})
			)

			return () => {
				release.get('release')?.()
			}
		},
		requests: () => [...log.values()],
		serve: (name, properties, key = null) => {
			served.set(schemaUrl(name), { key, schema: schemaOf(name, properties) })
		},
	}
}
