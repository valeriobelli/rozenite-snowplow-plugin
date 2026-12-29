import type { AgentToolContract, JSONSchema7, PageEnvelope } from '@rozenite/agent-shared'
import { defineAgentToolContract, definePaginatedAgentToolContract } from '@rozenite/agent-shared'
import * as Schema from 'effect/Schema'

import type { CapturedEvent, DeliveryState, SchemaState } from './types'
import { DELIVERY_STATES, SCHEMA_STATES } from './types'

// Unknown keys are rejected, so a misspelt filter fails instead of silently listing every event. Parsing with this
// option and advertising the JSON Schema built with it keep the two in step.
export const ARGS_OPTIONS = { onExcessProperty: 'error' } as const

// Effect emits a draft 2020-12 document; these schemas use only keywords that mean the same in JSON Schema 7, the
// draft an agent tool advertises, and none of them needs a definition.
const toInputSchema = (schema: Schema.Top): JSONSchema7 => Schema.toJsonSchemaDocument(schema, ARGS_OPTIONS).schema

const describedString = (description: string) => Schema.String.annotate({ description })

const namespace = describedString('a tracker namespace, as returned by list-trackers')

export const listEventsArgs = Schema.Struct({
	cursor: Schema.optionalKey(describedString('the nextCursor of a previous page, passed back unchanged')),
	delivery: Schema.optionalKey(Schema.Literals(DELIVERY_STATES)),
	limit: Schema.optionalKey(
		Schema.Number.check(Schema.isInt(), Schema.isBetween({ maximum: 100, minimum: 1 })).annotate({
			description: 'an integer from 1 to 100',
		})
	),
	name: Schema.optionalKey(describedString('an event name, as shown in list-events rows')),
	namespace: Schema.optionalKey(namespace),
	schemaState: Schema.optionalKey(Schema.Literals(SCHEMA_STATES)),
})

export const getEventArgs = Schema.Struct({
	eid: describedString('an event id, as returned by list-events'),
	namespace,
})

// An agent may send no arguments at all, which an empty struct rejects, so this schema is written by hand.
const NO_ARGS_INPUT_SCHEMA: JSONSchema7 = { additionalProperties: false, properties: {}, type: 'object' }

export type NoArgs = undefined

export type ListEventsArgs = typeof listEventsArgs.Type

export type GetEventArgs = typeof getEventArgs.Type

// A type alias, not an interface: paginated rows must fit Record<string, unknown>, and an interface has no implicit
// index signature.
// oxlint-disable-next-line typescript/consistent-type-definitions
export type EventRow = {
	delivery: DeliveryState
	eid: string
	name: string
	namespace: string
	schemaState: null | SchemaState
	timestamp: number
}

export interface ListEventsResult {
	items: EventRow[]
	page: PageEnvelope
}

export interface TrackerRow {
	endpoint: string
	eventCount: number
	namespace: string
	validation: boolean
}

export const snowplowToolDefinitions = {
	getEvent: defineAgentToolContract<GetEventArgs, CapturedEvent>({
		description:
			'Read one captured Snowplow event in full: its payload, delivery outcome and the schema result of the event and each entity, with field errors.',
		idempotent: true,
		inputSchema: toInputSchema(getEventArgs),
		name: 'get-event',
		readOnly: true,
	}),
	listEvents: definePaginatedAgentToolContract<ListEventsArgs, ListEventsResult>({
		description:
			'List the Snowplow events captured on the device, newest first, with delivery and schema state. Filter by tracker, name, delivery or schema state. Call get-event for the payload and errors of one event.',
		idempotent: true,
		inputSchema: toInputSchema(listEventsArgs),
		name: 'list-events',
		pagination: {
			defaultFields: ['namespace', 'eid', 'name', 'delivery', 'schemaState'],
			fields: ['namespace', 'eid', 'name', 'timestamp', 'delivery', 'schemaState'],
			kind: 'cursor',
		},
		readOnly: true,
	}),
	listTrackers: defineAgentToolContract<NoArgs, TrackerRow[]>({
		description:
			'List the Snowplow trackers the app wrapped, with their collector endpoint, captured event count and whether validation is on.',
		idempotent: true,
		inputSchema: NO_ARGS_INPUT_SCHEMA,
		name: 'list-trackers',
		readOnly: true,
	}),
} as const satisfies Record<string, AgentToolContract>
