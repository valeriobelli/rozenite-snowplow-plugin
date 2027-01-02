import * as Schema from 'effect/Schema'

export const DELIVERY_STATES = ['queued', 'delivered', 'retrying', 'failed'] as const

export const SCHEMA_STATES = [
	'checking',
	'valid',
	'invalid',
	'not-found',
	'unverifiable',
	'not-checked',
	'no-schema',
] as const

export type DeliveryState = (typeof DELIVERY_STATES)[number]

export type SchemaState = (typeof SCHEMA_STATES)[number]

const PART_STATES = SCHEMA_STATES.filter((state): state is Exclude<SchemaState, 'no-schema'> => state !== 'no-schema')

export const mutableArray = <S extends Schema.Top>(item: S) => Schema.mutable(Schema.Array(item))

const fieldError = Schema.Struct({
	path: Schema.String,
	received: Schema.optionalKey(Schema.Unknown),
	rule: Schema.String,
})

export type FieldError = typeof fieldError.Type

const partResult = Schema.Struct({
	errors: mutableArray(fieldError),
	ignoredKeywords: mutableArray(Schema.String),
	index: Schema.Number,
	kind: Schema.Literals(['entity', 'event']),
	reason: Schema.optionalKey(Schema.String),
	registry: Schema.optionalKey(Schema.String),
	schema: Schema.NullOr(Schema.String),
	state: Schema.Literals(PART_STATES),
	validatedWith: Schema.optionalKey(Schema.String),
})

export type PartResult = typeof partResult.Type

export const capturedEvent = Schema.Struct({
	delivery: Schema.Literals(DELIVERY_STATES),
	eid: Schema.String,
	entitiesOnly: Schema.Boolean,
	http: Schema.optionalKey(
		Schema.Struct({ message: Schema.optionalKey(Schema.String), status: Schema.optionalKey(Schema.Number) })
	),
	name: Schema.String,
	namespace: Schema.String,
	parts: mutableArray(partResult),
	payload: Schema.Record(Schema.String, Schema.Unknown),
	previousSession: Schema.Boolean,
	schemaState: Schema.NullOr(Schema.Literals(SCHEMA_STATES)),
	timestamp: Schema.Number,
})

export type CapturedEvent = typeof capturedEvent.Type

export const eventKey = ({ eid, namespace }: Pick<CapturedEvent, 'eid' | 'namespace'>): string => `${namespace}:${eid}`
