import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'

import type { SnowplowEventMap } from '../shared/protocol'

import type { PanelConfig } from './registry/registry-list'

const Config = Schema.Struct({
	keys: Schema.Record(Schema.String, Schema.String),
	registries: Schema.mutable(Schema.Array(Schema.Struct({ name: Schema.String, url: Schema.String }))),
})

const TestRequest = Schema.Struct({ requestId: Schema.String, url: Schema.String })

const decodeConfigOption = Schema.decodeUnknownOption(Config)

const decodeTestRequestOption = Schema.decodeUnknownOption(TestRequest)

const isObject = Schema.is(Schema.Record(Schema.String, Schema.Unknown))

export const decodeConfig = (payload: unknown): null | PanelConfig => Option.getOrNull(decodeConfigOption(payload))

export const decodeTestRequest = (payload: unknown): null | SnowplowEventMap['snowplow:test-registry'] =>
	Option.getOrNull(decodeTestRequestOption(payload))

export const isEmptyMessage = (payload: unknown): boolean => isObject(payload)
