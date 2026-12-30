// @vitest-environment happy-dom
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { mount, settle, waitForSnapshot } from '../../test-support/bridge-harness'
import type { FakeRegistry } from '../../test-support/fake-registry'
import { ACME, createFakeRegistry, SECRET, selfDescribing } from '../../test-support/fake-registry'
import type { Session } from '../session/session'
import { createSession } from '../session/session'

const tracker = (namespace: string) => ({ endpoint: 'https://collector.test', namespace })

const typeOf = (message: unknown) =>
	typeof message === 'object' && message !== null && 'type' in message ? message.type : null

const redirected = () => {
	const response = new Response('{}', { status: 200 })

	Object.defineProperty(response, 'url', { value: 'https://elsewhere.test/meta/server' })

	return Promise.resolve(response)
}

let registry: FakeRegistry
let session: Session

beforeEach(() => {
	registry = createFakeRegistry()
	session = createSession({ fetch: registry.fetch })
})

afterEach(() => {
	cleanup()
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

it("never sends a key from the device or to another host; only the panel's config messages, where it was typed, carry it", async () => {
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
