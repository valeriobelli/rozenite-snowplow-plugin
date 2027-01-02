import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'

import type { PanelConfig, SnowplowEventMap } from '../../shared/protocol'
import { panelConfig, testRequestMessage } from '../../shared/protocol'

const decodeConfigOption = Schema.decodeUnknownOption(panelConfig)

const decodeTestRequestOption = Schema.decodeUnknownOption(testRequestMessage)

const isObject = Schema.is(Schema.Record(Schema.String, Schema.Unknown))

export const decodeConfig = (payload: unknown): null | PanelConfig => Option.getOrNull(decodeConfigOption(payload))

export const decodeTestRequest = (payload: unknown): null | SnowplowEventMap['snowplow:test-registry'] =>
	Option.getOrNull(decodeTestRequestOption(payload))

export const isEmptyMessage = (payload: unknown): boolean => isObject(payload)
