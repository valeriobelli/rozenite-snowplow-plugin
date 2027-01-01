import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'

import type { TestResult } from '../../shared/protocol'
import type { IgluKey } from '../validation/parts'
import type { JsonObject } from '../validation/run-validator'

import type { Registry } from './list'

export const REDIRECTED_WITH_KEY = 'redirected to another host: the key may have been sent there'

export type Answer =
	| { kind: 'failed'; reason: string; redirected?: true }
	| { kind: 'missing' }
	| { kind: 'schema'; schema: JsonObject }

interface FetchOptions {
	bypassCache: boolean
}

export interface RegistryClient {
	fetchSchema: (registry: Registry, key: IgluKey, options: FetchOptions) => Effect.Effect<Answer>
	test: (registry: Registry) => Effect.Effect<TestResult>
}

type Failure = Extract<Answer, { kind: 'failed' }>

type Reply = { kind: 'body'; text: string } | { kind: 'status'; status: number } | Failure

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

const requestInit = (registry: Registry, options: FetchOptions, signal: AbortSignal): RequestInit => ({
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

const send = (fetchImpl: typeof fetch, registry: Registry, path: string, options: FetchOptions): Effect.Effect<Reply> =>
	Effect.tryPromise(async (signal) =>
		replyOf(registry, await fetchImpl(`${registry.url}${path}`, requestInit(registry, options, signal)))
	).pipe(
		Effect.orElseSucceed(() => failed('network error')),
		Effect.timeoutOrElse({ duration: TIMEOUT_MS, orElse: () => Effect.succeed(failed('timed out after 5 seconds')) })
	)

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

const answerOf = (reply: Reply, key: IgluKey): Answer => {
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

const testResultOf = (reply: Reply): TestResult => {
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
	fetchSchema: (registry, key, options) =>
		Effect.map(
			send(fetchImpl, registry, `/schemas/${key.vendor}/${key.name}/${key.format}/${key.version.join('-')}`, options),
			(reply) => answerOf(reply, key)
		),
	test: (registry) => Effect.map(send(fetchImpl, registry, '/meta/server', { bypassCache: true }), testResultOf),
})
