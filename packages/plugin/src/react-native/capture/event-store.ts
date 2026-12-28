import type { CapturedEvent } from '../../shared/types'
import { readEvent } from '../payload-fields'

import { notifyAll } from './notify'

export interface Outcome {
	delivery: 'delivered' | 'failed' | 'retrying'
	message?: string
	status?: number
}

export interface StoreChange {
	removed: EventKey[]
	upserted: CapturedEvent[]
}

export interface EventStore {
	capture: (namespace: string, payload: Record<string, unknown>) => void
	clear: () => void
	// Newest first.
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

interface EventKey {
	eid: string
	namespace: string
}

interface TrackerConfig {
	endpoint: string
	maxEvents: number
	namespace: string
	validation: boolean
}

interface Tracker {
	buffer: Map<string, CapturedEvent>
	config: TrackerConfig
	// Outlives clear() and eviction, so a late outcome for a dropped event is not mistaken for a previous session's.
	seen: Set<string>
}

interface State {
	// Arrival order across trackers, which timestamps cannot give: two trackers can stamp the same millisecond.
	arrivals: Map<string, EventKey>
	listeners: Set<(change: StoreChange) => void>
	trackers: Map<string, Tracker>
}

const IGLU_NAME = /^iglu:[^/]+\/([^/]+)\//u

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value)

const copyPayload = (payload: Record<string, unknown>): Record<string, unknown> => {
	const copy: unknown = JSON.parse(JSON.stringify(payload))

	return isRecord(copy) ? copy : {}
}

const selfDescribingName = (payload: Record<string, unknown>) => {
	const field = readEvent(payload)

	if (field.kind !== 'ok' || !isRecord(field.value) || typeof field.value.schema !== 'string') {
		return 'ue'
	}

	return IGLU_NAME.exec(field.value.schema)?.[1] ?? 'ue'
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

const FIXED_NAMES = new Map([
	['', 'unknown'],
	['pp', 'page_ping'],
	['pv', 'page_view'],
])

const eventName = (payload: Record<string, unknown>) => {
	const kind = text(payload.e)

	if (kind === 'se') {
		return `struct: ${text(payload.se_ca)} / ${text(payload.se_ac)}`
	}

	return kind === 'ue' ? selfDescribingName(payload) : (FIXED_NAMES.get(kind) ?? kind)
}

const eventTimestamp = (payload: Record<string, unknown>) => {
	const timestamp = [payload.dtm, payload.stm].map(Number).find((value) => Number.isFinite(value) && value > 0)

	return timestamp ?? Date.now()
}

const eidOf = (payload: Record<string, unknown>) => (typeof payload.eid === 'string' ? payload.eid : undefined)

const arrivalKey = (namespace: string, eid: string) => `${namespace}\u0000${eid}`

const newEvent = (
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

const settled = (event: CapturedEvent, { delivery, message, status }: Outcome): CapturedEvent => ({
	...event,
	delivery,
	http: { ...(message === undefined ? {} : { message }), ...(status === undefined ? {} : { status }) },
})

const emit = (state: State, change: StoreChange) => {
	if (change.removed.length === 0 && change.upserted.length === 0) {
		return
	}

	notifyAll(state.listeners, change)
}

const remove = (state: State, tracker: Tracker, eids: string[]): EventKey[] =>
	eids.map((eid) => {
		const { namespace } = tracker.config

		tracker.buffer.delete(eid)
		state.arrivals.delete(arrivalKey(namespace, eid))

		return { eid, namespace }
	})

// A Map keeps insertion order, so the oldest events are its first keys.
const evictOverflow = (state: State, tracker: Tracker) =>
	remove(
		state,
		tracker,
		[...tracker.buffer.keys()].slice(0, Math.max(0, tracker.buffer.size - tracker.config.maxEvents))
	)

// Setting a key that is already there keeps its place, so updates go through here too.
const add = (state: State, tracker: Tracker, event: CapturedEvent) => {
	tracker.seen.add(event.eid)
	tracker.buffer.set(event.eid, event)
	state.arrivals.set(arrivalKey(event.namespace, event.eid), { eid: event.eid, namespace: event.namespace })
}

const registerTracker = (state: State, config: TrackerConfig) => {
	const existing = state.trackers.get(config.namespace)
	const tracker: Tracker = {
		buffer: existing?.buffer ?? new Map<string, CapturedEvent>(),
		config: { ...config },
		seen: existing?.seen ?? new Set<string>(),
	}

	state.trackers.set(config.namespace, tracker)
	emit(state, { removed: evictOverflow(state, tracker), upserted: [] })
}

const capture = (state: State, namespace: string, payload: Record<string, unknown>) => {
	const tracker = state.trackers.get(namespace)
	const eid = eidOf(payload)

	if (tracker === undefined || eid === undefined || tracker.seen.has(eid)) {
		return
	}

	const event = newEvent(tracker.config, payload, eid, false)

	add(state, tracker, event)
	emit(state, { removed: evictOverflow(state, tracker), upserted: [event] })
}

const settleOne = (state: State, tracker: Tracker, payload: Record<string, unknown>, outcome: Outcome) => {
	const eid = eidOf(payload)

	if (eid === undefined) {
		return []
	}

	const current = tracker.buffer.get(eid)

	if (current === undefined && tracker.seen.has(eid)) {
		return []
	}

	if (current?.delivery === 'delivered') {
		return []
	}

	const event = settled(current ?? newEvent(tracker.config, payload, eid, true), outcome)

	add(state, tracker, event)

	return [event]
}

const settle = (state: State, namespace: string, payloads: Record<string, unknown>[], outcome: Outcome) => {
	const tracker = state.trackers.get(namespace)

	if (tracker === undefined) {
		return
	}

	const before = new Set(tracker.buffer.keys())
	// A Map keeps the last value set for each eid, so a payload settled twice in one batch is reported once.
	const upserted = new Map(
		payloads.flatMap((payload) => settleOne(state, tracker, payload, outcome)).map((event) => [event.eid, event])
	)
	const evicted = evictOverflow(state, tracker)
	const evictedEids = new Set(evicted.map(({ eid }) => eid))

	// Subscribers never heard of an event that arrived and left within this batch.
	emit(state, {
		removed: evicted.filter(({ eid }) => before.has(eid)),
		upserted: [...upserted.values()].filter(({ eid }) => !evictedEids.has(eid)),
	})
}

const setSchemaResult = (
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

	add(state, tracker, event)
	emit(state, { removed: [], upserted: [event] })
}

const events = (state: State) =>
	[...state.arrivals.values()]
		.toReversed()
		.flatMap(({ eid, namespace }) => state.trackers.get(namespace)?.buffer.get(eid) ?? [])

const clear = (state: State) => {
	const removed = [...state.trackers.values()].flatMap((tracker) => remove(state, tracker, [...tracker.buffer.keys()]))

	emit(state, { removed, upserted: [] })
}

const subscribe = (state: State, listener: (change: StoreChange) => void) => {
	state.listeners.add(listener)

	return () => {
		state.listeners.delete(listener)
	}
}

const trackers = (state: State) =>
	[...state.trackers.values()].map(({ buffer, config: { endpoint, namespace, validation } }) => ({
		endpoint,
		eventCount: buffer.size,
		namespace,
		validation,
	}))

export const createEventStore = (): EventStore => {
	const state: State = {
		arrivals: new Map<string, EventKey>(),
		listeners: new Set<(change: StoreChange) => void>(),
		trackers: new Map<string, Tracker>(),
	}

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
