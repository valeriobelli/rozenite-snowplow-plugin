import { randomUUID } from 'node:crypto'

import * as Clock from 'effect/Clock'
import * as Effect from 'effect/Effect'
import * as Schedule from 'effect/Schedule'
import type { Micro } from 'snowplow-micro-testing'

import { eventFields, type FidelityCase } from '../cases.mts'
import type { Verdict } from '../micro-results.mts'

import { verdictsOf } from './verdicts.mts'

export const send = Effect.fnUntraced(function* (micro: Micro, testCase: FidelityCase) {
	const now = yield* Clock.currentTimeMillis

	yield* micro
		.track({
			aid: testCase.id,
			dtm: String(now),
			eid: randomUUID(),
			p: 'mob',
			tv: 'rozenite-fidelity-0',
			...eventFields(testCase),
		})
		.pipe(Effect.mapError((cause) => new Error(`collector rejected ${testCase.id}`, { cause })))
})

export const waitForVerdicts = (micro: Micro, ids: ReadonlyArray<string>) =>
	Effect.all([micro.good, micro.bad]).pipe(
		Effect.map(([good, bad]) => verdictsOf(good, bad)),
		Effect.repeat({
			schedule: Schedule.spaced('1 second'),
			times: 60,
			until: (results: ReadonlyMap<string, Verdict>) => ids.every((id) => results.has(id)),
		})
	)
