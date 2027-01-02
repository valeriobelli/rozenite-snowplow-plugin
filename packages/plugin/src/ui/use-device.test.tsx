// @vitest-environment happy-dom
import { act } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import {
	CONFIG_REGISTRY,
	event,
	flush,
	mountPanel as setup,
	requests,
	snapshot,
	TRACKER,
} from '../test-support/panel-harness'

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
	expect(requests(received())).toHaveLength(1)

	expect(requests(received())[0]?.payload).toEqual({
		keys: {},
		registries: [{ name: 'Panel', url: 'https://panel.test' }],
	})

	await flush(500)
	await flush(500)

	expect(requests(received())).toHaveLength(3)

	device.send('snowplow:snapshot', snapshot([event('a')]))
	await flush()

	expect(result.current.status).toBe('ready')
	expect(result.current.events.map(({ eid }) => eid)).toEqual(['a'])
	expect(result.current.trackers).toEqual([TRACKER])
	expect(result.current.registries).toEqual([CONFIG_REGISTRY])
	expect(result.current.validation).toBe(true)

	await flush(2000)

	expect(requests(received())).toHaveLength(3)
})

it('ignores malformed snapshots and keeps asking', async () => {
	const { raw, received, result } = await setup()

	raw('snowplow:snapshot', { ...snapshot([]), events: [{ eid: 'no other fields' }] })
	await flush(500)

	expect(result.current.status).toBe('waiting')
	expect(requests(received())).toHaveLength(2)
})

it('keeps an event with a missing property, whose undefined received value the JSON bridge drops', async () => {
	const { raw, result } = await setup()
	const error = { path: '/quantity', received: undefined, rule: 'required' }

	const part = {
		errors: [error],
		ignoredKeywords: [],
		index: 0,
		kind: 'event' as const,
		schema: 'iglu:com.acme/add_to_cart/jsonschema/1-0-0',
		state: 'invalid' as const,
	}

	const overTheBridge: unknown = JSON.parse(
		JSON.stringify(snapshot([event('a', { parts: [part], schemaState: 'invalid' })]))
	)

	raw('snowplow:snapshot', overTheBridge)
	await flush()

	expect(result.current.status).toBe('ready')
	expect(result.current.events[0]?.parts[0]?.errors).toEqual([{ path: '/quantity', rule: 'required' }])
})

it('asks again on plugin-mounted and keeps the old events up until the new snapshot replaces them', async () => {
	const { device, received, reset, result } = await setup()

	device.send('snowplow:snapshot', snapshot([event('old')]))
	await flush()
	reset()

	device.send('plugin-mounted', {})
	await flush()

	expect(requests(received())).toHaveLength(1)
	expect(result.current.status).toBe('ready')
	expect(result.current.events.map(({ eid }) => eid)).toEqual(['old'])

	device.send('snowplow:snapshot', snapshot([event('new')]))
	await flush()

	expect(result.current.events.map(({ eid }) => eid)).toEqual(['new'])

	await flush(1000)

	expect(requests(received())).toHaveLength(1)
})

it("sends registries and keys in one message, keeping keys of the app's config registries and dropping orphans", async () => {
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

	expect(received().filter(({ kind }) => kind === 'snowplow:set-config')).toEqual([
		{ kind: 'snowplow:set-config', payload: config },
	])

	expect(result.current.config).toEqual(config)
	expect(localStorage.getItem('rozenite-snowplow-plugin:registries')).not.toContain('key')
	expect(sessionStorage.getItem('rozenite-snowplow-plugin:keys')).toBe(JSON.stringify(config.keys))
})

it('merges changes by namespace and eid: updates keep their place, new events go on top newest first', async () => {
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

	expect(received()).toEqual([
		...requests(received()),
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

it("waits past the app's 5-second registry timeout for a registry test answer", async () => {
	const { device, result } = await setup()

	device.onMessage('snowplow:test-registry', ({ requestId }) => {
		setTimeout(
			() => device.send('snowplow:test-registry-result', { requestId, result: { kind: 'failed', reason: 'timeout' } }),
			6000
		)
	})

	const answer = result.current.testRegistry('https://panel.test')

	await flush(6000)

	await expect(answer).resolves.toEqual({ kind: 'failed', reason: 'timeout' })
})

it('gives up on a registry test the app does not answer', async () => {
	const { result } = await setup()
	const answer = result.current.testRegistry('https://panel.test')

	await flush(15_000)

	await expect(answer).resolves.toEqual({ kind: 'failed', reason: 'no answer from the app' })
})

it('keeps every key when the config changes before the first snapshot', async () => {
	const { received, result } = await setup()

	const config = {
		keys: { 'https://config.test': 'config-key', 'https://panel.test': 'panel-key' },
		registries: [{ name: 'Panel', url: 'https://panel.test' }],
	}

	act(() => {
		result.current.setConfig(config)
	})

	await flush()

	expect(received().filter(({ kind }) => kind === 'snowplow:set-config')).toEqual([
		{ kind: 'snowplow:set-config', payload: config },
	])
})

it('asks for the next snapshot with the latest config', async () => {
	const { device, received, reset, result } = await setup()

	device.send('snowplow:snapshot', snapshot([]))
	await flush()

	act(() => {
		result.current.setConfig({ keys: { 'https://config.test': 'new-key' }, registries: [] })
	})

	await flush()
	reset()

	device.send('plugin-mounted', {})
	await flush()

	expect(requests(received())).toEqual([
		{ kind: 'snowplow:request-snapshot', payload: { keys: { 'https://config.test': 'new-key' }, registries: [] } },
	])
})
