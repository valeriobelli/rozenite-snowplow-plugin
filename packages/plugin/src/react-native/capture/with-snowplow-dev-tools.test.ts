import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

import type { CorePlugin, EmitterConfiguration, RequestFailure } from '@snowplow/tracker-core'
import { buildSelfDescribingEvent, buildStructEvent, newEmitter, trackerCore } from '@snowplow/tracker-core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { DEFAULT_MAX_EVENTS } from '../../shared/constants'

import type { EventStore } from './event-store'
import { createEventStore } from './event-store'
import { createWrapper } from './with-snowplow-dev-tools'

interface CollectorRequest {
	body: string
	method: string
	url: string
}

interface TestConfig extends EmitterConfiguration {
	encodeBase64?: boolean
	namespace: string
	plugins?: CorePlugin[]
}

const ENTITY = { data: { id: 'café ☕' }, schema: 'iglu:com.acme/entity/jsonschema/1-0-0' }

let server: Server
let endpoint: string
let status: number
let requests: CollectorRequest[]
let store: EventStore
let onRegistries: ReturnType<typeof vi.fn<(registries: { name: string; url: string }[]) => void>>
let wrap: ReturnType<typeof createWrapper>

const listen = (handler: (request: IncomingMessage, response: ServerResponse) => void) =>
	new Promise<Server>((resolve) => {
		const created = createServer(handler)

		created.listen(0, '127.0.0.1', () => resolve(created))
	})

const close = (closing: Server) =>
	new Promise<void>((resolve) => {
		closing.closeAllConnections()
		closing.close(() => resolve())
	})

const urlOf = (listening: Server) => {
	const address: AddressInfo | null | string = listening.address()

	return typeof address === 'object' && address !== null ? `http://127.0.0.1:${address.port}` : ''
}

const failing = (): never => {
	throw new Error('boom')
}

beforeEach(async () => {
	status = 200
	requests = []
	server = await listen((request, response) => {
		const chunks: Buffer[] = []

		request.on('data', (chunk: Buffer) => {
			chunks.push(chunk)
		})
		request.on('end', () => {
			requests.push({ body: Buffer.concat(chunks).toString(), method: request.method ?? '', url: request.url ?? '' })
			response.writeHead(status, { 'access-control-allow-origin': '*' })
			response.end()
		})
	})
	endpoint = urlOf(server)
	store = createEventStore()
	onRegistries = vi.fn<(registries: { name: string; url: string }[]) => void>()
	wrap = createWrapper({ onRegistries, store })
})

afterEach(async () => {
	await close(server)
})

// Mirrors how the React Native tracker builds its core: the callback feeds the emitter, then config plugins are added in order.
const startTracker = (config: TestConfig) => {
	const emitter = newEmitter({ connectionTimeout: 1000, ...config })
	const core = trackerCore({
		base64: config.encodeBase64 ?? false,
		callback: (builder) => {
			void emitter.input(builder.build())
		},
	})

	config.plugins?.forEach((plugin) => core.addPlugin({ plugin }))

	return { core, emitter }
}

const config = (extra: Partial<TestConfig> = {}): TestConfig => ({ endpoint, namespace: 'app', ...extra })

const struct = (action = 'add') => buildStructEvent({ action, category: 'cart' })

const deliveries = () => store.events().map((event) => event.delivery)

it.each([
	[200, 'delivered'],
	[500, 'retrying'],
	[400, 'failed'],
])('maps %i to %s', async (code, delivery) => {
	status = code

	const { core } = startTracker(wrap(config()))

	core.track(struct())

	await vi.waitFor(() => expect(deliveries()).toEqual([delivery]))
	expect(store.events()[0]?.http?.status).toBe(code)
})

it('marks an unreachable collector as retrying', async () => {
	const unreachable = await listen(() => {})
	const url = urlOf(unreachable)

	await close(unreachable)

	const { core } = startTracker(wrap(config({ endpoint: url })))

	core.track(struct())

	await vi.waitFor(() => expect(deliveries()).toEqual(['retrying']))
	expect(store.events()[0]?.http?.message).toEqual(expect.any(String))
})

it('updates every event of a batch', async () => {
	const { core } = startTracker(wrap(config({ bufferSize: 3 })))

	core.track(struct('a'))
	core.track(struct('b'))

	expect(deliveries()).toEqual(['queued', 'queued'])

	core.track(struct('c'))

	await vi.waitFor(() => expect(deliveries()).toEqual(['delivered', 'delivered', 'delivered']))
	expect(requests).toHaveLength(1)
})

it('works with eventMethod get', async () => {
	const { core } = startTracker(wrap(config({ eventMethod: 'get' })))

	core.track(struct())

	await vi.waitFor(() => expect(deliveries()).toEqual(['delivered']))
	expect(requests[0]?.method).toBe('GET')
})

