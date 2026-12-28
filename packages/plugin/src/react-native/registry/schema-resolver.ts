import type { IgluKey } from '../validation/parts'
import { formatIgluUri } from '../validation/parts'
import type { JsonObject } from '../validation/run-validator'

import type { Answer, RegistryClient } from './registry-client'
import type { Registry, RegistryList } from './registry-list'

export type Resolution =
	| { reason: string; status: 'not-checked' }
	| { reason: string; status: 'not-found' }
	| { reason: string; status: 'unverifiable' }
	| { registry: string; schema: JsonObject; status: 'found'; validatedWith?: string }
	| { status: 'abandoned' }

export interface SchemaSource {
	resolve: (key: IgluKey) => Promise<Resolution>
}

export interface SchemaResolver extends SchemaSource {
	reset: (options: { bypassCache: boolean }) => void
}

interface Deps {
	client: RegistryClient
	list: RegistryList
}

// Everything a reset throws away: answers of an old generation are never read again.
interface Generation {
	bypassCache: boolean
	// Keyed by registry URL and Iglu URI; holds schemas and 404s only.
	cache: Map<string, Answer>
	controller: AbortController
	inflight: Map<string, Promise<Answer>>
}

type Lookup =
	| { kind: 'failed'; reason: string }
	| { kind: 'found'; schema: JsonObject; validatedWith?: string }
	| { kind: 'missing' }

const SNOWPLOW_VENDOR = 'com.snowplowanalytics'

const VERSION = /^([1-9]\d*)-(0|[1-9]\d*)-(0|[1-9]\d*)$/u

const isSnowplowVendor = (vendor: string) => vendor === SNOWPLOW_VENDOR || vendor.startsWith(`${SNOWPLOW_VENDOR}.`)

const parseVersion = (value: unknown): IgluKey['version'] | null => {
	const match = typeof value === 'string' ? VERSION.exec(value) : null

	if (match === null) {
		return null
	}

	const [, model = '', revision = '', addition = ''] = match

	return [Number(model), Number(revision), Number(addition)]
}

const isGreater = (version: IgluKey['version'], than: IgluKey['version']) =>
	(version.map((part, index) => part - (than[index] ?? 0)).find((difference) => difference !== 0) ?? 0) > 0

const createGeneration = (bypassCache: boolean): Generation => ({
	bypassCache,
	cache: new Map(),
	controller: new AbortController(),
	inflight: new Map(),
})

const ask = async (deps: Deps, generation: Generation, registry: Registry, key: IgluKey): Promise<Answer> => {
	const { signal } = generation.controller
	// Wrapped so that a client throwing synchronously still ends as an answer.
	const answer = await Promise.resolve()
		.then(() => deps.client.fetchSchema(registry, key, { bypassCache: generation.bypassCache, signal }))
		.catch((): Answer => ({ kind: 'failed', reason: 'unexpected error' }))

	// After a reset the key may have changed, and the warning is about the key in use.
	if (answer.kind === 'failed' && answer.redirected === true && !signal.aborted) {
		deps.list.markRedirected(registry.url)
	}

	return answer
}

const fetchOnce = (deps: Deps, generation: Generation, registry: Registry, key: IgluKey): Promise<Answer> => {
	const id = `${registry.url} ${formatIgluUri(key)}`
	const known = generation.cache.get(id) ?? generation.inflight.get(id)

	if (known !== undefined) {
		return Promise.resolve(known)
	}

	const request = ask(deps, generation, registry, key)
		.then((answer) => {
			if (answer.kind !== 'failed') {
				generation.cache.set(id, answer)
			}

			return answer
		})
		.finally(() => {
			generation.inflight.delete(id)
		})

	generation.inflight.set(id, request)

	return request
}

const lookup = async (deps: Deps, generation: Generation, registry: Registry, key: IgluKey): Promise<Lookup> => {
	const answer = await fetchOnce(deps, generation, registry, key)

	if (answer.kind !== 'schema') {
		return answer
	}

	const superseding = answer.schema.$supersededBy

	if (superseding === undefined) {
		return { kind: 'found', schema: answer.schema }
	}

	const version = parseVersion(superseding)

	if (typeof superseding !== 'string') {
		return { kind: 'failed', reason: 'superseded by a value that is not a version' }
	}

	if (version === null || !isGreater(version, key.version)) {
		// The value comes from the registry, so a long one is cut before it reaches the panel.
		return { kind: 'failed', reason: `superseded by an invalid version "${superseding.slice(0, 40)}"` }
	}

	const newer = await fetchOnce(deps, generation, registry, { ...key, version })
	const validatedWith = version.join('-')

	if (newer.kind === 'missing') {
		return { kind: 'failed', reason: `superseded by ${validatedWith}, which this registry does not have` }
	}

	if (newer.kind === 'failed') {
		return { kind: 'failed', reason: `superseded by ${validatedWith}: ${newer.reason}` }
	}

	// Only one hop is followed, as Enrich does, so a further $supersededBy is left alone.
	return { kind: 'found', schema: newer.schema, validatedWith }
}

const notFoundReason = (registries: Registry[], onlyCentral: boolean) => {
	if (onlyCentral) {
		return 'Not in Iglu Central: check the name and version'
	}

	return registries.some((registry) => registry.key !== null)
		? 'Not found, or not readable with this key'
		: 'Not found, or private (no key set)'
}

const resolveWith = (deps: Deps, generation: Generation, key: IgluKey): Promise<Resolution> => {
	const registries = deps.list.all()
	const onlyCentral = registries.every((registry) => registry.source === 'central')

	// Private vendor names must never reach a public server.
	if (onlyCentral && !isSnowplowVendor(key.vendor)) {
		return Promise.resolve({ reason: 'No registry configured for this schema', status: 'not-checked' })
	}

	const search = async (remaining: Registry[], failures: string[]): Promise<Resolution> => {
		const [registry, ...rest] = remaining

		if (registry === undefined) {
			return failures.length > 0
				? { reason: failures.join('; '), status: 'unverifiable' }
				: { reason: notFoundReason(registries, onlyCentral), status: 'not-found' }
		}

		const result = await lookup(deps, generation, registry, key)

		if (generation.controller.signal.aborted) {
			return { status: 'abandoned' }
		}

		if (result.kind === 'found') {
			const { schema, validatedWith } = result

			return validatedWith === undefined
				? { registry: registry.name, schema, status: 'found' }
				: { registry: registry.name, schema, status: 'found', validatedWith }
		}

		return search(rest, result.kind === 'failed' ? [...failures, `${registry.name}: ${result.reason}`] : failures)
	}

	return search(registries, [])
}

export const createSchemaResolver = (deps: Deps): SchemaResolver => {
	// A Map holds the one replaceable generation, because state cannot use let.
	const state = new Map<'current', Generation>([['current', createGeneration(false)]])
	const current = () => state.get('current') ?? createGeneration(false)

	return {
		reset: ({ bypassCache }) => {
			current().controller.abort()
			state.set('current', createGeneration(bypassCache))
		},
		resolve: (key) => resolveWith(deps, current(), key),
	}
}
