import * as Schema from 'effect/Schema'

import { capturedEvent, mutableArray } from './types'

const trackerView = Schema.Struct({
	endpoint: Schema.String,
	eventCount: Schema.Number,
	namespace: Schema.String,
	validation: Schema.Boolean,
})

export type TrackerView = typeof trackerView.Type

const registryView = Schema.Struct({
	keySet: Schema.Boolean,
	name: Schema.String,
	source: Schema.Literals(['central', 'config', 'panel']),
	url: Schema.String,
	warning: Schema.NullOr(Schema.String),
})

export type RegistryView = typeof registryView.Type

export const panelConfig = Schema.Struct({
	keys: Schema.Record(Schema.String, Schema.String),
	registries: mutableArray(Schema.Struct({ name: Schema.String, url: Schema.String })),
})

export type PanelConfig = typeof panelConfig.Type

const testResult = Schema.Union([
	Schema.Struct({
		kind: Schema.Literal('failed'),
		reason: Schema.String,
		redirected: Schema.optionalKey(Schema.Literal(true)),
	}),
	Schema.Struct({ kind: Schema.Literals(['ok', 'rejected', 'untestable']) }),
])

export type TestResult = typeof testResult.Type

const eventKey = Schema.Struct({ eid: Schema.String, namespace: Schema.String })

export type EventKey = typeof eventKey.Type

const storeChange = Schema.Struct({ removed: mutableArray(eventKey), upserted: mutableArray(capturedEvent) })

export type StoreChange = typeof storeChange.Type

export const snapshotMessage = Schema.Struct({
	events: mutableArray(capturedEvent),
	registries: mutableArray(registryView),
	trackers: mutableArray(trackerView),
	validation: Schema.Boolean,
})

export const changesMessage = Schema.Struct({ ...storeChange.fields, trackers: mutableArray(trackerView) })

export const testRequestMessage = Schema.Struct({ requestId: Schema.String, url: Schema.String })

export const testAnswerMessage = Schema.Struct({ requestId: Schema.String, result: testResult })

// upstream: https://github.com/callstackincubator/rozenite/blob/bc4b7e7fbe038dcb33c129eac0c8be8521ca8cce/packages/plugin-bridge/src/client.ts#L64-L66 an event map must fit Record<string, unknown>, which an interface does not
// oxlint-disable-next-line typescript/consistent-type-definitions
export type SnowplowEventMap = {
	'plugin-mounted': unknown
	'snowplow:changes': typeof changesMessage.Type
	'snowplow:clear': Record<string, never>
	'snowplow:recheck': Record<string, never>
	'snowplow:request-snapshot': PanelConfig
	'snowplow:set-config': PanelConfig
	'snowplow:snapshot': typeof snapshotMessage.Type
	'snowplow:test-registry': typeof testRequestMessage.Type
	'snowplow:test-registry-result': typeof testAnswerMessage.Type
}
