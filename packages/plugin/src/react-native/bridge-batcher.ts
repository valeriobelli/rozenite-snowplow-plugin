import type { CapturedEvent } from '../shared/types'

import type { StoreChange } from './capture/event-store'

type EventKey = StoreChange['removed'][number]

type Entry = { event: CapturedEvent; kind: 'upserted' } | { key: EventKey; kind: 'removed' }

export interface Batcher {
	add: (change: StoreChange) => void
	// Stops the pending flush for good.
	cancel: () => void
	// Drops what is pending, because a snapshot sent now already carries it.
	discard: () => void
	// Flushes on the next tick even with nothing pending, so the flush can look at state the store does not report.
	poke: () => void
}

// A separator no namespace contains, so 'a:b' + 'c' and 'a' + 'b:c' stay apart.
const keyOf = ({ eid, namespace }: EventKey) => `${namespace}\u0000${eid}`

const drain = (entries: Map<string, Entry>): StoreChange => {
	const all = [...entries.values()]

	entries.clear()

	return {
		removed: all.flatMap((entry) => (entry.kind === 'removed' ? [entry.key] : [])),
		upserted: all.flatMap((entry) => (entry.kind === 'upserted' ? [entry.event] : [])),
	}
}

// A timer rather than a microtask: validation results settle through promise chains, so a macrotask also gathers
// the results that resolve right after a burst of events into the same message.
export const createBatcher = (flush: (change: StoreChange) => void): Batcher => {
	// Keyed by namespace and eid, so the last change of an event replaces the earlier ones.
	const entries = new Map<string, Entry>()
	// A Map and a Set hold the timer and the cancelled flag, because the lint rules forbid let and allow mutating these.
	const timer = new Map<'pending', ReturnType<typeof setTimeout>>()
	const cancelled = new Set<'cancelled'>()

	const poke = () => {
		if (timer.has('pending') || cancelled.has('cancelled')) {
			return
		}

		timer.set(
			'pending',
			setTimeout(() => {
				timer.delete('pending')
				flush(drain(entries))
			}, 0)
		)
	}

	return {
		// Removals go last: an event can arrive and be evicted in the same change, and it is gone.
		add: ({ removed, upserted }) => {
			upserted.forEach((event) => {
				entries.set(keyOf(event), { event, kind: 'upserted' })
			})
			removed.forEach((key) => {
				entries.set(keyOf(key), { key, kind: 'removed' })
			})
			poke()
		},
		cancel: () => {
			cancelled.add('cancelled')
			clearTimeout(timer.get('pending'))
			timer.delete('pending')
			entries.clear()
		},
		discard: () => {
			entries.clear()
		},
		poke,
	}
}
