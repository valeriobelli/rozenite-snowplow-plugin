import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { DEFAULT_MAX_EVENTS } from '../../shared/constants'
import type { DevTools } from '../../test-support/with-snowplow-dev-tools-harness'
import { startDevTools, startTrackerLikeReactNative, struct } from '../../test-support/with-snowplow-dev-tools-harness'

import type { EventStore } from './event-store'
import { createEventStore } from './event-store'
import { createWrapper } from './with-snowplow-dev-tools'

let dev: DevTools

const failing = (): never => {
	throw new Error('boom')
}

beforeEach(async () => {
	dev = await startDevTools()
})

afterEach(async () => {
	await dev.close()
})

it('does nothing the second time a config is wrapped', () => {
	const wrapped = dev.wrap(dev.config(), { registries: [{ name: 'a', url: 'https://a.test' }] })

	expect(dev.wrap(wrapped)).toBe(wrapped)
	expect(wrapped.plugins).toHaveLength(1)
	expect(dev.onRegistries).toHaveBeenCalledTimes(1)
})

it('registers the tracker with its options', () => {
	const registerTracker = vi.spyOn(dev.store, 'registerTracker')
	const registries = [{ name: 'Acme', url: 'https://iglu.acme.test' }]

	dev.wrap(dev.config())
	dev.wrap(dev.config({ namespace: 'other' }), { maxEvents: 5, registries, validation: false })

	expect(registerTracker.mock.calls).toEqual([
		[{ endpoint: dev.endpoint, maxEvents: DEFAULT_MAX_EVENTS, namespace: 'app', validation: true }],
		[{ endpoint: dev.endpoint, maxEvents: 5, namespace: 'other', validation: false }],
	])

	expect(dev.onRegistries.mock.calls).toEqual([[registries]])
})

it('never throws into the app', async () => {
	const broken: EventStore = { ...createEventStore(), capture: failing, registerTracker: failing, settle: failing }
	const onRequestSuccess = vi.fn<(batch: Record<string, unknown>[], response: Response) => void>()
	const brokenWrap = createWrapper({ onRegistries: failing, store: broken })
	const wrapped = brokenWrap(dev.config({ onRequestSuccess }), { registries: [] })
	const { core } = startTrackerLikeReactNative(wrapped)

	const payloadJsonCannotCopy = { e: 'se', eid: 'x', huge: 1n }

	expect(() => dev.wrap(dev.config()).plugins?.[0]?.afterTrack?.(payloadJsonCannotCopy)).not.toThrow()
	expect(core.track(struct())).toBeDefined()

	await vi.waitFor(() => expect(onRequestSuccess).toHaveBeenCalledTimes(1))
	expect(dev.requests()).toHaveLength(1)
	expect(() => wrapped.onRequestFailure?.({ events: [], willRetry: false })).not.toThrow()
})
