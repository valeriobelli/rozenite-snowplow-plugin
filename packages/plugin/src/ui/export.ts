import type { CapturedEvent } from '../shared/types'

// Fields are picked one by one, so anything else an app adds to an event, such as registry keys, never reaches the file.
const exportable = (event: CapturedEvent): CapturedEvent => ({
	delivery: event.delivery,
	eid: event.eid,
	entitiesOnly: event.entitiesOnly,
	...(event.http === undefined ? {} : { http: event.http }),
	name: event.name,
	namespace: event.namespace,
	parts: event.parts,
	payload: event.payload,
	previousSession: event.previousSession,
	schemaState: event.schemaState,
	timestamp: event.timestamp,
})

export const toExport = (events: CapturedEvent[]): string => JSON.stringify(events.map(exportable), null, 2)
