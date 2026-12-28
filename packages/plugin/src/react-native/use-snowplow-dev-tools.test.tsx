// @vitest-environment happy-dom
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { EMPTY_CONFIG, mount, settle, waitForSnapshot } from '../test-support/bridge-harness'
import type { FakeRegistry } from '../test-support/fake-registry'
import { ACME, createFakeRegistry, schemaUrl, SECRET, selfDescribing } from '../test-support/fake-registry'

import type { Session } from './session'
import { createSession } from './session'

const tracker = (namespace: string) => ({ endpoint: 'https://collector.test', namespace })

const event = (eid: string) => ({ e: 'pv', eid })

const typeOf = (message: unknown) =>
	typeof message === 'object' && message !== null && 'type' in message ? message.type : null

const OTHER_CONFIG = { keys: {}, registries: [{ name: 'Other', url: 'https://other.test' }] }

const redirected = () => {
	const response = new Response('{}', { status: 200 })

	Object.defineProperty(response, 'url', { value: 'https://elsewhere.test/meta/server' })

	return Promise.resolve(response)
}

let registry: FakeRegistry
let session: Session

const acmeRequests = () => registry.requests().filter(({ url }) => url === schemaUrl('click')).length

beforeEach(() => {
	registry = createFakeRegistry()
	registry.serve('click', { value: { type: 'string' } })
	session = createSession({ fetch: registry.fetch })
})

afterEach(() => {
	cleanup()
})

it('answers a snapshot request with events captured before the hook mounted', async () => {
	session.wrap(tracker('app'), { validation: false })
	session.store.capture('app', event('1'))

	const harness = await mount(session)

	expect(harness.snapshots()[0]?.events.map(({ eid }) => eid)).toEqual(['1'])
	expect(harness.snapshots()[0]?.trackers).toEqual([
		{ endpoint: 'https://collector.test', eventCount: 1, namespace: 'app', validation: false },
	])
})

it('applies the panel config from the snapshot request, once', async () => {
	session.wrap(tracker('app'), { registries: [{ name: 'Acme', url: ACME }] })
	session.store.capture('app', selfDescribing('1', 'click', { value: 'x' }))

	const harness = await mount(session)

	await vi.waitFor(() => expect(session.store.events()[0]?.schemaState).toBe('valid'))
	expect(acmeRequests()).toBe(1)

	const first = await waitForSnapshot(harness.panel, OTHER_CONFIG)

	expect(first.registries.map(({ name }) => name)).toEqual(['Other', 'Acme', 'Iglu Central'])
	await vi.waitFor(() => expect(acmeRequests()).toBe(2))
	await waitForSnapshot(harness.panel, OTHER_CONFIG)
	await settle()
	expect(acmeRequests()).toBe(2)
})

it('sends one message for 100 events captured in the same tick', async () => {
	session.wrap(tracker('app'), { validation: false })

	const harness = await mount(session)

	Array.from({ length: 100 }, (_, index) => session.store.capture('app', event(String(index))))

	await vi.waitFor(() => expect(harness.changes()).toHaveLength(1))
	await settle()
	expect(harness.changes()).toHaveLength(1)
	expect(harness.changes()[0]?.upserted).toHaveLength(100)
	expect(harness.changes()[0]?.trackers[0]?.eventCount).toBe(100)
})

it('sends eviction and clear as removed events', async () => {
	session.wrap(tracker('app'), { maxEvents: 2, validation: false })

	const harness = await mount(session)

	session.store.capture('app', event('1'))
	session.store.capture('app', event('2'))
	await settle()
	harness.reset()
	session.store.capture('app', event('3'))
	await vi.waitFor(() => expect(harness.changes()).toHaveLength(1))
	expect(harness.changes()[0]?.removed).toEqual([{ eid: '1', namespace: 'app' }])

	session.store.clear()
	await vi.waitFor(() => expect(harness.changes()).toHaveLength(2))
	expect(harness.changes()[1]).toEqual({
		removed: [
			{ eid: '2', namespace: 'app' },
			{ eid: '3', namespace: 'app' },
		],
		trackers: [{ endpoint: 'https://collector.test', eventCount: 0, namespace: 'app', validation: false }],
		upserted: [],
	})
})

it('sends an event captured and cleared in the same tick only as removed', async () => {
	session.wrap(tracker('app'), { validation: false })

	const harness = await mount(session)

	session.store.capture('app', event('1'))
	session.store.clear()

	await vi.waitFor(() => expect(harness.changes()).toHaveLength(1))
	expect(harness.changes()[0]?.upserted).toEqual([])
	expect(harness.changes()[0]?.removed).toEqual([{ eid: '1', namespace: 'app' }])
})

it('sends 500 upserts and no overlapping removals for 600 events in one tick with maxEvents 500', async () => {
	session.wrap(tracker('app'), { maxEvents: 500, validation: false })

	const harness = await mount(session)

	Array.from({ length: 600 }, (_, index) => session.store.capture('app', event(String(index))))

	await vi.waitFor(() => expect(harness.changes()).toHaveLength(1))

	const [change] = harness.changes()
	const upserted = new Set(change?.upserted.map(({ eid }) => eid))

	expect(upserted.size).toBe(500)
	expect(change?.removed.some(({ eid }) => upserted.has(eid))).toBe(false)
})

it('sends a fresh snapshot after a config change', async () => {
	const harness = await mount(session)

	harness.reset()
	harness.panel.send('snowplow:set-config', { keys: {}, registries: [{ name: 'Acme', url: `${ACME}/ ` }] })

	await vi.waitFor(() => expect(harness.snapshots()).toHaveLength(1))
	expect(harness.snapshots()[0]?.registries[0]).toEqual({
		keySet: false,
		name: 'Acme',
		source: 'panel',
		url: ACME,
		warning: null,
	})
})

