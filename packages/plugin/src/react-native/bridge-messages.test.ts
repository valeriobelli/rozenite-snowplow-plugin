import { expect, it } from 'vitest'

import { decodeConfig, decodeTestRequest, isEmptyMessage } from './bridge-messages'

it('decodes the config the panel sends', () => {
	const config = {
		keys: { 'https://iglu.example.com': 'key' },
		registries: [{ name: 'Acme', url: 'https://iglu.example.com' }],
	}

	expect(decodeConfig(config)).toEqual(config)
})

it.each([null, {}, { keys: {} }, { keys: { a: 1 }, registries: [] }, { keys: {}, registries: [{ name: 'Acme' }] }])(
	'returns null for a config an older or broken panel sends: %j',
	(payload) => expect(decodeConfig(payload)).toBeNull()
)

it('decodes the registry test request the panel sends', () => {
	const request = { requestId: 'r1', url: 'https://iglu.example.com' }

	expect(decodeTestRequest(request)).toEqual(request)
})

it.each([null, {}, { requestId: 'r1' }, { requestId: 1, url: 'https://iglu.example.com' }])(
	'returns null for a registry test request an older or broken panel sends: %j',
	(payload) => expect(decodeTestRequest(payload)).toBeNull()
)

it.each([{}, { extra: 1 }])('accepts any object for a message that carries nothing: %j', (payload) =>
	expect(isEmptyMessage(payload)).toBe(true)
)

it.each([null, 'clear', 1])('rejects a non-object for a message that carries nothing: %j', (payload) =>
	expect(isEmptyMessage(payload)).toBe(false)
)
