import { buildSelfDescribingEvent } from '@snowplow/tracker-core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { close, listen, urlOf } from '../../test-support/local-server'
import type { DevTools } from '../../test-support/with-snowplow-dev-tools-harness'
import {
	ENTITY,
	startDevTools,
	startTrackerLikeReactNative,
	struct,
} from '../../test-support/with-snowplow-dev-tools-harness'

let dev: DevTools

beforeEach(async () => {
	dev = await startDevTools()
})

afterEach(async () => {
	await dev.close()
})

it.each([
	[200, 'delivered'],
	[500, 'retrying'],
	[400, 'failed'],
])('maps %i to %s', async (code, delivery) => {
	dev.respondWith(code)

	const { core } = startTrackerLikeReactNative(dev.wrap(dev.config()))

	core.track(struct())

	await vi.waitFor(() => expect(dev.deliveries()).toEqual([delivery]))
	expect(dev.store.events()[0]?.http?.status).toBe(code)
})

it('marks an unreachable collector as retrying', async () => {
	const unreachable = await listen(() => {})
	const url = urlOf(unreachable)

	await close(unreachable)

	const { core } = startTrackerLikeReactNative(dev.wrap(dev.config({ endpoint: url })))

	core.track(struct())

	await vi.waitFor(() => expect(dev.deliveries()).toEqual(['retrying']))
	expect(dev.store.events()[0]?.http?.message).toEqual(expect.any(String))
})

it('updates every event of a batch', async () => {
	const { core } = startTrackerLikeReactNative(dev.wrap(dev.config({ bufferSize: 3 })))

	core.track(struct('a'))
	core.track(struct('b'))

	expect(dev.deliveries()).toEqual(['queued', 'queued'])

	core.track(struct('c'))

	await vi.waitFor(() => expect(dev.deliveries()).toEqual(['delivered', 'delivered', 'delivered']))
	expect(dev.requests()).toHaveLength(1)
})

it('works with eventMethod get', async () => {
	const { core } = startTrackerLikeReactNative(dev.wrap(dev.config({ eventMethod: 'get' })))

	core.track(struct())

	await vi.waitFor(() => expect(dev.deliveries()).toEqual(['delivered']))
	expect(dev.requests()[0]?.method).toBe('GET')
})

it('captures base64 payloads', async () => {
	const { core } = startTrackerLikeReactNative(dev.wrap(dev.config({ encodeBase64: true })))

	core.track(
		buildSelfDescribingEvent({ event: { data: { name: 'ü' }, schema: 'iglu:com.acme/thing/jsonschema/1-0-0' } }),
		[ENTITY]
	)

	await vi.waitFor(() => expect(dev.deliveries()).toEqual(['delivered']))

	expect(dev.store.events()[0]?.payload).toMatchObject({ cx: expect.any(String), ue_px: expect.any(String) })
	expect(dev.store.events()[0]?.name).toBe('thing')
})
