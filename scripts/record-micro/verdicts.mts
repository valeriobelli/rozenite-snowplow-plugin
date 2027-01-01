import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'

export const goodEvents = Schema.Array(
	Schema.Struct({ event: Schema.Struct({ app_id: Schema.optionalKey(Schema.String) }) })
)

export const badEvents = Schema.Array(
	Schema.Struct({
		errors: Schema.optionalKey(Schema.Array(Schema.Unknown)),
		rawEvent: Schema.Struct({ parameters: Schema.Struct({ aid: Schema.optionalKey(Schema.String) }) }),
	})
)

type BadEvent = (typeof badEvents.Type)[number]

const report = Schema.Struct({ message: Schema.String })

const failureError = Schema.Struct({
	dataReports: Schema.optionalKey(Schema.Array(report)),
	error: Schema.optionalKey(Schema.String),
	lookupHistory: Schema.optionalKey(
		Schema.Array(Schema.Struct({ errors: Schema.Array(Schema.Struct({ error: Schema.String })) }))
	),
	schemaIssues: Schema.optionalKey(Schema.Array(report)),
})

type FailureError = typeof failureError.Type

const decodeSchemaMessage = Schema.decodeUnknownOption(
	Schema.Struct({ error: Schema.optionalKey(failureError), schemaKey: Schema.String })
)

const decodeFailureMessages = Schema.decodeUnknownOption(
	Schema.Struct({ data: Schema.Struct({ failure: Schema.Struct({ messages: Schema.Array(Schema.Unknown) }) }) })
)

export interface Verdict {
	readonly messages: ReadonlyArray<string>
	readonly verdict: 'bad' | 'good'
}

const parseJson = (text: string): unknown => {
	try {
		return JSON.parse(text)
	} catch {
		return null
	}
}

const stableLookupSuffix = ({ lookupHistory = [] }: FailureError) => {
	const lookups = [...new Set(lookupHistory.flatMap(({ errors }) => errors.map(({ error }) => error)))]

	return lookups.length > 0 ? ` (${lookups.toSorted().join(', ')})` : ''
}

const schemaReports = (schemaKey: string, error: FailureError) => {
	const { dataReports = [], schemaIssues = [] } = error
	const reports = [...dataReports, ...schemaIssues].map(({ message }) => `${schemaKey}: ${message}`)

	if (reports.length > 0) {
		return reports
	}

	return [`${schemaKey}: ${error.error ?? 'unknown error'}${stableLookupSuffix(error)}`]
}

const reportsOf = (message: unknown) =>
	Option.match(decodeSchemaMessage(message), {
		onNone: () => [JSON.stringify(message)],
		onSome: ({ error = {}, schemaKey }) => schemaReports(schemaKey, error),
	})

const rowOf = (error: unknown) => (typeof error === 'string' ? parseJson(error) : error)

const failureMessagesOf = (error: unknown) =>
	Option.match(decodeFailureMessages(rowOf(error)), {
		onNone: () => [],
		onSome: ({ data }) => data.failure.messages.flatMap(reportsOf),
	})

const stableMessagesOf = (bad: BadEvent) => (bad.errors ?? []).flatMap(failureMessagesOf)

const previousBadMessages = (previous: undefined | Verdict) => (previous?.verdict === 'bad' ? previous.messages : [])

export const verdictsOf = (good: typeof goodEvents.Type, bad: typeof badEvents.Type) => {
	const results = new Map<string, Verdict>()

	good.forEach(({ event: { app_id: id } }) => {
		if (id !== undefined) {
			results.set(id, { messages: [], verdict: 'good' })
		}
	})

	bad.forEach((event) => {
		const id = event.rawEvent.parameters.aid

		if (id !== undefined) {
			results.set(id, {
				messages: [...previousBadMessages(results.get(id)), ...stableMessagesOf(event)],
				verdict: 'bad',
			})
		}
	})

	return results
}
