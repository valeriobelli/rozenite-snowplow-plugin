import type { State } from './store-state'

export const events = (state: State) =>
	[...state.arrivalOrder.values()]
		.toReversed()
		.flatMap(({ eid, namespace }) => state.trackers.get(namespace)?.buffer.get(eid) ?? [])

export const trackers = (state: State) =>
	[...state.trackers.values()].map(({ buffer, config: { endpoint, namespace, validation } }) => ({
		endpoint,
		eventCount: buffer.size,
		namespace,
		validation,
	}))