it('captures base64 payloads', async () => {
	const { core } = startTracker(wrap(config({ encodeBase64: true })))

	core.track(
		buildSelfDescribingEvent({ event: { data: { name: 'ü' }, schema: 'iglu:com.acme/thing/jsonschema/1-0-0' } }),
		[ENTITY]
	)

	await vi.waitFor(() => expect(deliveries()).toEqual(['delivered']))

	expect(store.events()[0]?.payload).toMatchObject({ cx: expect.any(String), ue_px: expect.any(String) })
	expect(store.events()[0]?.name).toBe('thing')
})

// Records exactly what the emitter hands to the wrapped callbacks, to compare identities with what the app gets.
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
	const settle = vi.spyOn(store, 'settle')
	const wrapped = wrap(
		config({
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
	const { core } = startTracker(recording)

	core.track(struct())

	await vi.waitFor(() => expect(onRequestSuccess).toHaveBeenCalledTimes(1))

	expect(onRequestSuccess.mock.calls[0]?.[0]).toBe(emitted.success[0]?.[0])
	expect(onRequestSuccess.mock.calls[0]?.[1]).toBe(emitted.success[0]?.[1])
	expect(onRequestSuccess.mock.calls[0]?.[1]).toBeInstanceOf(Response)
	expect(settle.mock.calls[0]?.[1]).toBe(emitted.success[0]?.[0])

	status = 500
	core.track(struct('b'))

	await vi.waitFor(() => expect(onRequestFailure).toHaveBeenCalledTimes(1))

	expect(onRequestFailure.mock.calls[0]?.[0]).toBe(emitted.failure[0]?.[0])
	expect(onRequestFailure.mock.calls[0]?.[1]).toBe(emitted.failure[0]?.[1])
	expect(settle.mock.calls[1]?.[1]).toBe(onRequestFailure.mock.calls[0]?.[0].events)
	expect(onRequestFailure.mock.calls[0]?.[0]).toMatchObject({ status: 500, willRetry: true })
	expect(seen).toHaveLength(2)
})

it('keeps the app plugins and puts its own first', () => {
	const first: CorePlugin = { contexts: () => [] }
	const second: CorePlugin = { afterTrack: () => {} }
	const wrapped = wrap(config({ plugins: [first, second] }))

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

	startTracker(wrap(config({ plugins: [activating] })))

	expect(store.events().map(({ name }) => name)).toEqual(['struct: cart / install'])
})

it('sees entities added by a later plugin', () => {
	const entities: CorePlugin = { contexts: () => [ENTITY] }
	const { core } = startTracker(wrap(config({ plugins: [entities] })))

	core.track(struct())

	expect(store.events()[0]?.payload.co).toContain('iglu:com.acme/entity/jsonschema/1-0-0')
})

it('does nothing the second time a config is wrapped', () => {
	const wrapped = wrap(config(), { registries: [{ name: 'a', url: 'https://a.test' }] })

	expect(wrap(wrapped)).toBe(wrapped)
	expect(wrapped.plugins).toHaveLength(1)
	expect(onRegistries).toHaveBeenCalledTimes(1)
})

it('registers the tracker with its options', () => {
	const registerTracker = vi.spyOn(store, 'registerTracker')
	const registries = [{ name: 'Acme', url: 'https://iglu.acme.test' }]

	wrap(config())
	wrap(config({ namespace: 'other' }), { maxEvents: 5, registries, validation: false })

	expect(registerTracker.mock.calls).toEqual([
		[{ endpoint, maxEvents: DEFAULT_MAX_EVENTS, namespace: 'app', validation: true }],
		[{ endpoint, maxEvents: 5, namespace: 'other', validation: false }],
	])
	expect(onRegistries.mock.calls).toEqual([[registries]])
})

it('never throws into the app', async () => {
	const broken: EventStore = { ...createEventStore(), capture: failing, registerTracker: failing, settle: failing }
	const onRequestSuccess = vi.fn<(batch: Record<string, unknown>[], response: Response) => void>()
	const brokenWrap = createWrapper({ onRegistries: failing, store: broken })
	const wrapped = brokenWrap(config({ onRequestSuccess }), { registries: [] })
	const { core } = startTracker(wrapped)

	// The real store copies payloads through JSON, which throws on a BigInt.
	expect(() => wrap(config()).plugins?.[0]?.afterTrack?.({ e: 'se', eid: 'x', huge: 1n })).not.toThrow()
	expect(core.track(struct())).toBeDefined()

	await vi.waitFor(() => expect(onRequestSuccess).toHaveBeenCalledTimes(1))
	expect(requests).toHaveLength(1)
	expect(() => wrapped.onRequestFailure?.({ events: [], willRetry: false })).not.toThrow()
})