it('sends a fresh snapshot when a later tracker adds a config registry', async () => {
	session.wrap(tracker('app'))

	const harness = await mount(session)

	harness.reset()
	session.wrap(tracker('web'), { registries: [{ name: 'Acme', url: 'https://iglu.example.com/api' }] })

	await vi.waitFor(() => expect(harness.snapshots()).toHaveLength(1))
	expect(harness.snapshots()[0]?.registries).toContainEqual({
		keySet: false,
		name: 'Acme',
		source: 'config',
		url: 'https://iglu.example.com/api',
		warning: null,
	})
})

it('sends validation: true after a validating tracker registers beside a validation: false one', async () => {
	session.wrap(tracker('app'), { validation: false })

	const harness = await mount(session)

	expect(harness.snapshots()[0]?.validation).toBe(false)
	harness.reset()
	session.wrap(tracker('web'))

	await vi.waitFor(() => expect(harness.snapshots()).toHaveLength(1))
	expect(harness.snapshots()[0]?.validation).toBe(true)
})

it('sends the redirect warning in the registry view', async () => {
	session = createSession({ fetch: redirected })
	session.wrap(tracker('app'), { registries: [{ name: 'Acme', url: ACME }] })

	const harness = await mount(session)

	await waitForSnapshot(harness.panel, { keys: { [ACME]: SECRET }, registries: [] })
	harness.reset()
	harness.panel.send('snowplow:test-registry', { requestId: 'r1', url: ACME })

	await vi.waitFor(() => expect(harness.snapshots()).toHaveLength(1))
	expect(harness.snapshots()[0]?.registries[0]).toMatchObject({
		keySet: true,
		url: ACME,
		warning: 'redirected to another host: the key may have been sent there',
	})
})

it('never sends a key to the panel or anywhere else', async () => {
	registry.serve('click', { value: { type: 'string' } }, SECRET)
	session.wrap(tracker('app'), { registries: [{ name: 'Acme', url: ACME }] })

	const harness = await mount(session)
	const config = { keys: { [ACME]: SECRET }, registries: [] }
	const results: unknown[] = []

	harness.panel.onMessage('snowplow:test-registry-result', (result) => {
		results.push(result)
	})
	await waitForSnapshot(harness.panel, config)
	harness.panel.send('snowplow:set-config', config)
	session.store.capture('app', selfDescribing('1', 'click', { value: 'x' }))
	await vi.waitFor(() => expect(session.store.events()[0]?.schemaState).toBe('valid'))
	harness.panel.send('snowplow:recheck', {})
	harness.panel.send('snowplow:test-registry', { requestId: 'r1', url: ACME })
	await vi.waitFor(() => expect(results).toMatchObject([{ requestId: 'r1' }]))
	await settle()

	// Only the panel's own config messages may carry the key, because the panel is where it was typed.
	const carriers = harness
		.log()
		.filter(({ message }) => JSON.stringify(message).includes('secret'))
		.map(({ from, message }) => ({ from, type: typeOf(message) }))

	expect(carriers.length).toBeGreaterThan(0)
	expect(new Set(carriers.map(({ from }) => from))).toEqual(new Set(['panel']))
	expect(['snowplow:request-snapshot', 'snowplow:set-config']).toEqual(
		expect.arrayContaining(carriers.map(({ type }) => type))
	)
	expect(
		registry
			.requests()
			.filter(({ key }) => key !== null)
			.every(({ url }) => url.startsWith(ACME))
	).toBe(true)
})

it('sends each change once when the hook is mounted twice', async () => {
	session.wrap(tracker('app'), { validation: false })

	const harness = await mount(session, true)

	harness.reset()
	harness.panel.send('snowplow:request-snapshot', EMPTY_CONFIG)
	await vi.waitFor(() => expect(harness.snapshots()).toHaveLength(1))
	session.store.capture('app', event('1'))
	await vi.waitFor(() => expect(harness.changes()).toHaveLength(1))
	await settle()

	expect(harness.snapshots()).toHaveLength(1)
	expect(harness.changes()).toHaveLength(1)
})

it('ignores a malformed message', async () => {
	session.wrap(tracker('app'), { validation: false })
	session.store.capture('app', event('1'))

	const harness = await mount(session)
	const sentByDevice = () => harness.log().filter(({ from }) => from === 'device').length
	const before = sentByDevice()

	harness.reset()
	harness.raw('snowplow:request-snapshot', { keys: 'nope' })
	harness.raw('snowplow:set-config', null)
	harness.raw('snowplow:test-registry', { requestId: 5, url: ACME })
	harness.raw('snowplow:clear', 'all')
	await settle()

	expect(harness.snapshots()).toEqual([])
	expect(session.store.events()).toHaveLength(1)
	expect(sentByDevice()).toBe(before)
	await waitForSnapshot(harness.panel)
})

it('stops sending after unmount', async () => {
	session.wrap(tracker('app'), { validation: false })

	const harness = await mount(session)
	const sentByDevice = () => harness.log().filter(({ from }) => from === 'device').length
	const before = sentByDevice()

	session.store.capture('app', event('1'))
	harness.unmount()
	session.store.capture('app', event('2'))
	session.wrap(tracker('web'), { registries: [{ name: 'Acme', url: ACME }] })
	await settle()

	expect(sentByDevice()).toBe(before)
})
