// @vitest-environment happy-dom
import { cleanup } from '@testing-library/react'
import * as Schema from 'effect/Schema'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { CONTEXTS_SCHEMA } from '../../shared/payload-fields'
import { mountAgent } from '../../test-support/agent-harness'
import { settle } from '../../test-support/bridge-harness'
import { ACME, createFakeRegistry, SECRET, selfDescribing } from '../../test-support/fake-registry'
import type { FakeRegistry } from '../../test-support/fake-registry'
import type { Session } from '../session/session'
import { createSession } from '../session/session'

vi.hoisted(() => {
	Reflect.set(globalThis, '__FUSEBOX_REACT_DEVTOOLS_DISPATCHER__', {})
})

const tracker = (namespace: string) => ({ endpoint: 'https://collector.test', namespace })

const pageView = (eid: string) => ({ e: 'pv', eid })

const ACME_REGISTRY = { name: 'Acme', url: ACME }

let registry: FakeRegistry
let session: Session

const Page = Schema.Struct({
	items: Schema.Array(Schema.Struct({ eid: Schema.String, namespace: Schema.String })),
	page: Schema.Struct({ hasMore: Schema.Boolean, limit: Schema.Number, nextCursor: Schema.optionalKey(Schema.String) }),
})

const listed = (result: unknown) => {
	const { items, page } = Schema.decodeUnknownSync(Page)(result)

	return { eids: items.map(({ eid, namespace }) => `${namespace}:${eid}`), page }
}

beforeEach(() => {
	registry = createFakeRegistry()
	registry.serve('click', { value: { type: 'string' } })
	registry.serve('user', { id: { type: 'string' } })
	session = createSession({ fetch: registry.fetch })
})

afterEach(() => {
	cleanup()
})

it('registers three read-only tools', async () => {
	const agent = await mountAgent(session)

	expect(agent.registered().map(({ name, readOnly }) => ({ name, readOnly }))).toEqual([
		{ name: 'rozenite-snowplow-plugin.list-events', readOnly: true },
		{ name: 'rozenite-snowplow-plugin.get-event', readOnly: true },
		{ name: 'rozenite-snowplow-plugin.list-trackers', readOnly: true },
	])
})

it('filters events by tracker, name, delivery and schema state', async () => {
	session.wrap(tracker('app'), { validation: false })
	session.wrap(tracker('web'), { validation: false })
	session.store.capture('app', pageView('1'))
	session.store.capture('app', { e: 'pp', eid: '2' })
	session.store.capture('web', pageView('3'))
	session.store.capture('app', pageView('4'))
	session.store.settle('app', [pageView('4')], { delivery: 'failed', status: 500 })
	session.store.setSchemaResult('app', '1', { entitiesOnly: false, parts: [], schemaState: 'invalid' })

	const agent = await mountAgent(session)
	const eidsFor = async (args?: unknown) => listed((await agent.call('list-events', args)).result).eids

	expect(await eidsFor()).toEqual(['app:4', 'web:3', 'app:2', 'app:1'])
	expect(await eidsFor({ namespace: 'app' })).toEqual(['app:4', 'app:2', 'app:1'])
	expect(await eidsFor({ name: 'page_view' })).toEqual(['app:4', 'web:3', 'app:1'])
	expect(await eidsFor({ delivery: 'failed' })).toEqual(['app:4'])
	expect(await eidsFor({ schemaState: 'invalid' })).toEqual(['app:1'])
	expect(await eidsFor({ name: 'page_view', namespace: 'web' })).toEqual(['web:3'])

	const { result } = await agent.call('list-events', { delivery: 'failed' })

	expect(result).toEqual({
		items: [
			{
				delivery: 'failed',
				eid: '4',
				name: 'page_view',
				namespace: 'app',
				schemaState: null,
				timestamp: expect.any(Number),
			},
		],
		page: { hasMore: false, limit: 20 },
	})
})

it('does not repeat or skip rows when new events arrive between pages', async () => {
	session.wrap(tracker('app'), { validation: false })

	;['1', '2', '3'].forEach((eid) => session.store.capture('app', pageView(eid)))

	const agent = await mountAgent(session)
	const first = listed((await agent.call('list-events', { limit: 2, namespace: 'app' })).result)

	session.store.capture('app', pageView('4'))
	session.store.capture('app', pageView('5'))

	const second = listed(
		(await agent.call('list-events', { cursor: first.page.nextCursor, limit: 2, namespace: 'app' })).result
	)

	expect(first.eids).toEqual(['app:3', 'app:2'])
	expect(second).toEqual({ eids: ['app:1'], page: { hasMore: false, limit: 2 } })
})

it('restarts the listing when the row a cursor points at was evicted or cleared', async () => {
	session.wrap(tracker('app'), { maxEvents: 2, validation: false })

	;['1', '2'].forEach((eid) => session.store.capture('app', pageView(eid)))

	const agent = await mountAgent(session)

	const first = listed((await agent.call('list-events', { limit: 1 })).result)

	;['3', '4'].forEach((eid) => session.store.capture('app', pageView(eid)))

	const evicted = await agent.call('list-events', { cursor: first.page.nextCursor, limit: 1 })
	const second = listed((await agent.call('list-events', { limit: 1 })).result)

	session.store.clear()
	session.store.capture('app', pageView('5'))

	const cleared = await agent.call('list-events', { cursor: second.page.nextCursor, limit: 1 })

	expect(first.eids).toEqual(['app:2'])
	expect(evicted.result).toEqual({ items: [], page: { hasMore: false, limit: 1, reset: true } })
	expect(cleared.result).toEqual({ items: [], page: { hasMore: false, limit: 1, reset: true } })
})

