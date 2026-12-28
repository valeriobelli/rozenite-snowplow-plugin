import { beforeEach, expect, it, vi } from 'vitest'

import type { FakeRegistry } from '../test-support/fake-registry'
import { ACME, createFakeRegistry, schemaUrl, SECRET, selfDescribing } from '../test-support/fake-registry'

import type { Session } from './session'
import { createSession } from './session'

const tracker = (namespace: string) => ({ endpoint: 'https://collector.test', namespace })

const acme = [{ name: 'Acme', url: ACME }]

const keyed = { keys: { [ACME]: SECRET }, registries: [] }

const stateOf = (session: Session, eid: string) =>
	session.store.events().find((event) => event.eid === eid)?.schemaState

let registry: FakeRegistry
let session: Session

beforeEach(() => {
	registry = createFakeRegistry()
	registry.serve('click', { value: { type: 'string' } }, SECRET)
	session = createSession({ fetch: registry.fetch })
})

it('revalidates buffered events when the panel config changes', async () => {
	session.wrap(tracker('app'), { registries: acme })
	session.store.capture('app', selfDescribing('1', 'click', { value: 'x' }))
	await vi.waitFor(() => expect(stateOf(session, '1')).toBe('not-found'))

	session.applyPanelConfig(keyed)

	expect(stateOf(session, '1')).toBe('checking')
	await vi.waitFor(() => expect(stateOf(session, '1')).toBe('valid'))
})

it('does not revalidate when the panel config is the same', async () => {
	session.wrap(tracker('app'), { registries: acme })
	session.applyPanelConfig(keyed)
	session.store.capture('app', selfDescribing('1', 'click', { value: 'x' }))
	await vi.waitFor(() => expect(stateOf(session, '1')).toBe('valid'))

	session.applyPanelConfig({ keys: { [`${ACME}/`]: SECRET }, registries: [] })

	expect(stateOf(session, '1')).toBe('valid')
	expect(registry.requests()).toHaveLength(1)
})

it('rechecks found schemas too', async () => {
	session.wrap(tracker('app'), { registries: acme })
	session.applyPanelConfig(keyed)
	session.store.capture('app', selfDescribing('1', 'click', { value: 'x' }))
	await vi.waitFor(() => expect(stateOf(session, '1')).toBe('valid'))

	registry.serve('click', { value: { type: 'number' } }, SECRET)
	session.recheck()

	await vi.waitFor(() => expect(stateOf(session, '1')).toBe('invalid'))
	expect(registry.requests().map(({ cache }) => cache)).toEqual([undefined, 'no-store'])
})

it('ignores the answer of a request made with the old key', async () => {
	registry.serve('click', { value: { type: 'string' } }, 'new-key')
	session.wrap(tracker('app'), { registries: acme })
	session.applyPanelConfig(keyed)

	const release = registry.hold(schemaUrl('click'))

	session.store.capture('app', selfDescribing('1', 'click', { value: 'x' }))
	await vi.waitFor(() => expect(registry.requests()).toHaveLength(1))

	session.applyPanelConfig({ keys: { [ACME]: 'new-key' }, registries: [] })
	await vi.waitFor(() => expect(stateOf(session, '1')).toBe('valid'))
	release()

	await vi.waitFor(() => expect(registry.answered()).toBe(2))
	// Lets the late answer run through the client and resolver, which only takes promise callbacks.
	await new Promise((resolve) => {
		setImmediate(resolve)
	})
	expect(stateOf(session, '1')).toBe('valid')
	expect(registry.requests().map(({ key }) => key)).toEqual([SECRET, 'new-key'])
})

it('keeps validation: false events untouched on config change and recheck', async () => {
	registry.serve('other', { value: { type: 'string' } })
	session.wrap(tracker('web'), { registries: acme, validation: false })
	session.wrap(tracker('app'))
	session.store.capture('web', selfDescribing('1', 'other', { value: 'x' }))
	session.store.capture('app', selfDescribing('2', 'click', { value: 'x' }))
	await vi.waitFor(() => expect(stateOf(session, '2')).toBe('not-found'))

	session.applyPanelConfig(keyed)
	await vi.waitFor(() => expect(stateOf(session, '2')).toBe('valid'))
	session.recheck()
	await vi.waitFor(() => expect(registry.requests()).toHaveLength(3))
	await vi.waitFor(() => expect(stateOf(session, '2')).toBe('valid'))

	expect(stateOf(session, '1')).toBeNull()
	expect(registry.requests().map(({ url }) => url)).not.toContain(schemaUrl('other'))
})

it('revalidates buffered events when a later tracker adds a config registry', async () => {
	registry.serve('open', { value: { type: 'string' } })
	session.wrap(tracker('app'))
	session.store.capture('app', selfDescribing('1', 'open', { value: 'x' }))
	await vi.waitFor(() => expect(stateOf(session, '1')).toBe('not-checked'))

	session.wrap(tracker('web'), { registries: acme })

	await vi.waitFor(() => expect(stateOf(session, '1')).toBe('valid'))
})

it('follows the latest validation flag when a namespace is registered again', async () => {
	registry.serve('open', { value: { type: 'string' } })
	session.wrap(tracker('app'), { registries: acme, validation: false })
	session.store.capture('app', selfDescribing('1', 'open', { value: 'x' }))
	expect(stateOf(session, '1')).toBeNull()

	session.wrap(tracker('app'), { validation: true })
	expect(stateOf(session, '1')).toBe('checking')
	await vi.waitFor(() => expect(stateOf(session, '1')).toBe('valid'))

	session.wrap(tracker('app'), { validation: false })
	expect(stateOf(session, '1')).toBeNull()
	expect(session.store.events()[0]?.parts).toEqual([])
})

it('follows the latest validation flag when the store registers a namespace directly', () => {
	session.store.registerTracker({
		endpoint: 'https://collector.test',
		maxEvents: 10,
		namespace: 'app',
		validation: false,
	})
	session.store.capture('app', selfDescribing('1', 'open', { value: 'x' }))
	session.store.registerTracker({
		endpoint: 'https://collector.test',
		maxEvents: 10,
		namespace: 'app',
		validation: true,
	})

	expect(stateOf(session, '1')).toBe('checking')
})

it('moves every event to checking on recheck even when a subscriber throws', async () => {
	session.wrap(tracker('app'), { registries: acme })
	session.applyPanelConfig(keyed)
	session.store.capture('app', selfDescribing('1', 'click', { value: 'x' }))
	session.store.capture('app', selfDescribing('2', 'click', { value: 'x' }))
	await vi.waitFor(() => expect(session.store.events().map((event) => event.schemaState)).toEqual(['valid', 'valid']))

	session.store.subscribe(() => {
		throw new Error('boom')
	})
	session.recheck()

	expect(session.store.events().map((event) => event.schemaState)).toEqual(['checking', 'checking'])
	await vi.waitFor(() => expect(session.store.events().map((event) => event.schemaState)).toEqual(['valid', 'valid']))
})
