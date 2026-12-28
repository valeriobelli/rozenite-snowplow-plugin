import { expect, it } from 'vitest'

import type { CapturedEvent } from '../shared/types'

import { toExport } from './export'

const EVENT: CapturedEvent = {
	delivery: 'delivered',
	eid: 'eid-1',
	entitiesOnly: false,
	name: 'page_view',
	namespace: 'app',
	parts: [
		{
			errors: [],
			ignoredKeywords: [],
			index: 0,
			kind: 'event',
			registry: 'Acme',
			schema: 'iglu:com.acme/a/jsonschema/1-0-0',
			state: 'valid',
		},
	],
	payload: { e: 'pv' },
	previousSession: false,
	schemaState: 'valid',
	timestamp: 1,
}

it('exports events without registries or keys', () => {
	// Extra fields an older or newer app could add must not slip into the file.
	const leaky = { ...EVENT, keys: { 'https://a.b': 'secret' }, registries: [{ url: 'https://a.b' }] }
	const exported = toExport([leaky])

	expect(exported).not.toContain('secret')
	expect(exported).not.toContain('registries')
	expect(JSON.parse(exported)).toEqual([EVENT])
})