it('rejects a cursor from a listing with other filters', async () => {
	session.wrap(tracker('app'), { validation: false })

	;['1', '2', '3'].forEach((eid) => session.store.capture('app', pageView(eid)))

	const agent = await mountAgent(session)
	const first = listed((await agent.call('list-events', { limit: 1 })).result)
	const outcome = await agent.call('list-events', { cursor: first.page.nextCursor, namespace: 'app' })

	expect(outcome).toMatchObject({
		error: 'Cursor does not match this listing. Run the command again without cursor.',
		success: false,
	})
})

it('returns one event with its entities and errors', async () => {
	session.wrap(tracker('app'), { registries: [ACME_REGISTRY] })

	session.store.capture('app', {
		...selfDescribing('1', 'click', { value: 5 }),
		co: JSON.stringify({
			data: [{ data: { id: 'u' }, schema: 'iglu:com.acme/user/jsonschema/1-0-0' }],
			schema: CONTEXTS_SCHEMA,
		}),
	})

	await vi.waitFor(() => expect(session.store.events()[0]?.schemaState).toBe('invalid'))

	const agent = await mountAgent(session)
	const outcome = await agent.call('get-event', { eid: '1', namespace: 'app' })
	const event = session.store.events()[0]

	expect(outcome.result).toEqual(event)

	expect(event?.parts.map(({ kind, state }) => ({ kind, state }))).toEqual([
		{ kind: 'event', state: 'invalid' },
		{ kind: 'entity', state: 'valid' },
	])

	expect(event?.parts[0]?.errors.map(({ path }) => path)).toEqual(['/value'])
})

it('fails clearly for an unknown event', async () => {
	session.wrap(tracker('app'), { validation: false })

	const agent = await mountAgent(session)

	expect(await agent.call('get-event', { eid: 'x', namespace: 'app' })).toMatchObject({
		error: 'No event "x" in tracker "app".',
		success: false,
	})
})

it('works without a panel', async () => {
	session.wrap(tracker('app'), { validation: false })
	session.store.capture('app', pageView('1'))

	const agent = await mountAgent(session)

	expect((await agent.call('list-trackers')).result).toEqual([
		{ endpoint: 'https://collector.test', eventCount: 1, namespace: 'app', validation: false },
	])

	expect(listed((await agent.call('list-events', {})).result).eids).toEqual(['app:1'])
})

it('answers each call once when the hook is mounted twice', async () => {
	session.wrap(tracker('app'), { validation: false })

	const agent = await mountAgent(session, true)

	await agent.call('list-trackers')
	await settle()

	expect(agent.results()).toHaveLength(1)
})

it('keeps answering once through the second mount after the first unmounts', async () => {
	session.wrap(tracker('app'), { validation: false })

	const agent = await mountAgent(session, true)

	agent.dropFirstMount()
	await settle()
	await agent.call('list-trackers')
	await settle()

	expect(agent.results()).toHaveLength(1)
})

it('never closes the Rozenite channel when its mounts unmount', async () => {
	const agent = await mountAgent(session, true)
	const close = vi.spyOn(agent.channel, 'close')

	agent.dropFirstMount()
	agent.unmount()
	await settle()

	expect(close).not.toHaveBeenCalled()
})

it('never returns a key', async () => {
	registry.serve('click', { value: { type: 'string' } }, SECRET)
	session.applyPanelConfig({ keys: { [ACME]: SECRET }, registries: [ACME_REGISTRY] })
	session.wrap(tracker('app'), {})
	session.store.capture('app', selfDescribing('1', 'click', { value: 'x' }))
	await vi.waitFor(() => expect(session.store.events()[0]?.schemaState).toBe('valid'))

	const agent = await mountAgent(session)

	const outcomes = [
		await agent.call('list-trackers'),
		await agent.call('list-events', {}),
		await agent.call('get-event', { eid: '1', namespace: 'app' }),
	]

	expect(outcomes.every(({ success }) => success)).toBe(true)
	expect(JSON.stringify(outcomes)).not.toContain(SECRET)
})

it('rejects an unknown schema state with a clear error', async () => {
	const agent = await mountAgent(session)

	expect(await agent.call('list-events', { schemaState: 'bad' })).toMatchObject({
		error:
			'Expected "checking" | "valid" | "invalid" | "not-found" | "unverifiable" | "not-checked" | "no-schema"\n  at ["schemaState"]',
		success: false,
	})
})

it('rejects get-event without eid', async () => {
	const agent = await mountAgent(session)

	expect(await agent.call('get-event', { namespace: 'app' })).toMatchObject({
		error: 'Missing key\n  at ["eid"]',
		success: false,
	})
})

it('rejects limit 0', async () => {
	const agent = await mountAgent(session)

	expect(await agent.call('list-events', { limit: 0 })).toMatchObject({
		error: 'Expected a value between 1 and 100\n  at ["limit"]',
		success: false,
	})
})
