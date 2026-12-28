// @vitest-environment happy-dom
import type { RozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { getRozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { connectFakePair, RozeniteChannelProvider } from '@rozenite/testing'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { PLUGIN_ID } from '../shared/constants'
import type { SnowplowEventMap } from '../shared/protocol'
import type { CapturedEvent } from '../shared/types'

import { useDevice } from './use-device'

type Snapshot = SnowplowEventMap['snowplow:snapshot']

type Kind = keyof SnowplowEventMap

interface Received {
	kind: Kind
	payload: unknown
}

interface Setup {
	device: RozeniteDevToolsClient<SnowplowEventMap>
	// Sends without the type check, as a broken or older app could.
	raw: (type: string, payload: unknown) => void
	received: Received[]
	result: { current: ReturnType<typeof useDevice> }
	unmount: () => void
}

const event = (eid: string, overrides: Partial<CapturedEvent> = {}): CapturedEvent => ({
	delivery: 'queued',
	eid,
	entitiesOnly: false,
	name: `event ${eid}`,
	namespace: 'app',
	parts: [],
	payload: {},
	previousSession: false,
	schemaState: 'checking',
	timestamp: 1,
	...overrides,
})

const TRACKER = { endpoint: 'https://collector.test', eventCount: 1, namespace: 'app', validation: true }

const CONFIG_REGISTRY = {
	keySet: false,
	name: 'Config',
	source: 'config' as const,
	url: 'https://config.test',
	warning: null,
}

const snapshot = (events: CapturedEvent[]): Snapshot => ({
	events,
	registries: [CONFIG_REGISTRY],
	trackers: [TRACKER],
	validation: true,
})

const KINDS: Kind[] = [
	'snowplow:request-snapshot',
	'snowplow:set-config',
	'snowplow:clear',
	'snowplow:recheck',
	'snowplow:test-registry',
]

// Lets the fake channel deliver and React commit what it received.
const flush = async (ms = 0) => {
	await act(async () => {
		await vi.advanceTimersByTimeAsync(ms)
	})
}

const setup = async (): Promise<Setup> => {
	const pair = connectFakePair()
	const device = await getRozeniteDevToolsClient<SnowplowEventMap>(PLUGIN_ID, { channel: pair.device })
	const received: Received[] = []

	KINDS.forEach((kind) => {
		device.onMessage(kind, (payload) => {
			received.push({ kind, payload })
		})
	})

	const wrapper = ({ children }: { children: ReactNode }) => (
		// Rozenite's prop, not an ARIA role: it tells the bridge this side is the panel.
		// oxlint-disable-next-line jsx-a11y/aria-role
		<RozeniteChannelProvider channel={pair.panel} role="panel">
			{children}
		</RozeniteChannelProvider>
	)
	const { result, unmount } = renderHook(() => useDevice(), { wrapper })

	await flush()

	return {
		device,
		raw: (type, payload) => pair.device.send({ payload, pluginId: PLUGIN_ID, type }),
		received,
		result,
		unmount,
	}
}

const requests = (received: Received[]) => received.filter(({ kind }) => kind === 'snowplow:request-snapshot')

beforeEach(() => {
	vi.useFakeTimers()
	localStorage.clear()
	sessionStorage.clear()
})

afterEach(() => {
	vi.useRealTimers()
})

it('repeats the snapshot request every 500 ms until it gets one', async () => {
	localStorage.setItem(
		'rozenite-snowplow-plugin:registries',
		JSON.stringify([{ name: 'Panel', url: 'https://panel.test' }])
	)

	const { device, received, result } = await setup()

	expect(result.current.status).toBe('waiting')
	expect(requests(received)).toHaveLength(1)
	expect(requests(received)[0]?.payload).toEqual({
		keys: {},
		registries: [{ name: 'Panel', url: 'https://panel.test' }],
	})

	await flush(500)
	await flush(500)

	expect(requests(received)).toHaveLength(3)

	device.send('snowplow:snapshot', snapshot([event('a')]))
	await flush()

	expect(result.current.status).toBe('ready')
	expect(result.current.events.map(({ eid }) => eid)).toEqual(['a'])
	expect(result.current.trackers).toEqual([TRACKER])
	expect(result.current.registries).toEqual([CONFIG_REGISTRY])
	expect(result.current.validation).toBe(true)

	await flush(2000)

	expect(requests(received)).toHaveLength(3)
})

it('ignores malformed snapshots and keeps asking', async () => {
	const { raw, received, result } = await setup()

	raw('snowplow:snapshot', { ...snapshot([]), events: [{ eid: 'no other fields' }] })
	await flush(500)

	expect(result.current.status).toBe('waiting')
	expect(requests(received)).toHaveLength(2)
})

it('asks again on plugin-mounted and replaces its contents', async () => {
	const { device, received, result } = await setup()

	device.send('snowplow:snapshot', snapshot([event('old')]))
	await flush()
	received.length = 0

	device.send('plugin-mounted', {})
	await flush()

	expect(requests(received)).toHaveLength(1)

	device.send('snowplow:snapshot', snapshot([event('new')]))
	await flush()

	expect(result.current.events.map(({ eid }) => eid)).toEqual(['new'])

	await flush(1000)

	expect(requests(received)).toHaveLength(1)
})

it('sends registries and all keys in one message', async () => {
	const { device, received, result } = await setup()

	device.send('snowplow:snapshot', snapshot([]))
	await flush()

	act(() => {
		result.current.setConfig({
			keys: { 'https://config.test/': 'config-key', 'https://panel.test': 'panel-key', 'https://removed.test': 'x' },
			registries: [{ name: 'Panel', url: 'https://panel.test/' }],
		})
	})
	await flush()

	const config = {
		keys: { 'https://config.test': 'config-key', 'https://panel.test': 'panel-key' },
		registries: [{ name: 'Panel', url: 'https://panel.test' }],
	}

	expect(received.filter(({ kind }) => kind === 'snowplow:set-config')).toEqual([
		{ kind: 'snowplow:set-config', payload: config },
	])
	expect(result.current.config).toEqual(config)
	expect(localStorage.getItem('rozenite-snowplow-plugin:registries')).not.toContain('key')
	expect(sessionStorage.getItem('rozenite-snowplow-plugin:keys')).toBe(JSON.stringify(config.keys))
})

it('merges changes by namespace and eid, and drops removed ones', async () => {
	const { device, raw, result } = await setup()

	device.send('snowplow:snapshot', snapshot([event('b'), event('a'), event('a', { namespace: 'web' })]))
	await flush()

	device.send('snowplow:changes', {
		removed: [{ eid: 'a', namespace: 'web' }],
		trackers: [{ ...TRACKER, eventCount: 4 }],
		upserted: [event('a', { delivery: 'delivered' }), event('c'), event('d')],
	})
	await flush()

	expect(result.current.events.map(({ eid, namespace }) => `${namespace}:${eid}`)).toEqual([
		'app:d',
		'app:c',
		'app:b',
		'app:a',
	])
	expect(result.current.events[3]?.delivery).toBe('delivered')
	expect(result.current.trackers[0]?.eventCount).toBe(4)

	raw('snowplow:changes', { removed: 'nope', trackers: [], upserted: [] })
	await flush()

	expect(result.current.events).toHaveLength(4)
})

it('sends clear and recheck', async () => {
	const { received, result } = await setup()

	act(() => {
		result.current.clear()
		result.current.recheck()
	})
	await flush()

	expect(received).toEqual([
		...requests(received),
		{ kind: 'snowplow:clear', payload: {} },
		{ kind: 'snowplow:recheck', payload: {} },
	])
})

it('tests a registry and resolves on the matching answer', async () => {
	const { device, result } = await setup()

	const urls: string[] = []

	device.onMessage('snowplow:test-registry', ({ requestId, url }) => {
		urls.push(url)
		device.send('snowplow:test-registry-result', { requestId: 'someone-else', result: { kind: 'rejected' } })
		device.send('snowplow:test-registry-result', { requestId, result: { kind: 'ok' } })
	})

	const answer = result.current.testRegistry('https://panel.test/')

	await flush()

	await expect(answer).resolves.toEqual({ kind: 'ok' })
	expect(urls).toEqual(['https://panel.test'])
})

it('gives up on a registry test the app does not answer', async () => {
	const { result } = await setup()
	const answer = result.current.testRegistry('https://panel.test')

	await flush(15_000)

	await expect(answer).resolves.toEqual({ kind: 'failed', reason: 'no answer from the app' })
})
