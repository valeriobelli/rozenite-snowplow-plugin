import * as NodeServices from '@effect/platform-node/NodeServices'
import { defineService } from 'e2e'
import * as Effect from 'effect/Effect'
import * as Exit from 'effect/Exit'
import { FetchHttpClient } from 'effect/http'
import * as Layer from 'effect/Layer'
import * as Scope from 'effect/Scope'
import { MICRO_STARTUP_TIMEOUT_MS, startMicro } from 'snowplow-micro-testing'

import { MICRO_PORT, SCHEMAS_PORT } from '../support/hosts'

const platform = Layer.mergeAll(NodeServices.layer, FetchHttpClient.layer)

export const micro = defineService({
	async *start({ signal }) {
		const scope = await Effect.runPromise(Scope.make())

		try {
			const running = await Effect.runPromise(
				startMicro({
					container: `rozenite-snowplow-e2e-micro-${process.pid}`,
					keep: false,
					port: MICRO_PORT,
					registryPort: SCHEMAS_PORT,
				}).pipe(Scope.provide(scope), Effect.provide(platform)),
				{ signal }
			)

			yield {
				bad: () =>
					Effect.runPromise(
						running.bad.pipe(
							Effect.map((events) =>
								events.flatMap(({ rawEvent: { parameters } }) => (parameters.eid === undefined ? [] : [parameters.eid]))
							)
						)
					),
				good: () =>
					Effect.runPromise(running.good.pipe(Effect.map((events) => events.map(({ event }) => event.event_id)))),
				reset: () => Effect.runPromise(running.reset),
			}
		} finally {
			await Effect.runPromise(Scope.close(scope, Exit.void))
		}
	},
	startupTimeout: MICRO_STARTUP_TIMEOUT_MS,
})
