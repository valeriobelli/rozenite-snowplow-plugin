import type { CapturedEvent } from '../shared/types'

import type { EventStore, StoreChange } from './capture/event-store'
import type { SchemaResolver } from './registry/schema-resolver'
import type { EventValidation } from './validation/validate-event'
import { validateEvent } from './validation/validate-event'

type SchemaResult = Pick<CapturedEvent, 'entitiesOnly' | 'parts' | 'schemaState'>

interface Deps {
	resolver: SchemaResolver
	store: EventStore
}

export interface Validation {
	listen: (change: StoreChange) => void
	revalidate: (options: { bypassCache: boolean }) => void
}

const CHECKING: SchemaResult = { entitiesOnly: false, parts: [], schemaState: 'checking' }

const OFF: SchemaResult = { entitiesOnly: false, parts: [], schemaState: null }

// A plugin error must never reach the app, and session callbacks run inside its calls.
export const guard = (run: () => void) => {
	try {
		run()
	} catch {
		// Swallowed on purpose: see above.
	}
}

const keyOf = ({ eid, namespace }: CapturedEvent) => `${namespace}\u0000${eid}`

const validating = (store: EventStore, namespace: string) =>
	store.trackers().some((tracker) => tracker.namespace === namespace && tracker.validation)

const resetEvents = (store: EventStore, namespaces: Set<string>, result: SchemaResult) => {
	const events = store.events().filter((event) => namespaces.has(event.namespace))

	events.forEach((event) => {
		store.setSchemaResult(event.namespace, event.eid, result)
	})
}

// The wrapper registers trackers through this view, so that the latest validation flag of a namespace also applies
// to the events already in its buffer.
export const followValidationFlag = (store: EventStore): EventStore => ({
	...store,
	registerTracker: (tracker) => {
		const before = store.trackers().find(({ namespace }) => namespace === tracker.namespace)

		store.registerTracker(tracker)

		if (before === undefined || before.validation === tracker.validation) {
			return
		}

		resetEvents(store, new Set([tracker.namespace]), tracker.validation ? CHECKING : OFF)
	},
})

interface Runs {
	pending: Map<string, number>
	// Bumped on every reset: a result of an older run is replaced by the revalidation, never written.
	run: Map<'current', number>
}

const currentRun = (runs: Runs) => runs.run.get('current') ?? 0

const finish = ({ store }: Deps, runs: Runs, event: CapturedEvent, started: number, result: EventValidation) => {
	const key = keyOf(event)

	if (runs.pending.get(key) === started) {
		runs.pending.delete(key)
	}

	if (started !== currentRun(runs) || result.kind === 'abandoned' || !validating(store, event.namespace)) {
		return
	}

	const { entitiesOnly, parts, schemaState } = result

	store.setSchemaResult(event.namespace, event.eid, { entitiesOnly, parts, schemaState })
}

const start = (deps: Deps, runs: Runs, event: CapturedEvent) => {
	const key = keyOf(event)
	const started = currentRun(runs)

	// A delivery update re-emits an event that is still being checked.
	if (event.schemaState !== 'checking' || runs.pending.get(key) === started) {
		return
	}

	runs.pending.set(key, started)

	// Deferred, so that tracking an event never waits for its check.
	Promise.resolve()
		.then(() => validateEvent(event.payload, deps.resolver))
		.then((result) => finish(deps, runs, event, started, result))
		.catch(() => {
			runs.pending.delete(key)
		})
}

const revalidate = ({ resolver, store }: Deps, runs: Runs, bypassCache: boolean) => {
	resolver.reset({ bypassCache })
	runs.run.set('current', currentRun(runs) + 1)
	runs.pending.clear()

	const namespaces = store
		.trackers()
		.filter((tracker) => tracker.validation)
		.map((tracker) => tracker.namespace)

	resetEvents(store, new Set(namespaces), CHECKING)
}

export const createValidation = (deps: Deps): Validation => {
	const runs: Runs = { pending: new Map(), run: new Map([['current', 0]]) }

	return {
		listen: (change) =>
			guard(() =>
				change.upserted.forEach((event) => {
					start(deps, runs, event)
				})
			),
		revalidate: ({ bypassCache }) => revalidate(deps, runs, bypassCache),
	}
}
