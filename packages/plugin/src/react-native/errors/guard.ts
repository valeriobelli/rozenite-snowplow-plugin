import * as Cause from 'effect/Cause'
import * as Effect from 'effect/Effect'

const MESSAGE = 'rozenite-snowplow-plugin: unexpected error'

const loggedErrors = new Set<string>()

const errorKey = (cause: Cause.Cause<unknown>) => {
	const error = Cause.squash(cause)

	return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
}

const logOnce = (cause: Cause.Cause<unknown>) =>
	Effect.suspend(() => {
		const key = errorKey(cause)

		if (loggedErrors.has(key)) {
			return Effect.void
		}

		loggedErrors.add(key)

		return Effect.logWarning(MESSAGE, cause)
	})

export const logUnexpected = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<void, never, R> =>
	Effect.matchCauseEffect(effect, { onFailure: logOnce, onSuccess: () => Effect.void })

export const guard = (run: () => void): void => Effect.runSync(logUnexpected(Effect.sync(run)))
