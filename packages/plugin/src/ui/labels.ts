import type { Tone } from '@rozenite/ui'

import type { CapturedEvent, DeliveryState, SchemaState } from '../shared/types'

export const NOT_CHECKED_RECIPE =
	'https://github.com/valeriobelli/rozenite-snowplow-plugin/tree/main/packages/plugin#validation-is-optional'

const DELIVERY_LABELS: Record<DeliveryState, string> = {
	delivered: 'Delivered',
	failed: 'Failed',
	queued: 'Queued',
	retrying: 'Waiting for retry',
}

const DELIVERY_TONES: Record<DeliveryState, Tone> = {
	delivered: 'success',
	failed: 'danger',
	queued: 'neutral',
	retrying: 'warning',
}

const SCHEMA_LABELS: Record<SchemaState, string> = {
	checking: 'Checking',
	invalid: 'Invalid',
	'no-schema': 'No schema',
	'not-checked': 'Not checked',
	'not-found': 'Schema not found',
	unverifiable: 'Unverifiable',
	valid: 'Valid schema',
}

const SCHEMA_TONES: Record<SchemaState, Tone> = {
	checking: 'neutral',
	invalid: 'danger',
	'no-schema': 'neutral',
	'not-checked': 'neutral',
	'not-found': 'warning',
	unverifiable: 'warning',
	valid: 'success',
}

export interface Label {
	text: string
	tone: Tone
}

export const deliveryLabel = (state: DeliveryState, place: 'details' | 'list'): Label => ({
	text: place === 'list' && state === 'retrying' ? 'Retrying' : DELIVERY_LABELS[state],
	tone: DELIVERY_TONES[state],
})

export const schemaStateLabel = (state: SchemaState): Label => ({
	text: SCHEMA_LABELS[state],
	tone: SCHEMA_TONES[state],
})

export const eventSchemaLabel = ({ entitiesOnly, schemaState }: CapturedEvent): Label | null => {
	if (schemaState === null) {
		return null
	}

	return entitiesOnly && schemaState === 'valid'
		? { text: 'Entities valid', tone: SCHEMA_TONES.valid }
		: schemaStateLabel(schemaState)
}

export const eventKey = ({ eid, namespace }: Pick<CapturedEvent, 'eid' | 'namespace'>) => `${namespace}:${eid}`

const TIME_FORMAT = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

export const timeOf = (timestamp: number) => TIME_FORMAT.format(timestamp)
