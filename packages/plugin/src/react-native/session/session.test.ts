import { beforeEach, expect, it, vi } from 'vitest'

import type { FakeRegistry } from '../../test-support/fake-registry'
import { ACME, createFakeRegistry, schemaUrl, SECRET, selfDescribing } from '../../test-support/fake-registry'

import type { Session } from './session'
import { createSession } from './session'

const tracker = (namespace: string) => ({ endpoint: 'https://collector.test', namespace })

const stateOf = (session: Session, eid: string) =>
	session.store.events().find((event) => event.eid === eid)?.schemaState

const redirected = () => {
	const response = new Response('{}', { status: 200 })

	Object.defineProperty(response, 'url', { value: 'https://other.test/meta/server' })

	return Promise.resolve(response)
}

const failing = () => {
	throw new Error('boom')
}

let registry: FakeRegistry
let session: Session

beforeEach(() => {
	registry = createFakeRegistry()
	registry.serve('click', { value: { type: 'string' } })
	session = createSession({ fetch: registry.fetch })
})

it('validates captured events and stores the result', async () => {
	session.wrap(tracker('app'), { registries: [{ name: 'Acme', url: ACME }] })
	session.store.capture('app', selfDescribing('1', 'click', { value: 5 }))

	await vi.waitFor(() => expect(stateOf(session, '1')).toBe('invalid'))

	expect(session.store.events()[0]?.parts).toEqual([
		{
			errors: [{ path: '/value', received: 5, rule: 'expected string' }],
			ignoredKeywords: [],
			index: 0,
			kind: 'event',
			registry: 'Acme',
			schema: 'iglu:com.acme/click/jsonschema/1-0-0',
			state: 'invalid',
		},
	])
})

it('validates previous-session events', async () => {
	session.wrap(tracker('app'), { registries: [{ name: 'Acme', url: ACME }] })
	session.store.settle('app', [selfDescribing('1', 'click', { value: 'x' })], { delivery: 'delivered' })

	await vi.waitFor(() => expect(stateOf(session, '1')).toBe('valid'))
	expect(session.store.events()[0]?.previousSession).toBe(true)
})

it('validates each event once while its delivery changes', async () => {
	session.wrap(tracker('app'), { registries: [{ name: 'Acme', url: ACME }] })
	session.store.capture('app', selfDescribing('1', 'click', { value: 'x' }))
	session.store.settle('app', [selfDescribing('1', 'click', { value: 'x' })], { delivery: 'delivered' })

	await vi.waitFor(() => expect(stateOf(session, '1')).toBe('valid'))
	expect(registry.requests()).toHaveLength(1)
})

it('makes no request for a tracker with validation: false', async () => {
	registry.serve('other', { value: { type: 'string' } })
	session.wrap(tracker('web'), { registries: [{ name: 'Acme', url: ACME }], validation: false })
	session.wrap(tracker('app'))
	session.store.capture('web', selfDescribing('1', 'other', { value: 'x' }))
	session.store.capture('app', selfDescribing('2', 'click', { value: 'x' }))

	await vi.waitFor(() => expect(stateOf(session, '2')).toBe('valid'))
	expect(stateOf(session, '1')).toBeNull()
	expect(registry.requests().map(({ url }) => url)).toEqual([schemaUrl('click')])
})

it('keeps custom events not-checked with only Iglu Central', async () => {
	const fetch = vi.fn<typeof globalThis.fetch>(registry.fetch)

	session = createSession({ fetch })
	session.wrap(tracker('app'))
	session.store.capture('app', selfDescribing('1', 'click', { value: 'x' }))

	await vi.waitFor(() => expect(stateOf(session, '1')).toBe('not-checked'))
	expect(fetch).not.toHaveBeenCalled()
})

it('lists the registries without their keys', () => {
	session.wrap(tracker('app'), { registries: [{ name: 'Acme', url: `${ACME}/` }] })
	session.applyPanelConfig({ keys: { [ACME]: SECRET }, registries: [] })

	expect(session.registries()).toEqual([
		{ keySet: true, name: 'Acme', source: 'config', url: ACME, warning: null },
		{ keySet: false, name: 'Iglu Central', source: 'central', url: 'https://iglucentral.com', warning: null },
	])

	expect(JSON.stringify(session.registries())).not.toContain(SECRET)
})

it('keeps keys out of stored results', async () => {
	registry.serve('private', { value: { type: 'string' } }, SECRET)
	session.wrap(tracker('app'), { registries: [{ name: 'Acme', url: ACME }] })
	session.applyPanelConfig({ keys: { [ACME]: SECRET }, registries: [] })
	session.store.capture('app', selfDescribing('1', 'private', { value: 'x' }))
	session.store.capture('app', selfDescribing('2', 'missing', { value: 'x' }))

	await vi.waitFor(() => expect(stateOf(session, '2')).toBe('not-found'))
	expect(stateOf(session, '1')).toBe('valid')
	expect(JSON.stringify(session.store.events())).not.toContain(SECRET)
})

it('fails the test of a registry it does not know', async () =>
	expect(await session.testRegistry('https://unknown.test')).toEqual({ kind: 'failed', reason: 'unknown registry' }))

it('tests a registry found by its normalised URL', async () => {
	const fetch = vi.fn<typeof globalThis.fetch>(() =>
		Promise.resolve(new Response('{"authInfo":{"schema":"READ"}}', { status: 200 }))
	)

	session = createSession({ fetch })
	session.wrap(tracker('app'), { registries: [{ name: 'Acme', url: ACME }] })

	expect(await session.testRegistry(` ${ACME}/ `)).toEqual({ kind: 'ok' })
	expect(fetch).toHaveBeenCalledWith(`${ACME}/meta/server`, expect.anything())
})

it('marks a registry whose keyed test was redirected', async () => {
	session = createSession({ fetch: redirected })
	session.wrap(tracker('app'), { registries: [{ name: 'Acme', url: ACME }] })
	session.applyPanelConfig({ keys: { [ACME]: SECRET }, registries: [] })

	expect(await session.testRegistry(ACME)).toMatchObject({ kind: 'failed', redirected: true })
	expect(session.registries()[0]?.warning).toBe('redirected to another host: the key may have been sent there')
})

it('never lets a failing fetch reach the app', async () => {
	session = createSession({ fetch: failing })
	session.wrap(tracker('app'), { registries: [{ name: 'Acme', url: ACME }] })
	session.store.capture('app', selfDescribing('1', 'click', { value: 'x' }))

	await vi.waitFor(() => expect(stateOf(session, '1')).toBe('unverifiable'))
	expect(await session.testRegistry(ACME)).toMatchObject({ kind: 'failed' })
})
