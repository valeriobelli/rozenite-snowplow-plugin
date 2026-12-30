import type { CapturedEvent } from '../../shared/types'

import { events, trackers } from './store-reads'
import { settle } from './store-settle'
import type { Outcome, StoreChange, TrackerConfig } from './store-state'
import { createState, subscribe } from './store-state'
import { capture, clear, registerTracker, setSchemaResult } from './store-writes'

export type { Outcome, StoreChange } from './store-state'

export interface EventStore {
	capture: (namespace: string, payload: Record<string, unknown>) => void
	clear: () => void
	events: () => CapturedEvent[]
	registerTracker: (tracker: TrackerConfig) => void
	setSchemaResult: (
		namespace: string,
		eid: string,
		result: Pick<CapturedEvent, 'entitiesOnly' | 'parts' | 'schemaState'>
	) => void
	settle: (namespace: string, payloads: Record<string, unknown>[], outcome: Outcome) => void
	subscribe: (listener: (change: StoreChange) => void) => () => void
	trackers: () => { endpoint: string; eventCount: number; namespace: string; validation: boolean }[]
}

export const createEventStore = (): EventStore => {
	const state = createState()

	return {
		capture: (namespace, payload) => capture(state, namespace, payload),
		clear: () => clear(state),
		events: () => events(state),
		registerTracker: (tracker) => registerTracker(state, tracker),
		setSchemaResult: (namespace, eid, result) => setSchemaResult(state, namespace, eid, result),
		settle: (namespace, payloads, outcome) => settle(state, namespace, payloads, outcome),
		subscribe: (listener) => subscribe(state, listener),
		trackers: () => trackers(state),
	}
}
