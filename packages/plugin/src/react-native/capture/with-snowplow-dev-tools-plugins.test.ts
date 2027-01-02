import type { CorePlugin, RequestFailure } from '@snowplow/tracker-core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { nthCall } from '../../test-support/nth-call'
import type { DevTools, TestConfig } from '../../test-support/with-snowplow-dev-tools-harness'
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

const recordEmitted = (wrapped: TestConfig) => {
	const emitted: { failure: unknown[][]; success: unknown[][] } = { failure: [], success: [] }

	const recording: TestConfig = {
		...wrapped,
		onRequestFailure: (failure, response) => {
			emitted.failure.push([failure, response])
			wrapped.onRequestFailure?.(failure, response)
		},
		onRequestSuccess: (batch, response) => {
			emitted.success.push([batch, response])
			wrapped.onRequestSuccess?.(batch, response)
		},
	}

	return { emitted, recording }
}

it('calls the callbacks the app already had, with the same arguments', async () => {
	const seen: unknown[][] = []
	const onRequestSuccess = vi.fn<(batch: Record<string, unknown>[], response: Response) => void>()
	const onRequestFailure = vi.fn<(failure: RequestFailure, response?: Response) => void>()
	const settle = vi.spyOn(dev.store, 'settle')

	const wrapped = dev.wrap(
		dev.config({
			onRequestFailure,
			onRequestSuccess,
			plugins: [
				{
					afterTrack: (payload) => {
						seen.push([payload])
					},
				},
			],
		})
	)

	const { emitted, recording } = recordEmitted(wrapped)
	const { core } = startTrackerLikeReactNative(recording)

	core.track(struct())

	await vi.waitFor(() => expect(onRequestSuccess).toHaveBeenCalledTimes(1))

	const [batch, response] = nthCall(onRequestSuccess.mock.calls, 0)

	expect(batch).toBe(nthCall(emitted.success, 0)[0])
	expect(response).toBe(nthCall(emitted.success, 0)[1])
	expect(response).toBeInstanceOf(Response)
	expect(nthCall(settle.mock.calls, 0)[1]).toBe(batch)

	dev.respondWith(500)
	core.track(struct('b'))

	await vi.waitFor(() => expect(onRequestFailure).toHaveBeenCalledTimes(1))

	const [failure, failureResponse] = nthCall(onRequestFailure.mock.calls, 0)

	expect(failure).toBe(nthCall(emitted.failure, 0)[0])
	expect(failureResponse).toBe(nthCall(emitted.failure, 0)[1])
	expect(nthCall(settle.mock.calls, 1)[1]).toBe(failure.events)
	expect(failure).toMatchObject({ status: 500, willRetry: true })
	expect(seen).toHaveLength(2)
})

it('keeps the app plugins and puts its own first', () => {
	const first: CorePlugin = { contexts: () => [] }
	const second: CorePlugin = { afterTrack: () => {} }
	const wrapped = dev.wrap(dev.config({ plugins: [first, second] }))

	expect(wrapped.plugins).toHaveLength(3)
	expect(wrapped.plugins?.[0]?.afterTrack).toEqual(expect.any(Function))
	expect(wrapped.plugins?.slice(1)).toEqual([first, second])
	expect(wrapped.plugins?.[1]).toBe(first)
})

it('captures an event tracked by an app plugin while it activates', () => {
	const activating: CorePlugin = {
		activateCorePlugin: (core) => {
			core.track(struct('install'))
		},
	}

	startTrackerLikeReactNative(dev.wrap(dev.config({ plugins: [activating] })))

	expect(dev.store.events().map(({ name }) => name)).toEqual(['struct: cart / install'])
})

it('sees entities added by a later plugin', () => {
	const entities: CorePlugin = { contexts: () => [ENTITY] }
	const { core } = startTrackerLikeReactNative(dev.wrap(dev.config({ plugins: [entities] })))

	core.track(struct())

	expect(dev.store.events()[0]?.payload.co).toContain('iglu:com.acme/entity/jsonschema/1-0-0')
})
