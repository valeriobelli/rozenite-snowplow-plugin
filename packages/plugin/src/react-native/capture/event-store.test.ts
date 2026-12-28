import { buildSelfDescribingEvent, trackerCore } from '@snowplow/tracker-core'
import { beforeEach, describe, expect, it } from 'vitest'

import { UNSTRUCT_EVENT_SCHEMA } from '../payload-fields'

import type { EventStore, StoreChange } from './event-store'
import { createEventStore } from './event-store'

const payload = (eid: string): Record<string, unknown> => ({ dtm: '1000', e: 'se', eid, se_ac: 'add', se_ca: 'cart' })

const register = (store: EventStore, namespace = 'app', maxEvents = 10, validation = true) =>
	store.registerTracker({ endpoint: 'https://collector.test', maxEvents, namespace, validation })

const eids = (store: EventStore) => store.events().map((event) => event.eid)

let store: EventStore
let changes: StoreChange[]

beforeEach(() => {
	store = createEventStore()
	changes = []
	store.subscribe((change) => {
		changes.push(change)
	})
	register(store)
})

it('stores a copy of the payload', () => {
	const p = payload('1')

	store.capture('app', p)
	p.eid = 'changed'

	expect(store.events()[0]?.payload.eid).toBe('1')
})

it('starts a captured event as queued and checking', () => {
	store.capture('app', payload('1'))

	expect(store.events()).toEqual([
		{
			delivery: 'queued',
			eid: '1',
			entitiesOnly: false,
			name: 'struct: cart / add',
			namespace: 'app',
			parts: [],
			payload: payload('1'),
			previousSession: false,
			schemaState: 'checking',
			timestamp: 1000,
		},
	])
	expect(changes.at(-1)).toEqual({ removed: [], upserted: store.events() })
})

it('starts the schema state as null when validation is off', () => {
	register(store, 'quiet', 10, false)
	store.capture('quiet', payload('1'))

	expect(store.events()[0]?.schemaState).toBeNull()
})

it('ignores a payload without an eid or for an unknown tracker', () => {
	store.capture('app', { e: 'pv' })
	store.capture('other', payload('1'))

	expect(store.events()).toEqual([])
	expect(changes).toEqual([])
})

it('moves queued -> retrying -> delivered', () => {
	store.capture('app', payload('1'))
	expect(store.events()[0]?.delivery).toBe('queued')

	store.settle('app', [payload('1')], { delivery: 'retrying', message: 'offline' })
	expect(store.events()[0]).toMatchObject({ delivery: 'retrying', http: { message: 'offline' } })

	store.settle('app', [payload('1')], { delivery: 'delivered', status: 200 })
	expect(store.events()[0]).toMatchObject({ delivery: 'delivered', http: { status: 200 } })
	expect(changes.at(-1)?.upserted.map((event) => event.delivery)).toEqual(['delivered'])
})

it('keeps delivered final', () => {
	store.capture('app', payload('1'))
	store.settle('app', [payload('1')], { delivery: 'delivered', status: 200 })
	store.settle('app', [payload('1')], { delivery: 'failed', status: 500 })

	expect(store.events()[0]).toMatchObject({ delivery: 'delivered', http: { status: 200 } })
})

it('adds a never-seen eid as a previous-session event', () => {
	store.settle('app', [payload('1')], { delivery: 'delivered', status: 200 })
	store.settle('app', [payload('2')], { delivery: 'failed', status: 400 })

	expect(store.events()).toEqual([
		expect.objectContaining({ delivery: 'failed', eid: '2', http: { status: 400 }, previousSession: true }),
		expect.objectContaining({ delivery: 'delivered', eid: '1', http: { status: 200 }, previousSession: true }),
	])
})

it('ignores outcomes of evicted events', () => {
	register(store, 'app', 2)
	store.capture('app', payload('1'))
	store.capture('app', payload('2'))
	store.capture('app', payload('3'))
	store.settle('app', [payload('1')], { delivery: 'delivered', status: 200 })

	expect(store.events()).toHaveLength(2)
	expect(eids(store)).not.toContain('1')
})

it('ignores outcomes of cleared events', () => {
	store.capture('app', payload('1'))
	store.clear()
	store.settle('app', [payload('1')], { delivery: 'delivered', status: 200 })

	expect(store.events()).toEqual([])
})

it('keeps the same eid of two namespaces apart', () => {
	register(store, 'other')
	store.capture('app', payload('1'))
	store.capture('other', payload('1'))
	store.settle('other', [payload('1')], { delivery: 'delivered', status: 200 })

	expect(store.events().map((event) => [event.namespace, event.delivery])).toEqual([
		['other', 'delivered'],
		['app', 'queued'],
	])
})

