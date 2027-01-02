import type { SnowplowEventMap } from '../shared/protocol'
import type { CapturedEvent } from '../shared/types'
import { eventKey } from '../shared/types'

export type DeviceView = SnowplowEventMap['snowplow:snapshot']

type Changes = SnowplowEventMap['snowplow:changes']

export const mergeChanges = (view: DeviceView, { removed, trackers, upserted }: Changes): DeviceView => {
	const gone = new Set(removed.map(eventKey))
	const updates = new Map(upserted.map((event): [string, CapturedEvent] => [eventKey(event), event]))

	const kept = view.events
		.filter((event) => !gone.has(eventKey(event)))
		.map((event) => updates.get(eventKey(event)) ?? event)

	const known = new Set(kept.map(eventKey))

	const added = [...updates.values()]
		.filter((event) => !known.has(eventKey(event)) && !gone.has(eventKey(event)))
		.toReversed()

	return { ...view, events: [...added, ...kept], trackers }
}
