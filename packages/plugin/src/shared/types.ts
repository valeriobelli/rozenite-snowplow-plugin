// Single source for the state names: the arktype schemas that check bridge messages are built from these arrays.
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

export interface FieldError {
	path: string
	received: unknown
	rule: string
}

export interface PartResult {
	errors: FieldError[]
	ignoredKeywords: string[]
	index: number
	kind: 'entity' | 'event'
	reason?: string
	registry?: string
	schema: null | string
	state: Exclude<SchemaState, 'no-schema'>
	validatedWith?: string
}

export interface CapturedEvent {
	delivery: DeliveryState
	eid: string
	entitiesOnly: boolean
	http?: { message?: string; status?: number }
	name: string
	namespace: string
	parts: PartResult[]
	payload: Record<string, unknown>
	previousSession: boolean
	// Null when validation is off for the tracker.
	schemaState: null | SchemaState
	timestamp: number
}
