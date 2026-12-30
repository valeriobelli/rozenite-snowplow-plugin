import type { CapturedEvent } from '../../shared/types'
import type { StoreChange } from '../capture/event-store'

type EventKey = StoreChange['removed'][number]

type Entry = { event: CapturedEvent; kind: 'upserted' } | { key: EventKey; kind: 'removed' }

export interface Batcher {
	add: (change: StoreChange) => void
	cancel: () => void
	discard: () => void
	poke: () => void
}

const keyOf = ({ eid, namespace }: EventKey) => `${namespace}\u0000${eid}`

const drain = (entries: Map<string, Entry>): StoreChange => {
	const all = [...entries.values()]

	entries.clear()

	return {
		removed: all.flatMap((entry) => (entry.kind === 'removed' ? [entry.key] : [])),
		upserted: all.flatMap((entry) => (entry.kind === 'upserted' ? [entry.event] : [])),
	}
}

export const createBatcher = (flush: (change: StoreChange) => void): Batcher => {
	const latestEntryByEvent = new Map<string, Entry>()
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
				flush(drain(latestEntryByEvent))
			}, 0)
		)
	}

	return {
		add: ({ removed, upserted }) => {
			upserted.forEach((event) => {
				latestEntryByEvent.set(keyOf(event), { event, kind: 'upserted' })
			})

			removed.forEach((key) => {
				latestEntryByEvent.set(keyOf(key), { key, kind: 'removed' })
			})

			poke()
		},
		cancel: () => {
			cancelled.add('cancelled')
			clearTimeout(timer.get('pending'))
			timer.delete('pending')
			latestEntryByEvent.clear()
		},
		discard: () => {
			latestEntryByEvent.clear()
		},
		poke,
	}
}
