import { type } from 'arktype'

import type { SnowplowEventMap } from '../shared/protocol'

import type { PanelConfig } from './registry/registry-list'

// Each decoder returns null for a payload that does not match: an older or broken panel must not reach the session.

const Config = type({ keys: 'Record<string, string>', registries: type({ name: 'string', url: 'string' }).array() })

const TestRequest = type({ requestId: 'string', url: 'string' })

const Empty = type('object')

export const decodeConfig = (payload: unknown): null | PanelConfig => {
	const decoded = Config(payload)

	return decoded instanceof type.errors ? null : decoded
}

export const decodeTestRequest = (payload: unknown): null | SnowplowEventMap['snowplow:test-registry'] => {
	const decoded = TestRequest(payload)

	return decoded instanceof type.errors ? null : decoded
}

// Clear and recheck carry nothing, so any object will do.
export const isEmptyMessage = (payload: unknown): boolean => !(Empty(payload) instanceof type.errors)
