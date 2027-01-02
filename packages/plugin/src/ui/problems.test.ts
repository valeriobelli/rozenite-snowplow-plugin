import { expect, it } from 'vitest'

import type { CapturedEvent, DeliveryState, SchemaState } from '../shared/types'

import { filterEvents, pendingCounts } from './problems'

const event = (overrides: Partial<CapturedEvent> = {}): CapturedEvent => ({
	delivery: 'delivered',
	eid: 'eid-1',
	entitiesOnly: false,
	name: 'page_view',
	namespace: 'app',
	parts: [],
	payload: {},
	previousSession: false,
	schemaState: 'valid',
	timestamp: 1,
	...overrides,
})

const ALL = { namespace: null, problemsOnly: false, text: '' }

const PROBLEMS = { ...ALL, problemsOnly: true }

const withSchema = (eid: string, schemaState: SchemaState) => event({ eid, schemaState })

const withDelivery = (eid: string, delivery: DeliveryState) => event({ delivery, eid })

const eids = (events: CapturedEvent[]) => events.map(({ eid }) => eid)

it('counts invalid, not-found, unverifiable, failed and retrying as problems', () => {
	const events = [
		withSchema('invalid', 'invalid'),
		withSchema('not-found', 'not-found'),
		withSchema('unverifiable', 'unverifiable'),
		withDelivery('failed', 'failed'),
		withDelivery('retrying', 'retrying'),
		withSchema('valid', 'valid'),
		withSchema('no-schema', 'no-schema'),
		withDelivery('queued', 'queued'),
		event({ eid: 'off', schemaState: null }),
	]

	expect(eids(filterEvents(events, PROBLEMS))).toEqual(['invalid', 'not-found', 'unverifiable', 'failed', 'retrying'])
	expect(filterEvents(events, ALL)).toHaveLength(events.length)
})

it('leaves not-checked and checking out of problems, and counts them', () => {
	const events = [
		withSchema('a', 'checking'),
		withSchema('b', 'not-checked'),
		withSchema('c', 'not-checked'),
		withSchema('d', 'valid'),
	]

	expect(filterEvents(events, PROBLEMS)).toEqual([])
	expect(pendingCounts(events)).toEqual({ checking: 1, notChecked: 2 })
})

it('searches name, schema and eid', () => {
	const events = [
		event({ eid: 'by-name', name: 'Add_To_Cart' }),
		event({
			eid: 'by-schema',
			parts: [
				{
					errors: [],
					ignoredKeywords: [],
					index: 0,
					kind: 'entity',
					schema: 'iglu:com.acme/basket/jsonschema/1-0-0',
					state: 'valid',
				},
			],
		}),
		event({ eid: 'f00d-cafe' }),
		event({ eid: 'other' }),
	]

	expect(eids(filterEvents(events, { ...ALL, text: 'add_to' }))).toEqual(['by-name'])
	expect(eids(filterEvents(events, { ...ALL, text: 'com.acme/BASKET' }))).toEqual(['by-schema'])
	expect(eids(filterEvents(events, { ...ALL, text: ' cafe ' }))).toEqual(['f00d-cafe'])
	expect(filterEvents(events, { ...ALL, text: '  ' })).toHaveLength(4)
})

it('filters by tracker namespace', () => {
	const events = [event({ eid: 'a', namespace: 'app' }), event({ eid: 'b', namespace: 'web' })]

	expect(eids(filterEvents(events, { ...ALL, namespace: 'web' }))).toEqual(['b'])
})
