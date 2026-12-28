import { type } from 'arktype'

import type { SnowplowEventMap } from '../shared/protocol'
import { DELIVERY_STATES, SCHEMA_STATES } from '../shared/types'

// Each decoder returns null for a payload that does not match: an older or broken app must not crash the panel.

type Changes = SnowplowEventMap['snowplow:changes']

type Snapshot = SnowplowEventMap['snowplow:snapshot']

type TestAnswer = SnowplowEventMap['snowplow:test-registry-result']

const PART_STATES = SCHEMA_STATES.filter((state) => state !== 'no-schema')

const Part = type({
	errors: type({ path: 'string', received: 'unknown', rule: 'string' }).array(),
	ignoredKeywords: 'string[]',
	index: 'number',
	kind: "'entity' | 'event'",
	'reason?': 'string',
	'registry?': 'string',
	schema: 'string | null',
	state: type.enumerated(...PART_STATES),
	'validatedWith?': 'string',
})

const Event = type({
	delivery: type.enumerated(...DELIVERY_STATES),
	eid: 'string',
	entitiesOnly: 'boolean',
	'http?': { 'message?': 'string', 'status?': 'number' },
	name: 'string',
	namespace: 'string',
	parts: Part.array(),
	payload: 'Record<string, unknown>',
	previousSession: 'boolean',
	schemaState: type.enumerated(...SCHEMA_STATES, null),
	timestamp: 'number',
})

const Tracker = type({ endpoint: 'string', eventCount: 'number', namespace: 'string', validation: 'boolean' })

const Registry = type({
	keySet: 'boolean',
	name: 'string',
	source: "'central' | 'config' | 'panel'",
	url: 'string',
	warning: 'string | null',
})

const SnapshotMessage = type({
	events: Event.array(),
	registries: Registry.array(),
	trackers: Tracker.array(),
	validation: 'boolean',
})

const ChangesMessage = type({
	removed: type({ eid: 'string', namespace: 'string' }).array(),
	trackers: Tracker.array(),
	upserted: Event.array(),
})

const TestResult = type({ kind: "'failed'", reason: 'string', 'redirected?': 'true' }).or({
	kind: "'ok' | 'rejected' | 'untestable'",
})

const TestAnswerMessage = type({ requestId: 'string', result: TestResult })

const decode =
	<T>(decoder: (payload: unknown) => T | type.errors) =>
	(payload: unknown): null | T => {
		const decoded = decoder(payload)

		return decoded instanceof type.errors ? null : decoded
	}

export const decodeSnapshot: (payload: unknown) => null | Snapshot = decode(SnapshotMessage)

export const decodeChanges: (payload: unknown) => Changes | null = decode(ChangesMessage)

export const decodeTestAnswer: (payload: unknown) => null | TestAnswer = decode(TestAnswerMessage)
