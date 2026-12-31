import { buildSelfDescribingEvent, trackerCore } from '@snowplow/tracker-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { UNSTRUCT_EVENT_SCHEMA } from '../../shared/payload-fields'

import type { EventStore } from './event-store'
import { createEventStore } from './event-store'

let store: EventStore

beforeEach(() => {
	store = createEventStore()
	store.registerTracker({ endpoint: 'https://collector.test', maxEvents: 10, namespace: 'app', validation: true })
})

const timestampOf = (fields: Record<string, unknown>) => {
	store.capture('app', { e: 'se', eid: 't', ...fields })

	return store.events()[0]?.timestamp
}

describe('timestamps', () => {
	afterEach(() => {
		vi.useRealTimers()
	})

	it('falls back to stm when dtm is not a number', () => expect(timestampOf({ dtm: 'soon', stm: '2000' })).toBe(2000))

	it('falls back to stm when dtm is empty', () => expect(timestampOf({ dtm: '', stm: '2000' })).toBe(2000))

	it('falls back to the current time without dtm or stm', () => {
		vi.useFakeTimers()
		vi.setSystemTime(5000)

		expect(timestampOf({})).toBe(5000)
	})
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

	it('names an event without e unknown', () => expect(nameOf({})).toBe('unknown'))
})
