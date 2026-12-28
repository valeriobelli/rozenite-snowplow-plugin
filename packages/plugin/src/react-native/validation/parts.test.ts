import type { SelfDescribingJson } from '@snowplow/tracker-core'
import { buildSelfDescribingEvent, buildStructEvent, trackerCore } from '@snowplow/tracker-core'
import { expect, it } from 'vitest'

import { CONTEXTS_SCHEMA, UNSTRUCT_EVENT_SCHEMA } from '../payload-fields'

import { extractParts, formatIgluUri, parseIgluUri } from './parts'

const CART = 'iglu:com.acme/add_to_cart/jsonschema/1-0-0'

const PRODUCT = 'iglu:com.acme/product/jsonschema/1-0-0'

const USER = 'iglu:com.acme/user/jsonschema/2-1-3'

const cartKey = { format: 'jsonschema', name: 'add_to_cart', vendor: 'com.acme', version: [1, 0, 0] }

const productKey = { format: 'jsonschema', name: 'product', vendor: 'com.acme', version: [1, 0, 0] }

const userKey = { format: 'jsonschema', name: 'user', vendor: 'com.acme', version: [2, 1, 3] }

const checked = (payload: Record<string, unknown> | undefined) => {
	if (payload === undefined) {
		throw new Error('tracker-core skipped the event')
	}

	return payload
}

const trackSelfDescribing = (
	event: SelfDescribingJson,
	entities: SelfDescribingJson[] = [],
	base64 = false
): Record<string, unknown> => checked(trackerCore({ base64 }).track(buildSelfDescribingEvent({ event }), entities))

// tracker-core's types forbid these shapes, so they replace the contexts of a real payload.
const withContexts = (items: unknown[]) => ({
	...trackSelfDescribing({ data: {}, schema: CART }),
	co: JSON.stringify({ data: items, schema: CONTEXTS_SCHEMA }),
})

it.each(['iglu:com.acme/add_to_cart/jsonschema/1-0-0', 'iglu:com.acme-x/a/jsonschema/12-3-4'])('accepts %s', (uri) =>
	expect(parseIgluUri(uri)).not.toBeNull()
)

it('formats a key back into its URI', () =>
	expect(formatIgluUri({ format: 'jsonschema', name: 'a', vendor: 'com.acme-x', version: [12, 3, 4] })).toBe(
		'iglu:com.acme-x/a/jsonschema/12-3-4'
	))

it('splits the URI into its parts', () =>
	expect(parseIgluUri('iglu:com.acme-x/a/jsonschema/12-3-4')).toEqual({
		format: 'jsonschema',
		name: 'a',
		vendor: 'com.acme-x',
		version: [12, 3, 4],
	}))

it.each([
	'com.acme/a/jsonschema/1-0-0',
	'iglu:com.acme/a/jsonschema/0-0-0',
	'iglu:com.acme/a/jsonschema/1.0.0',
	'iglu:com.acme/a/1-0-0',
	undefined,
])('rejects %s', (uri) => expect(parseIgluUri(uri)).toBeNull())

it.each([
	'iglu:com.acme/a.b/jsonschema/1-0-0',
	'iglu:com.acme/a/json.schema/1-0-0',
	'iglu:com acme/a/jsonschema/1-0-0',
	`iglu:${'v'.repeat(129)}/a/jsonschema/1-0-0`,
	'iglu:com.acme/a/jsonschema/01-0-0',
	'iglu:com.acme/a/jsonschema/1-0-0/x',
	42,
])('rejects %s too', (uri) => expect(parseIgluUri(uri)).toBeNull())

it('takes the event part from inside the unstruct_event envelope', () => {
	const payload = trackSelfDescribing({ data: { sku: 'mug' }, schema: CART })

	expect(payload.ue_pr).toContain(UNSTRUCT_EVENT_SCHEMA)
	expect(extractParts(payload)).toEqual([
		{ data: { sku: 'mug' }, index: 0, key: cartKey, kind: 'event', ok: true, uri: CART },
	])
})

it('takes one entity part per item of the contexts envelope', () => {
	const payload = trackSelfDescribing({ data: { sku: 'mug' }, schema: CART }, [
		{ data: { id: 'p-1' }, schema: PRODUCT },
		{ data: { id: 'u-1' }, schema: USER },
	])

	expect(payload.co).toContain(CONTEXTS_SCHEMA)
	expect(extractParts(payload)).toEqual([
		{ data: { sku: 'mug' }, index: 0, key: cartKey, kind: 'event', ok: true, uri: CART },
		{ data: { id: 'p-1' }, index: 0, key: productKey, kind: 'entity', ok: true, uri: PRODUCT },
		{ data: { id: 'u-1' }, index: 1, key: userKey, kind: 'entity', ok: true, uri: USER },
	])
})