it('reuses the buffer when a namespace is registered again', () => {
	store.capture('app', payload('1'))
	store.registerTracker({ endpoint: 'https://other.test', maxEvents: 5, namespace: 'app', validation: false })

	expect(eids(store)).toEqual(['1'])
	expect(store.trackers()).toEqual([
		{ endpoint: 'https://other.test', eventCount: 1, namespace: 'app', validation: false },
	])
})

it('lists trackers with their event counts', () => {
	register(store, 'other')
	store.capture('app', payload('1'))
	store.capture('app', payload('2'))

	expect(store.trackers()).toEqual([
		{ endpoint: 'https://collector.test', eventCount: 2, namespace: 'app', validation: true },
		{ endpoint: 'https://collector.test', eventCount: 0, namespace: 'other', validation: true },
	])
})

it('lists events newest first', () => {
	register(store, 'other')
	store.capture('app', { ...payload('1'), dtm: '1000' })
	store.capture('other', { ...payload('2'), dtm: '2000' })
	store.capture('app', { ...payload('3'), dtm: '3000' })

	expect(eids(store)).toEqual(['3', '2', '1'])
})

it('reports removed events to subscribers', () => {
	register(store, 'app', 1)
	store.capture('app', payload('1'))
	store.capture('app', payload('2'))

	expect(changes.at(-1)).toMatchObject({ removed: [{ eid: '1', namespace: 'app' }], upserted: [{ eid: '2' }] })

	store.clear()

	expect(changes.at(-1)).toEqual({ removed: [{ eid: '2', namespace: 'app' }], upserted: [] })
})

it('stops notifying after unsubscribe', () => {
	const seen: StoreChange[] = []
	const unsubscribe = store.subscribe((change) => {
		seen.push(change)
	})

	unsubscribe()
	store.capture('app', payload('1'))

	expect(seen).toEqual([])
})

it('applies a schema result', () => {
	store.capture('app', payload('1'))
	store.setSchemaResult('app', '1', { entitiesOnly: true, parts: [], schemaState: 'valid' })

	expect(store.events()[0]).toMatchObject({ entitiesOnly: true, schemaState: 'valid' })
	expect(changes.at(-1)).toMatchObject({ removed: [], upserted: [{ eid: '1', schemaState: 'valid' }] })
})

it('ignores a schema result that arrives after clear', () => {
	store.capture('app', payload('1'))
	store.clear()
	store.setSchemaResult('app', '1', { entitiesOnly: false, parts: [], schemaState: 'valid' })

	expect(store.events()).toEqual([])
	expect(changes.at(-1)?.upserted).toEqual([])
})

it('ignores a schema result for an evicted event', () => {
	register(store, 'app', 1)
	store.capture('app', payload('1'))
	store.capture('app', payload('2'))

	const count = changes.length

	store.setSchemaResult('app', '1', { entitiesOnly: false, parts: [], schemaState: 'valid' })

	expect(eids(store)).toEqual(['2'])
	expect(changes).toHaveLength(count)
})

const nameOf = (fields: Record<string, unknown>) => {
	store.capture('app', { eid: 'n', ...fields })

	return store.events()[0]?.name
}

describe('names', () => {
	it('names a ue event from its inner schema', () =>
		expect(
			nameOf({
				e: 'ue',
				ue_pr: JSON.stringify({
					data: { data: {}, schema: 'iglu:com.acme/add_to_cart/jsonschema/1-0-0' },
					schema: UNSTRUCT_EVENT_SCHEMA,
				}),
			})
		).toBe('add_to_cart'))

	it('names a base64 ue event from its inner schema', () => {
		const tracked = trackerCore({ base64: true }).track(
			buildSelfDescribingEvent({ event: { data: {}, schema: 'iglu:com.acme/add_to_cart/jsonschema/1-0-0' } })
		)

		expect(nameOf({ ...tracked })).toBe('add_to_cart')
	})

	it('names a ue event without a field ue', () => expect(nameOf({ e: 'ue' })).toBe('ue'))

	it('names a ue event with an undecodable field ue', () => expect(nameOf({ e: 'ue', ue_px: '***' })).toBe('ue'))

	it('names a ue event with a malformed field ue', () => expect(nameOf({ e: 'ue', ue_pr: '{}' })).toBe('ue'))

	it('names pv page_view', () => expect(nameOf({ e: 'pv' })).toBe('page_view'))

	it('names pp page_ping', () => expect(nameOf({ e: 'pp' })).toBe('page_ping'))

	it('names se from its category and action', () =>
		expect(nameOf({ e: 'se', se_ac: 'add', se_ca: 'cart' })).toBe('struct: cart / add'))

	it('names other events by e', () => expect(nameOf({ e: 'tr' })).toBe('tr'))
})
