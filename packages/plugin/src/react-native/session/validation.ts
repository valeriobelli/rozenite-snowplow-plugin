import * as Effect from 'effect/Effect'

import type { StoreChange } from '../../shared/protocol'
import type { CapturedEvent } from '../../shared/types'
import { eventKey } from '../../shared/types'
import type { EventStore } from '../capture/event-store'
import { guard } from '../errors/guard'
import type { SchemaResolver } from '../registry/schema-resolver'
import type { EventValidation } from '../validation/validate-event'
import { validateEvent } from '../validation/validate-event'

import type { Checks } from './checks'
import { openChecks } from './checks'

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

const validating = (store: EventStore, namespace: string) =>
	store.trackers().some((tracker) => tracker.namespace === namespace && tracker.validation)

const resetEvents = (store: EventStore, namespaces: Set<string>, result: SchemaResult) => {
	const events = store.events().filter((event) => namespaces.has(event.namespace))

	events.forEach((event) => {
		store.setSchemaResult(event.namespace, event.eid, result)
	})
}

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

type Runs = Map<'current', Checks>

const currentChecks = (runs: Runs) => runs.get('current') ?? openChecks()

const finish = (store: EventStore, event: CapturedEvent, result: EventValidation) => {
	if (!validating(store, event.namespace)) {
		return
	}

	store.setSchemaResult(event.namespace, event.eid, result)
}

const start = ({ resolver, store }: Deps, runs: Runs, event: CapturedEvent) => {
	if (event.schemaState !== 'checking') {
		return
	}

	currentChecks(runs).start(
		eventKey(event),
		Effect.flatMap(validateEvent(event.payload, resolver), (result) => Effect.sync(() => finish(store, event, result)))
	)
}

const revalidate = ({ resolver, store }: Deps, runs: Runs, bypassCache: boolean) => {
	resolver.reset({ bypassCache })
	currentChecks(runs).close()
	runs.set('current', openChecks())

	const namespaces = store
		.trackers()
		.filter((tracker) => tracker.validation)
		.map((tracker) => tracker.namespace)

	resetEvents(store, new Set(namespaces), CHECKING)
}

export const createValidation = (deps: Deps): Validation => {
	const runs: Runs = new Map([['current', openChecks()]])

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
