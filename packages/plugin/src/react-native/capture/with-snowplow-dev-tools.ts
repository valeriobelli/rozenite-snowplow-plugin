import { DEFAULT_MAX_EVENTS } from '../../shared/constants'

import type { EventStore, Outcome } from './event-store'

type Payload = Record<string, unknown>

interface RequestFailure {
	events: Payload[]
	message?: string
	status?: number
	willRetry: boolean
}

interface TrackerPlugin {
	afterTrack?: (payload: Payload) => void
}

// Typed locally because a dev dependency on the React Native tracker makes pnpm hoist a second React next to the
// example's. The example's type test (Task 10) checks this shape against the tracker's real Configuration.
export interface TrackerConfig {
	endpoint: string
	namespace: string
	onRequestFailure?: (data: RequestFailure, response?: Response) => void
	onRequestSuccess?: (data: Payload[], response: Response) => void
	plugins?: TrackerPlugin[]
}

interface Registry {
	key?: never
	name: string
	url: string
}

export interface DevToolsOptions {
	maxEvents?: number
	registries?: Registry[]
	validation?: boolean
}

interface WrapperDeps {
	onRegistries: (registries: Registry[]) => void
	store: EventStore
}

// A plugin error must never reach the app or stop an event, so every hook body runs through here.
const guard = (run: () => void) => {
	try {
		run()
	} catch {
		// Swallowed on purpose: see above.
	}
}

const failureOutcome = ({ message, status, willRetry }: RequestFailure): Outcome => ({
	delivery: willRetry ? 'retrying' : 'failed',
	...(message === undefined ? {} : { message }),
	...(status === undefined ? {} : { status }),
})

const register = ({ onRegistries, store }: WrapperDeps, config: TrackerConfig, options: DevToolsOptions) => {
	guard(() =>
		store.registerTracker({
			endpoint: config.endpoint,
			maxEvents: options.maxEvents ?? DEFAULT_MAX_EVENTS,
			namespace: config.namespace,
			validation: options.validation ?? true,
		})
	)

	const { registries } = options

	if (registries === undefined) {
		return
	}

	guard(() => onRegistries(registries))
}

const instrument = <C extends TrackerConfig>(store: EventStore, config: C) => {
	const { namespace, onRequestFailure, onRequestSuccess, plugins = [] } = config
	const plugin: TrackerPlugin = {
		afterTrack: (payload) => guard(() => store.capture(namespace, payload)),
	}

	return {
		...config,
		onRequestFailure: (failure: RequestFailure, response?: Response) => {
			guard(() => store.settle(namespace, failure.events, failureOutcome(failure)))
			onRequestFailure?.(failure, response)
		},
		onRequestSuccess: (batch: Payload[], response: Response) => {
			guard(() => store.settle(namespace, batch, { delivery: 'delivered', status: response.status }))
			onRequestSuccess?.(batch, response)
		},
		// First, so it already listens when a later plugin tracks an event while activating.
		plugins: [plugin, ...plugins],
	}
}

export const createWrapper = (deps: WrapperDeps) => {
	const wrapped = new WeakSet<TrackerConfig>()

	return <C extends TrackerConfig>(config: C, options: DevToolsOptions = {}): C => {
		if (wrapped.has(config)) {
			return config
		}

		register(deps, config, options)

		const result = instrument(deps.store, config)

		wrapped.add(result)

		return result
	}
}
