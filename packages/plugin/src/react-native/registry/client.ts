import * as Schema from 'effect/Schema'

import type { IgluKey } from '../validation/parts'
import type { JsonObject } from '../validation/run-validator'

import type { Registry } from './list'

export const REDIRECTED_WITH_KEY = 'redirected to another host: the key may have been sent there'

export type Answer =
	| { kind: 'failed'; reason: string; redirected?: true }
	| { kind: 'missing' }
	| { kind: 'schema'; schema: JsonObject }

export type TestResult =
	| { kind: 'failed'; reason: string; redirected?: true }
	| { kind: 'ok' }
	| { kind: 'rejected' }
	| { kind: 'untestable' }

interface FetchOptions {
	bypassCache: boolean
	signal: AbortSignal
}

export interface RegistryClient {
	fetchSchema: (registry: Registry, key: IgluKey, options: FetchOptions) => Promise<Answer>
	test: (registry: Registry) => Promise<TestResult>
}

type Failure = Extract<Answer, { kind: 'failed' }>

type Reply = { kind: 'body'; text: string } | { kind: 'status'; status: number } | Failure

interface SendOptions {
	bypassCache: boolean
	signal?: AbortSignal
}

const TIMEOUT_MS = 5000

const isSelfDescribing = Schema.is(
	Schema.Struct({
		self: Schema.Struct({ format: Schema.String, name: Schema.String, vendor: Schema.String, version: Schema.String }),
	})
)

const ServerMeta = Schema.Struct({ authInfo: Schema.Struct({ schema: Schema.NullOr(Schema.String) }) })

const isServerMeta = Schema.is(ServerMeta)

const ORIGIN = /^[a-z][\d+.a-z-]*:\/\/[^/?#]*/iu

const USER_INFO = /\/\/[^@/]*@/u

const DEFAULT_PORT = /^(https:\/\/.*):443$|^(http:\/\/.*):80$/u

const originOf = (url: string) => {
	const [origin = ''] = ORIGIN.exec(url.trim()) ?? []

	return origin.toLowerCase().replace(USER_INFO, '//').replace(DEFAULT_PORT, '$1$2')
}

const reportsFinalUrl = (response: Response) => response.url !== ''

const keyMayHaveLeaked = (registry: Registry, response: Response) =>
	registry.key !== null && reportsFinalUrl(response) && originOf(response.url) !== originOf(registry.url)

const failed = (reason: string): Failure => ({ kind: 'failed', reason })

const isAbortedNow = (signal?: AbortSignal) => signal?.aborted === true

const requestInit = (registry: Registry, options: SendOptions, signal: AbortSignal): RequestInit => ({
	...(options.bypassCache ? { cache: 'no-store' as const } : {}),
	headers: registry.key === null ? {} : { apikey: registry.key },
	signal,
})

const replyOf = async (registry: Registry, response: Response): Promise<Reply> => {
	if (keyMayHaveLeaked(registry, response)) {
		return { kind: 'failed', reason: REDIRECTED_WITH_KEY, redirected: true }
	}

	if (!response.ok) {
		return { kind: 'status', status: response.status }
	}

	return { kind: 'body', text: await response.text() }
}

const failureReason = (callerSignal: AbortSignal | undefined, ownSignal: AbortSignal) => {
	if (isAbortedNow(callerSignal)) {
		return 'cancelled'
	}

	return ownSignal.aborted ? 'timed out after 5 seconds' : 'network error'
}

const send = async (
	fetchImpl: typeof fetch,
	registry: Registry,
	path: string,
	options: SendOptions
): Promise<Reply> => {
	if (isAbortedNow(options.signal)) {
		return failed('cancelled')
	}

	const controller = new AbortController()

	const cancel = () => {
		controller.abort()
	}

	const timer = setTimeout(cancel, TIMEOUT_MS)

	options.signal?.addEventListener('abort', cancel)

	try {
		const response = await fetchImpl(`${registry.url}${path}`, requestInit(registry, options, controller.signal))

		return await replyOf(registry, response)
	} catch {
		return failed(failureReason(options.signal, controller.signal))
	} finally {
		clearTimeout(timer)
		options.signal?.removeEventListener('abort', cancel)
	}
}

const parseJson = (text: string): { ok: false } | { ok: true; value: unknown } => {
	try {
		const value: unknown = JSON.parse(text)

		return { ok: true, value }
	} catch {
		return { ok: false }
	}
}

const readSchema = (text: string, key: IgluKey): Answer => {
	const json = parseJson(text)

	if (!json.ok) {
		return failed('the answer is not JSON')
	}

	const schema = json.value

	if (!isSelfDescribing(schema)) {
		return failed('the answer is not a self-describing schema')
	}

	const { format, name, vendor, version } = schema.self

	const matches =
		vendor === key.vendor && name === key.name && format === key.format && version === key.version.join('-')

	if (!matches) {
		return failed('the schema does not declare the requested vendor, name, format and version')
	}

	return { kind: 'schema', schema }
}

const fetchSchemaWith = async (
	fetchImpl: typeof fetch,
	registry: Registry,
	key: IgluKey,
	options: FetchOptions
): Promise<Answer> => {
	const path = `/schemas/${key.vendor}/${key.name}/${key.format}/${key.version.join('-')}`
	const reply = await send(fetchImpl, registry, path, options)

	if (reply.kind === 'failed') {
		return reply
	}

	if (reply.kind === 'status') {
		return reply.status === 404 ? { kind: 'missing' } : failed(`HTTP ${reply.status}`)
	}

	return readSchema(reply.text, key)
}

const grantsSchemaRead = (meta: typeof ServerMeta.Type) => meta.authInfo.schema !== null

const readServerMeta = (text: string): TestResult => {
	const json = parseJson(text)

	if (!json.ok || !isServerMeta(json.value)) {
		return { kind: 'untestable' }
	}

	return grantsSchemaRead(json.value) ? { kind: 'ok' } : { kind: 'rejected' }
}

const testWith = async (fetchImpl: typeof fetch, registry: Registry): Promise<TestResult> => {
	const reply = await send(fetchImpl, registry, '/meta/server', { bypassCache: true })

	if (reply.kind === 'failed') {
		return reply
	}

	if (reply.kind === 'body') {
		return readServerMeta(reply.text)
	}

	if (reply.status === 404) {
		return { kind: 'untestable' }
	}

	if (reply.status === 401 || reply.status === 403) {
		return { kind: 'rejected' }
	}

	return failed(`HTTP ${reply.status}`)
}

export const createRegistryClient = (fetchImpl: typeof fetch): RegistryClient => ({
	fetchSchema: (registry, key, options) => fetchSchemaWith(fetchImpl, registry, key, options),
	test: (registry) => testWith(fetchImpl, registry),
})