it('reads ue_px and cx built with base64: true', () => {
	const payload = trackSelfDescribing(
		{ data: { title: 'Caffè ☕' }, schema: CART },
		[{ data: { id: 'p-1' }, schema: PRODUCT }],
		true
	)

	expect(payload).toHaveProperty('ue_px')
	expect(payload).toHaveProperty('cx')
	expect(extractParts(payload)).toEqual([
		{ data: { title: 'Caffè ☕' }, index: 0, key: cartKey, kind: 'event', ok: true, uri: CART },
		{ data: { id: 'p-1' }, index: 0, key: productKey, kind: 'entity', ok: true, uri: PRODUCT },
	])
})

it('flags an entity with a key beside schema and data', () => {
	// A variable, not a literal, so TypeScript allows the extra key as an app could pass it.
	const withExtra = { data: { id: 'p-1' }, extra: 1, schema: PRODUCT }
	const payload = trackSelfDescribing({ data: {}, schema: CART }, [withExtra])

	expect(extractParts(payload)).toContainEqual({
		index: 0,
		kind: 'entity',
		ok: false,
		reason: 'unexpected property "extra"',
		uri: PRODUCT,
	})
})

it('flags a part without data', () => {
	expect(extractParts(withContexts([{ schema: PRODUCT }]))).toContainEqual({
		index: 0,
		kind: 'entity',
		ok: false,
		reason: 'missing "data"',
		uri: PRODUCT,
	})
})

it('flags a part without a schema', () =>
	expect(extractParts(withContexts([{ data: {} }]))).toContainEqual({
		index: 0,
		kind: 'entity',
		ok: false,
		reason: 'missing "schema"',
		uri: null,
	}))

it('flags a schema that is not a string', () =>
	expect(extractParts(withContexts([{ data: {}, schema: 42 }]))).toContainEqual({
		index: 0,
		kind: 'entity',
		ok: false,
		reason: '"schema" is not a string',
		uri: null,
	}))

it('runs the shape check on the event part', () => {
	const payload = trackSelfDescribing({ data: {}, schema: CART })
	const ue_pr = JSON.stringify({ data: { data: {}, extra: 1, schema: CART }, schema: UNSTRUCT_EVENT_SCHEMA })

	expect(extractParts({ ...payload, ue_pr })).toEqual([
		{ index: 0, kind: 'event', ok: false, reason: 'unexpected property "extra"', uri: CART },
	])
})

it('flags a malformed Iglu URI', () => {
	const payload = trackSelfDescribing({ data: {}, schema: 'iglu:com.acme/add_to_cart/jsonschema/1.0.0' })

	expect(extractParts(payload)).toEqual([
		{
			index: 0,
			kind: 'event',
			ok: false,
			reason: 'malformed schema reference',
			uri: 'iglu:com.acme/add_to_cart/jsonschema/1.0.0',
		},
	])
})

it('flags a part that is not an object', () => {
	expect(extractParts(withContexts(['oops']))).toContainEqual({
		index: 0,
		kind: 'entity',
		ok: false,
		reason: 'not a self-describing JSON object',
		uri: null,
	})
})

it('flags JSON that cannot be decoded', () => {
	expect(extractParts({ e: 'ue', ue_px: '***' })).toEqual([
		{ index: 0, kind: 'event', ok: false, reason: 'cannot decode the event data', uri: null },
	])
	expect(extractParts({ co: '{', e: 'se' })).toEqual([
		{ index: 0, kind: 'entity', ok: false, reason: 'cannot decode the entities', uri: null },
	])
})

it('rejects an envelope with the wrong outer schema', () => {
	const payload = trackSelfDescribing({ data: {}, schema: CART })
	const ue_pr = JSON.stringify({ data: { data: {}, schema: CART }, schema: CART })

	expect(extractParts({ ...payload, ue_pr })).toEqual([
		{ index: 0, kind: 'event', ok: false, reason: 'malformed event envelope', uri: null },
	])
})

it('flags contexts data that is not an array', () =>
	expect(extractParts({ co: JSON.stringify({ data: {}, schema: CONTEXTS_SCHEMA }), e: 'se' })).toEqual([
		{ index: 0, kind: 'entity', ok: false, reason: 'malformed entities envelope', uri: null },
	]))

it('returns no parts for an empty contexts array', () =>
	expect(extractParts({ co: JSON.stringify({ data: [], schema: CONTEXTS_SCHEMA }), e: 'se' })).toEqual([]))

it('returns the entities only for a structured event', () => {
	const payload = checked(
		trackerCore({ base64: false }).track(buildStructEvent({ action: 'add', category: 'cart' }), [
			{ data: { id: 'p-1' }, schema: PRODUCT },
		])
	)

	expect(payload.e).toBe('se')
	expect(extractParts(payload)).toEqual([
		{ data: { id: 'p-1' }, index: 0, key: productKey, kind: 'entity', ok: true, uri: PRODUCT },
	])
})

it('flags a ue event with no data at all', () => {
	const payload = trackSelfDescribing({ data: {}, schema: CART })
	const { ue_pr: _dropped, ...withoutData } = payload

	expect(withoutData.e).toBe('ue')
	expect(extractParts(withoutData)).toEqual([
		{ index: 0, kind: 'event', ok: false, reason: 'missing the event data', uri: null },
	])
})
