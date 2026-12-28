import type { AgentToolContract, JSONSchema7, PageEnvelope } from '@rozenite/agent-shared'
import { defineAgentToolContract, definePaginatedAgentToolContract } from '@rozenite/agent-shared'
import { type } from 'arktype'

import type { CapturedEvent, DeliveryState, SchemaState } from './types'
import { DELIVERY_STATES, SCHEMA_STATES } from './types'

// arktype emits a draft 2020-12 `$schema` key, and an agent tool advertises JSON Schema 7, so the key is dropped.
const toInputSchema = (schema: { toJsonSchema: () => object }): JSONSchema7 =>
	Object.fromEntries(Object.entries(schema.toJsonSchema()).filter(([key]) => key !== '$schema'))

// Descriptions are noun phrases because arktype reuses them in "<argument> must be <description>" errors. The state
// enums carry none, so their errors list every allowed value.
const namespace = type('string').describe('a tracker namespace, as returned by list-trackers')

// Unknown keys are rejected, so a misspelt filter fails instead of silently listing every event.
export const listEventsArgs = type({
	'+': 'reject',
	'cursor?': type('string').describe('the nextCursor of a previous page, passed back unchanged'),
	'delivery?': type.enumerated(...DELIVERY_STATES),
	'limit?': type('1 <= number.integer <= 100').describe('an integer from 1 to 100'),
	'name?': type('string').describe('an event name, as shown in list-events rows'),
	'namespace?': namespace,
	'schemaState?': type.enumerated(...SCHEMA_STATES),
})

export const getEventArgs = type({
	'+': 'reject',
	eid: type('string').describe('an event id, as returned by list-events'),
	namespace,
})

// An agent may send no arguments at all, which `type({})` rejects, so this schema is written by hand.
const NO_ARGS_INPUT_SCHEMA: JSONSchema7 = { additionalProperties: false, properties: {}, type: 'object' }

export type NoArgs = undefined

export type ListEventsArgs = typeof listEventsArgs.infer

export type GetEventArgs = typeof getEventArgs.infer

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
