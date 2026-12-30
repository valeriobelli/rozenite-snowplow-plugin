import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { CapturedEvent } from '../shared/types'

import { createBatcher } from './bridge-batcher'
import type { StoreChange } from './capture/event-store'

const event = (namespace: string, eid: string, delivery: CapturedEvent['delivery'] = 'queued'): CapturedEvent => ({
	delivery,
	eid,
	entitiesOnly: false,
	name: 'page_view',
	namespace,
	parts: [],
	payload: {},
	previousSession: false,
	schemaState: null,
	timestamp: 1,
})

const EMPTY: StoreChange = { removed: [], upserted: [] }

const nextMacrotask = () =>
	new Promise((resolve) => {
		setTimeout(resolve, 0)
	})

const flush = vi.fn<(change: StoreChange) => void>()

beforeEach(() => {
	flush.mockReset()
})

afterEach(() => {
	vi.useRealTimers()
})

it('sends only the last change of an event made within one tick', async () => {
	const batcher = createBatcher(flush)

	batcher.add({ removed: [], upserted: [event('app', '1')] })
	batcher.add({ removed: [], upserted: [event('app', '1', 'delivered')] })
	await nextMacrotask()

	expect(flush.mock.calls).toEqual([[{ removed: [], upserted: [event('app', '1', 'delivered')] }]])
})

it('sends an event that arrives and is evicted in the same change only as removed', async () => {
	const batcher = createBatcher(flush)

	batcher.add({ removed: [{ eid: '1', namespace: 'app' }], upserted: [event('app', '1')] })
	await nextMacrotask()

	expect(flush.mock.calls).toEqual([[{ removed: [{ eid: '1', namespace: 'app' }], upserted: [] }]])
})

it('keeps eid c of namespace a:b apart from eid b:c of namespace a', async () => {
	const batcher = createBatcher(flush)

	batcher.add({ removed: [], upserted: [event('a:b', 'c'), event('a', 'b:c')] })
	await nextMacrotask()

	expect(flush.mock.calls).toEqual([[{ removed: [], upserted: [event('a:b', 'c'), event('a', 'b:c')] }]])
})

it('sends changes that settle through promise chains right after a burst in the same flush', async () => {
	const batcher = createBatcher(flush)

	batcher.add({ removed: [], upserted: [event('app', '1')] })

	await Promise.resolve()
		.then(() => null)
		.then(() => batcher.add({ removed: [], upserted: [event('app', '2')] }))

	await nextMacrotask()

	expect(flush.mock.calls).toEqual([[{ removed: [], upserted: [event('app', '1'), event('app', '2')] }]])
})

it('drops pending changes on discard, because the snapshot sent instead already carries them', async () => {
	const batcher = createBatcher(flush)

	batcher.add({ removed: [], upserted: [event('app', '1')] })
	batcher.discard()
	await nextMacrotask()

	expect(flush.mock.calls).toEqual([[EMPTY]])
})

it('flushes an empty change on poke, so the flush can check state the store does not report', async () => {
	const batcher = createBatcher(flush)

	batcher.poke()
	await nextMacrotask()

	expect(flush.mock.calls).toEqual([[EMPTY]])
})

it('never flushes again after cancel, even when poked or given changes', () => {
	vi.useFakeTimers()

	const batcher = createBatcher(flush)

	batcher.add({ removed: [], upserted: [event('app', '1')] })
	batcher.cancel()
	batcher.poke()
	batcher.add({ removed: [], upserted: [event('app', '2')] })
	vi.runAllTimers()

	expect(flush).not.toHaveBeenCalled()
})
