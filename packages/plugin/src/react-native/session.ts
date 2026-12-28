import { normalizeUrl } from '../shared/registry-url'

import type { EventStore } from './capture/event-store'
import { createEventStore } from './capture/event-store'
import { createWrapper } from './capture/with-snowplow-dev-tools'
import type { RegistryClient, TestResult } from './registry/registry-client'
import { createRegistryClient } from './registry/registry-client'
import type { PanelConfig, RegistryList } from './registry/registry-list'
import { createRegistryList } from './registry/registry-list'
import { createSchemaResolver } from './registry/schema-resolver'
import { createValidation, followValidationFlag, guard } from './session-validation'

export interface Session {
	applyPanelConfig: (config: PanelConfig) => void
	recheck: () => void
	registries: () => ReturnType<RegistryList['views']>
	store: EventStore
	// Called after a wrap or a registry test, whose tracker and registry changes the store does not report.
	subscribe: (listener: () => void) => () => void
	testRegistry: (url: string) => Promise<TestResult>
	wrap: ReturnType<typeof createWrapper>
}

interface Deps {
	fetch: typeof fetch
}

const testRegistry = async (list: RegistryList, client: RegistryClient, url: string): Promise<TestResult> => {
	const normalized = normalizeUrl(url)
	const registry = list.all().find((entry) => entry.url === normalized)

	if (registry === undefined) {
		return { kind: 'failed', reason: 'unknown registry' }
	}

	const result = await client.test(registry).catch((): TestResult => ({ kind: 'failed', reason: 'unexpected error' }))

	if (result.kind === 'failed' && result.redirected === true) {
		list.markRedirected(registry.url)
	}

	return result
}

const createListeners = () => {
	const listeners = new Set<() => void>()

	return {
		notify: () =>
			listeners.forEach((listener) => {
				guard(listener)
			}),
		subscribe: (listener: () => void) => {
			listeners.add(listener)

			return () => {
				listeners.delete(listener)
			}
		},
	}
}

export const createSession = (deps: Deps): Session => {
	const store = createEventStore()
	const list = createRegistryList()
	const client = createRegistryClient(deps.fetch)
	const resolver = createSchemaResolver({ client, list })
	const validation = createValidation({ resolver, store })

	// Exposed too, so that any caller registering a tracker follows the latest validation flag.
	const tracked = followValidationFlag(store)

	store.subscribe(validation.listen)

	const wrap = createWrapper({
		onRegistries: (registries) => {
			if (list.addConfig(registries)) {
				validation.revalidate({ bypassCache: false })
			}
		},
		store: tracked,
	})

	const { notify, subscribe } = createListeners()

	return {
		applyPanelConfig: (config) =>
			guard(() => {
				if (!list.setPanelConfig(config)) {
					return
				}

				validation.revalidate({ bypassCache: false })
			}),
		recheck: () => guard(() => validation.revalidate({ bypassCache: true })),
		registries: () => list.views(),
		store: tracked,
		subscribe,
		testRegistry: (url) =>
			testRegistry(list, client, url).finally(() => {
				notify()
			}),
		wrap: (config, options) => {
			const wrapped = wrap(config, options)

			notify()

			return wrapped
		},
	}
}
