import * as Cache from 'effect/Cache'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Exit from 'effect/Exit'

import type { IgluKey } from '../validation/parts'
import type { JsonObject } from '../validation/run-validator'

import type { Answer, RegistryClient } from './client'
import type { Registry, RegistryList } from './list'

export type Resolution =
	| { reason: string; status: 'not-checked' }
	| { reason: string; status: 'not-found' }
	| { reason: string; status: 'unverifiable' }
	| { registry: string; schema: JsonObject; status: 'found'; validatedWith?: string }

export interface SchemaSource {
	resolve: (key: IgluKey) => Effect.Effect<Resolution>
}

export interface SchemaResolver extends SchemaSource {
	reset: (options: { bypassCache: boolean }) => void
}

interface Deps {
	client: RegistryClient
	list: RegistryList
}

interface AnswerRequest {
	key: IgluKey
	registry: Registry
}

type Answers = Cache.Cache<AnswerRequest, Answer>

type Lookup =
	| { kind: 'failed'; reason: string }
	| { kind: 'found'; schema: JsonObject; validatedWith?: string }
	| { kind: 'missing' }

const SNOWPLOW_VENDOR = 'com.snowplowanalytics'

const QUOTED_VALUE_MAX = 40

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

const ask =
	(deps: Deps, bypassCache: boolean) =>
	({ key, registry }: AnswerRequest): Effect.Effect<Answer> =>
		Effect.suspend(() => deps.client.fetchSchema(registry, key, { bypassCache })).pipe(
			Effect.catchCause(() => Effect.succeed<Answer>({ kind: 'failed', reason: 'unexpected error' })),
			Effect.tap((answer) =>
				Effect.sync(() => {
					if (answer.kind !== 'failed' || answer.redirected !== true) {
						return
					}

					deps.list.markRedirected(registry.url)
				})
			)
		)

const keepUnlessFailed = (exit: Exit.Exit<Answer>) =>
	Exit.isSuccess(exit) && exit.value.kind !== 'failed' ? Duration.infinity : Duration.zero

const createAnswers = (deps: Deps, bypassCache: boolean): Answers =>
	Effect.runSync(
		Cache.makeWith(ask(deps, bypassCache), { capacity: Number.POSITIVE_INFINITY, timeToLive: keepUnlessFailed })
	)

const newerLookup = (newer: Answer, validatedWith: string): Lookup => {
	if (newer.kind === 'missing') {
		return { kind: 'failed', reason: `superseded by ${validatedWith}, which this registry does not have` }
	}

	if (newer.kind === 'failed') {
		return { kind: 'failed', reason: `superseded by ${validatedWith}: ${newer.reason}` }
	}

	return { kind: 'found', schema: newer.schema, validatedWith }
}

const followSuperseding = (answers: Answers, registry: Registry, key: IgluKey, superseding: unknown) => {
	const version = parseVersion(superseding)

	if (typeof superseding !== 'string') {
		return Effect.succeed<Lookup>({ kind: 'failed', reason: 'superseded by a value that is not a version' })
	}

	if (version === null || !isGreater(version, key.version)) {
		return Effect.succeed<Lookup>({
			kind: 'failed',
			reason: `superseded by an invalid version "${superseding.slice(0, QUOTED_VALUE_MAX)}"`,
		})
	}

	return Effect.map(Cache.get(answers, { key: { ...key, version }, registry }), (newer) =>
		newerLookup(newer, version.join('-'))
	)
}

const lookup = (answers: Answers, registry: Registry, key: IgluKey): Effect.Effect<Lookup> =>
	Effect.flatMap(Cache.get(answers, { key, registry }), (answer) => {
		if (answer.kind !== 'schema') {
			return Effect.succeed(answer)
		}

		const superseding = answer.schema.$supersededBy

		return superseding === undefined
			? Effect.succeed<Lookup>({ kind: 'found', schema: answer.schema })
			: followSuperseding(answers, registry, key, superseding)
	})

const notFoundReason = (registries: Registry[], onlyCentral: boolean) => {
	if (onlyCentral) {
		return 'Not in Iglu Central: check the name and version'
	}

	return registries.some((registry) => registry.key !== null)
		? 'Not found, or not readable with this key'
		: 'Not found, or private (no key set)'
}

const foundIn = (registry: Registry, { schema, validatedWith }: Extract<Lookup, { kind: 'found' }>): Resolution =>
	validatedWith === undefined
		? { registry: registry.name, schema, status: 'found' }
		: { registry: registry.name, schema, status: 'found', validatedWith }

const resolveWith = (deps: Deps, answers: Answers, key: IgluKey): Effect.Effect<Resolution> => {
	const registries = deps.list.all()
	const onlyCentral = registries.every((registry) => registry.source === 'central')

	if (onlyCentral && !isSnowplowVendor(key.vendor)) {
		return Effect.succeed({ reason: 'No registry configured for this schema', status: 'not-checked' })
	}

	const search = (remaining: Registry[], failures: string[]): Effect.Effect<Resolution> => {
		const [registry, ...rest] = remaining

		if (registry === undefined) {
			return Effect.succeed(
				failures.length > 0
					? { reason: failures.join('; '), status: 'unverifiable' }
					: { reason: notFoundReason(registries, onlyCentral), status: 'not-found' }
			)
		}

		return Effect.flatMap(lookup(answers, registry, key), (result) =>
			result.kind === 'found'
				? Effect.succeed(foundIn(registry, result))
				: search(rest, result.kind === 'failed' ? [...failures, `${registry.name}: ${result.reason}`] : failures)
		)
	}

	return search(registries, [])
}

export const createSchemaResolver = (deps: Deps): SchemaResolver => {
	const state = new Map<'current', Answers>([['current', createAnswers(deps, false)]])
	const current = () => state.get('current') ?? createAnswers(deps, false)

	return {
		reset: ({ bypassCache }) => {
			state.set('current', createAnswers(deps, bypassCache))
		},
		resolve: (key) => Effect.suspend(() => resolveWith(deps, current(), key)),
	}
}
