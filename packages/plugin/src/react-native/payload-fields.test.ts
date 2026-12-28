import { buildSelfDescribingEvent, trackerCore } from '@snowplow/tracker-core'
import { beforeEach, expect, it, vi } from 'vitest'

import { CONTEXTS_SCHEMA, readEntities, readEvent } from './payload-fields'

const entity = { data: { id: 'p-1' }, schema: 'iglu:com.acme/product/jsonschema/1-0-0' }

const track = (base64: boolean, data: Record<string, unknown>): Record<string, unknown> => {
	const payload = trackerCore({ base64 }).track(
		buildSelfDescribingEvent({ event: { data, schema: 'iglu:com.acme/add_to_cart/jsonschema/1-0-0' } }),
		[entity]
	)

	if (payload === undefined) {
		throw new Error('tracker-core skipped the event')
	}

	return payload
}

// Hermes has no TextDecoder, so decoding must not depend on it.
// oxlint-disable-next-line unicorn/no-useless-undefined -- the global must be undefined, as it is on Hermes
beforeEach(() => vi.stubGlobal('TextDecoder', undefined))

it('unwraps ue_pr and co', () => {
	const payload = track(false, { title: 'Mug' })

	expect(payload).toHaveProperty('ue_pr')
	expect(payload).toHaveProperty('co')
	expect(readEvent(payload)).toEqual({
		kind: 'ok',
		value: { data: { title: 'Mug' }, schema: 'iglu:com.acme/add_to_cart/jsonschema/1-0-0' },
	})
	expect(readEntities(payload)).toEqual({ kind: 'ok', value: [entity] })
})

it('unwraps ue_px and cx, including emoji and accents', () => {
	const payload = track(true, { title: 'Caffè ☕' })

	expect(payload).toHaveProperty('ue_px')
	expect(payload).toHaveProperty('cx')
	expect(readEvent(payload)).toEqual({
		kind: 'ok',
		value: { data: { title: 'Caffè ☕' }, schema: 'iglu:com.acme/add_to_cart/jsonschema/1-0-0' },
	})
	expect(readEntities(payload)).toEqual({ kind: 'ok', value: [entity] })
})

it('decodes unpadded base64url with - and _', () => {
	// {"schema":CONTEXTS_SCHEMA,"data":[{"schema":"iglu:com.acme/x/jsonschema/1-0-0","data":{"v":"~~~?"}}]}
	const cx =
		'eyJzY2hlbWEiOiJpZ2x1OmNvbS5zbm93cGxvd2FuYWx5dGljcy5zbm93cGxvdy9jb250ZXh0cy9qc29uc2NoZW1hLzEtMC0wIiwiZGF0YSI6W3sic2NoZW1hIjoiaWdsdTpjb20uYWNtZS94L2pzb25zY2hlbWEvMS0wLTAiLCJkYXRhIjp7InYiOiJ-fn4_In19XX0'

	expect(readEntities({ cx })).toEqual({
		kind: 'ok',
		value: [{ data: { v: '~~~?' }, schema: 'iglu:com.acme/x/jsonschema/1-0-0' }],
	})
})

it('reports invalid UTF-8 as undecodable', () => expect(readEntities({ cx: 'ww' })).toEqual({ kind: 'undecodable' }))

it('reports characters atob rejects as undecodable', () =>
	expect(readEvent({ ue_px: '***' })).toEqual({ kind: 'undecodable' }))

it('reports invalid JSON as undecodable', () => expect(readEvent({ ue_pr: '{' })).toEqual({ kind: 'undecodable' }))

it('reports an envelope with the wrong schema as malformed', () =>
	expect(readEvent({ ue_pr: '{"schema":"iglu:com.acme/x/jsonschema/1-0-0","data":{}}' })).toEqual({
		kind: 'malformed',
	}))

it('reports contexts data that is not an array as malformed', () =>
	expect(readEntities({ co: JSON.stringify({ data: {}, schema: CONTEXTS_SCHEMA }) })).toEqual({
		kind: 'malformed',
	}))

it('reports an envelope with a key beside schema and data as malformed', () =>
	expect(readEntities({ co: JSON.stringify({ data: [], extra: 1, schema: CONTEXTS_SCHEMA }) })).toEqual({
		kind: 'malformed',
	}))

it('reports an envelope that is not an object as malformed', () =>
	expect(readEntities({ co: '[]' })).toEqual({ kind: 'malformed' }))

it('returns an empty list for an empty contexts array', () =>
	expect(readEntities({ co: JSON.stringify({ data: [], schema: CONTEXTS_SCHEMA }) })).toEqual({
		kind: 'ok',
		value: [],
	}))

it('reports a missing field as absent', () => {
	expect(readEvent({ e: 'ue' })).toEqual({ kind: 'absent' })
	expect(readEntities({ e: 'se' })).toEqual({ kind: 'absent' })
})
