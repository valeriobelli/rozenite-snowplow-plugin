import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'

import type { SnowplowEventMap } from '../shared/protocol'
import { DELIVERY_STATES, SCHEMA_STATES } from '../shared/types'

// Each decoder returns null for a payload that does not match: an older or broken app must not crash the panel.

type Changes = SnowplowEventMap['snowplow:changes']

type Snapshot = SnowplowEventMap['snowplow:snapshot']

type TestAnswer = SnowplowEventMap['snowplow:test-registry-result']

const PART_STATES = SCHEMA_STATES.filter(
	(state): state is Exclude<(typeof SCHEMA_STATES)[number], 'no-schema'> => state !== 'no-schema'
)

const mutableArray = <S extends Schema.Top>(item: S) => Schema.mutable(Schema.Array(item))

const Part = Schema.Struct({
	errors: mutableArray(Schema.Struct({ path: Schema.String, received: Schema.Unknown, rule: Schema.String })),
	ignoredKeywords: mutableArray(Schema.String),
	index: Schema.Number,
	kind: Schema.Literals(['entity', 'event']),
	reason: Schema.optionalKey(Schema.String),
	registry: Schema.optionalKey(Schema.String),
	schema: Schema.NullOr(Schema.String),
	state: Schema.Literals(PART_STATES),
	validatedWith: Schema.optionalKey(Schema.String),
})

const Event = Schema.Struct({
	delivery: Schema.Literals(DELIVERY_STATES),
	eid: Schema.String,
	entitiesOnly: Schema.Boolean,
	http: Schema.optionalKey(
		Schema.Struct({ message: Schema.optionalKey(Schema.String), status: Schema.optionalKey(Schema.Number) })
	),
	name: Schema.String,
	namespace: Schema.String,
	parts: mutableArray(Part),
	payload: Schema.Record(Schema.String, Schema.Unknown),
	previousSession: Schema.Boolean,
	schemaState: Schema.NullOr(Schema.Literals(SCHEMA_STATES)),
	timestamp: Schema.Number,
})

const Tracker = Schema.Struct({
	endpoint: Schema.String,
	eventCount: Schema.Number,
	namespace: Schema.String,
	validation: Schema.Boolean,
})

const Registry = Schema.Struct({
	keySet: Schema.Boolean,
	name: Schema.String,
	source: Schema.Literals(['central', 'config', 'panel']),
	url: Schema.String,
	warning: Schema.NullOr(Schema.String),
})

const SnapshotMessage = Schema.Struct({
	events: mutableArray(Event),
	registries: mutableArray(Registry),
	trackers: mutableArray(Tracker),
	validation: Schema.Boolean,
})

const ChangesMessage = Schema.Struct({
	removed: mutableArray(Schema.Struct({ eid: Schema.String, namespace: Schema.String })),
	trackers: mutableArray(Tracker),
	upserted: mutableArray(Event),
})

const TestResult = Schema.Union([
	Schema.Struct({
		kind: Schema.Literal('failed'),
		reason: Schema.String,
		redirected: Schema.optionalKey(Schema.Literal(true)),
	}),
	Schema.Struct({ kind: Schema.Literals(['ok', 'rejected', 'untestable']) }),
])

const TestAnswerMessage = Schema.Struct({ requestId: Schema.String, result: TestResult })

const decodeSnapshotOption = Schema.decodeUnknownOption(SnapshotMessage)

const decodeChangesOption = Schema.decodeUnknownOption(ChangesMessage)

const decodeTestAnswerOption = Schema.decodeUnknownOption(TestAnswerMessage)

export const decodeSnapshot = (payload: unknown): null | Snapshot => Option.getOrNull(decodeSnapshotOption(payload))

export const decodeChanges = (payload: unknown): Changes | null => Option.getOrNull(decodeChangesOption(payload))

export const decodeTestAnswer = (payload: unknown): null | TestAnswer =>
	Option.getOrNull(decodeTestAnswerOption(payload))
