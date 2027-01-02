import type { CapturedEvent } from '../../shared/types'

import { eidOf, newEvent } from './captured-event'
import type { State, Tracker, TrackerConfig } from './store-state'
import { emit, evictOverflow, remove, upsert } from './store-state'

export const registerTracker = (state: State, config: TrackerConfig) => {
	const existing = state.trackers.get(config.namespace)

	const tracker: Tracker = {
		buffer: existing?.buffer ?? new Map<string, CapturedEvent>(),
		config: { ...config },
		everSeen: existing?.everSeen ?? new Set<string>(),
	}

	state.trackers.set(config.namespace, tracker)
	emit(state, { removed: evictOverflow(state, tracker), upserted: [] })
}

export const capture = (state: State, namespace: string, payload: Record<string, unknown>) => {
	const tracker = state.trackers.get(namespace)
	const eid = eidOf(payload)

	if (tracker === undefined || eid === undefined || tracker.everSeen.has(eid)) {
		return
	}

	const event = newEvent(tracker.config, payload, eid, false)

	upsert(state, tracker, event)
	emit(state, { removed: evictOverflow(state, tracker), upserted: [event] })
}

export const setSchemaResult = (
	state: State,
	namespace: string,
	eid: string,
	{ entitiesOnly, parts, schemaState }: Pick<CapturedEvent, 'entitiesOnly' | 'parts' | 'schemaState'>
) => {
	const tracker = state.trackers.get(namespace)
	const current = tracker?.buffer.get(eid)

	if (tracker === undefined || current === undefined) {
		return
	}

	const event: CapturedEvent = { ...current, entitiesOnly, parts, schemaState }

	upsert(state, tracker, event)
	emit(state, { removed: [], upserted: [event] })
}

export const clear = (state: State) => {
	const removed = [...state.trackers.values()].flatMap((tracker) => remove(state, tracker, [...tracker.buffer.keys()]))

	emit(state, { removed, upserted: [] })
}
