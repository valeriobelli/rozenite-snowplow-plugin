import type { EventStore, StoreChange } from '../react-native/capture/event-store'
import type { TestResult } from '../react-native/registry/registry-client'
import type { PanelConfig, RegistryList } from '../react-native/registry/registry-list'

import type { CapturedEvent } from './types'

export type TrackerView = ReturnType<EventStore['trackers']>[number]

export type RegistryView = ReturnType<RegistryList['views']>[number]

// A type alias, not an interface: Rozenite requires TEventMap extends Record<string, unknown>,
// and an interface has no implicit index signature.
// oxlint-disable-next-line typescript/consistent-type-definitions
export type SnowplowEventMap = {
	// Sent by the bridge itself.
	'plugin-mounted': unknown
	'snowplow:changes': StoreChange & { trackers: TrackerView[] }
	'snowplow:clear': Record<string, never>
	'snowplow:recheck': Record<string, never>
	'snowplow:request-snapshot': PanelConfig
	'snowplow:set-config': PanelConfig
	'snowplow:snapshot': {
		events: CapturedEvent[]
		registries: RegistryView[]
		trackers: TrackerView[]
		validation: boolean
	}
	'snowplow:test-registry': { requestId: string; url: string }
	'snowplow:test-registry-result': { requestId: string; result: TestResult }
}
