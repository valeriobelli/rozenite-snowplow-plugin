import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'

import type { SnowplowEventMap } from '../shared/protocol'
import { changesMessage, snapshotMessage, testAnswerMessage } from '../shared/protocol'

const decodeSnapshotOption = Schema.decodeUnknownOption(snapshotMessage)

const decodeChangesOption = Schema.decodeUnknownOption(changesMessage)

const decodeTestAnswerOption = Schema.decodeUnknownOption(testAnswerMessage)

export const decodeSnapshot = (payload: unknown): null | SnowplowEventMap['snowplow:snapshot'] =>
	Option.getOrNull(decodeSnapshotOption(payload))

export const decodeChanges = (payload: unknown): null | SnowplowEventMap['snowplow:changes'] =>
	Option.getOrNull(decodeChangesOption(payload))

export const decodeTestAnswer = (payload: unknown): null | SnowplowEventMap['snowplow:test-registry-result'] =>
	Option.getOrNull(decodeTestAnswerOption(payload))
