import { eidOf, newEvent, settled } from './captured-event'
import type { Outcome, State, Tracker } from './store-state'
import { emit, evictOverflow, upsert } from './store-state'

const settleOne = (state: State, tracker: Tracker, payload: Record<string, unknown>, outcome: Outcome) => {
	const eid = eidOf(payload)

	if (eid === undefined) {
		return []
	}

	const current = tracker.buffer.get(eid)

	if (current === undefined && tracker.everSeen.has(eid)) {
		return []
	}

	if (current?.delivery === 'delivered') {
		return []
	}

	const event = settled(current ?? newEvent(tracker.config, payload, eid, true), outcome)

	upsert(state, tracker, event)

	return [event]
}

export const settle = (state: State, namespace: string, payloads: Record<string, unknown>[], outcome: Outcome) => {
	const tracker = state.trackers.get(namespace)

	if (tracker === undefined) {
		return
	}

	const bufferedBefore = new Set(tracker.buffer.keys())

	const lastUpsertByEid = new Map(
		payloads.flatMap((payload) => settleOne(state, tracker, payload, outcome)).map((event) => [event.eid, event])
	)

	const evicted = evictOverflow(state, tracker)
	const evictedEids = new Set(evicted.map(({ eid }) => eid))

	emit(state, {
		removed: evicted.filter(({ eid }) => bufferedBefore.has(eid)),
		upserted: [...lastUpsertByEid.values()].filter(({ eid }) => !evictedEids.has(eid)),
	})
}
