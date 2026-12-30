import { beforeEach, expect, it } from 'vitest'

import type { EventStore } from './event-store'
import { createEventStore } from './event-store'

const payload = (eid: string, dtm: string): Record<string, unknown> => ({ dtm, e: 'pv', eid })

const eids = (store: EventStore) => store.events().map((event) => event.eid)

let store: EventStore

beforeEach(() => {
	store = createEventStore()
})

it('lists events by arrival across trackers, not by timestamp, as two trackers can stamp the same millisecond', () => {
	store.registerTracker({ endpoint: 'https://collector.test', maxEvents: 10, namespace: 'app', validation: false })
	store.registerTracker({ endpoint: 'https://collector.test', maxEvents: 10, namespace: 'web', validation: false })
	store.capture('web', payload('1', '2000'))
	store.capture('app', payload('2', '1000'))

	expect(eids(store)).toEqual(['2', '1'])
})

it('keeps the place of an event in the list and in eviction order when its delivery changes', () => {
	store.registerTracker({ endpoint: 'https://collector.test', maxEvents: 2, namespace: 'app', validation: false })
	store.capture('app', payload('1', '1000'))
	store.capture('app', payload('2', '1000'))
	store.settle('app', [payload('1', '1000')], { delivery: 'delivered', status: 200 })

	expect(eids(store)).toEqual(['2', '1'])

	store.capture('app', payload('3', '1000'))

	expect(eids(store)).toEqual(['3', '2'])
})
