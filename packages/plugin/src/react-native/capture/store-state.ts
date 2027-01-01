import type { CapturedEvent } from '../../shared/types'

import { notifyAll } from './notify'

export interface Outcome {
	delivery: 'delivered' | 'failed' | 'retrying'
	message?: string
	status?: number
}

export interface EventKey {
	eid: string
	namespace: string
}

export interface StoreChange {
	removed: EventKey[]
	upserted: CapturedEvent[]
}

export interface TrackerConfig {
	endpoint: string
	maxEvents: number
	namespace: string
	validation: boolean
}

export interface Tracker {
	buffer: Map<string, CapturedEvent>
	config: TrackerConfig
	everSeen: Set<string>
}

export interface State {
	arrivalOrder: Map<string, EventKey>
	listeners: Set<(change: StoreChange) => void>
	trackers: Map<string, Tracker>
}

export const createState = (): State => ({
	arrivalOrder: new Map<string, EventKey>(),
	listeners: new Set<(change: StoreChange) => void>(),
	trackers: new Map<string, Tracker>(),
})

const arrivalKey = (namespace: string, eid: string) => `${namespace}\u0000${eid}`

export const emit = (state: State, change: StoreChange) => {
	if (change.removed.length === 0 && change.upserted.length === 0) {
		return
	}

	notifyAll(state.listeners, change)
}

export const subscribe = (state: State, listener: (change: StoreChange) => void) => {
	state.listeners.add(listener)

	return () => {
		state.listeners.delete(listener)
	}
}

export const remove = (state: State, tracker: Tracker, eids: string[]): EventKey[] =>
	eids.map((eid) => {
		const { namespace } = tracker.config

		tracker.buffer.delete(eid)
		state.arrivalOrder.delete(arrivalKey(namespace, eid))

		return { eid, namespace }
	})

const oldestEids = ({ buffer }: Tracker, count: number) => {
	const eids = buffer.keys()

	return Array.from({ length: count }, () => eids.next()).flatMap((next) => (next.done === true ? [] : [next.value]))
}

export const evictOverflow = (state: State, tracker: Tracker): EventKey[] => {
	const overflow = tracker.buffer.size - tracker.config.maxEvents

	if (overflow <= 0) {
		return []
	}

	return remove(state, tracker, oldestEids(tracker, overflow))
}

export const upsert = (state: State, tracker: Tracker, event: CapturedEvent) => {
	tracker.everSeen.add(event.eid)
	tracker.buffer.set(event.eid, event)
	state.arrivalOrder.set(arrivalKey(event.namespace, event.eid), { eid: event.eid, namespace: event.namespace })
}
