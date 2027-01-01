import { isRecord } from '../../shared/payload-fields'
import type { CapturedEvent } from '../../shared/types'

import { eventName } from './event-name'
import type { Outcome, TrackerConfig } from './store-state'

const copyPayload = (payload: Record<string, unknown>): Record<string, unknown> => {
	const copy: unknown = JSON.parse(JSON.stringify(payload))

	return isRecord(copy) ? copy : {}
}

const eventTimestamp = (payload: Record<string, unknown>) => {
	const timestamp = [payload.dtm, payload.stm].map(Number).find((value) => Number.isFinite(value) && value > 0)

	return timestamp ?? Date.now()
}

export const eidOf = (payload: Record<string, unknown>) => (typeof payload.eid === 'string' ? payload.eid : undefined)

export const newEvent = (
	config: TrackerConfig,
	payload: Record<string, unknown>,
	eid: string,
	previousSession: boolean
): CapturedEvent => ({
	delivery: 'queued',
	eid,
	entitiesOnly: false,
	name: eventName(payload),
	namespace: config.namespace,
	parts: [],
	payload: copyPayload(payload),
	previousSession,
	schemaState: config.validation ? 'checking' : null,
	timestamp: eventTimestamp(payload),
})

export const settled = (event: CapturedEvent, { delivery, message, status }: Outcome): CapturedEvent => ({
	...event,
	delivery,
	http: { ...(message === undefined ? {} : { message }), ...(status === undefined ? {} : { status }) },
})
