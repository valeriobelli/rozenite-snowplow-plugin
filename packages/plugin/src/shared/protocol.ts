import type { EventStore, StoreChange } from '../react-native/capture/event-store'
import type { TestResult } from '../react-native/registry/registry-client'
import type { PanelConfig, RegistryList } from '../react-native/registry/registry-list'

import type { CapturedEvent } from './types'

export type TrackerView = ReturnType<EventStore['trackers']>[number]

export type RegistryView = ReturnType<RegistryList['views']>[number]

// upstream: https://github.com/callstackincubator/rozenite/blob/bc4b7e7fbe038dcb33c129eac0c8be8521ca8cce/packages/plugin-bridge/src/client.ts#L64-L66 an event map must fit Record<string, unknown>, which an interface does not
// oxlint-disable-next-line typescript/consistent-type-definitions
export type SnowplowEventMap = {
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
