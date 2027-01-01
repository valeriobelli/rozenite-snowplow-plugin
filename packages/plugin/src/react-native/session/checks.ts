import * as Effect from 'effect/Effect'
import * as Exit from 'effect/Exit'
import * as FiberMap from 'effect/FiberMap'
import * as Scope from 'effect/Scope'

import { logUnexpected } from '../errors/guard'

export interface Checks {
	close: () => void
	start: (key: string, check: Effect.Effect<void>) => void
}

export const openChecks = (): Checks => {
	const scope = Scope.makeUnsafe()
	const running = Effect.runSync(Scope.provide(FiberMap.make<string>(), scope))
	const run = Effect.runSync(FiberMap.runtime(running)())

	return {
		close: () => {
			Effect.runFork(Scope.close(scope, Exit.void))
		},
		start: (key, check) => {
			run(key, logUnexpected(Effect.andThen(Effect.yieldNow, check)), { onlyIfMissing: true })
		},
	}
}
