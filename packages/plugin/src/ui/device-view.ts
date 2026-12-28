import type { SnowplowEventMap } from '../shared/protocol'
import type { CapturedEvent } from '../shared/types'

export type DeviceView = SnowplowEventMap['snowplow:snapshot']

type Changes = SnowplowEventMap['snowplow:changes']

const keyOf = ({ eid, namespace }: { eid: string; namespace: string }) => `${namespace}\u0000${eid}`

// Events stay newest first: a known event keeps its place, new ones go on top with the latest first.
export const mergeChanges = (view: DeviceView, { removed, trackers, upserted }: Changes): DeviceView => {
	const gone = new Set(removed.map(keyOf))
	const updates = new Map(upserted.map((event): [string, CapturedEvent] => [keyOf(event), event]))
	const kept = view.events.filter((event) => !gone.has(keyOf(event))).map((event) => updates.get(keyOf(event)) ?? event)
	const known = new Set(kept.map(keyOf))
	const added = [...updates.values()]
		.filter((event) => !known.has(keyOf(event)) && !gone.has(keyOf(event)))
		.toReversed()

	return { ...view, events: [...added, ...kept], trackers }
}
