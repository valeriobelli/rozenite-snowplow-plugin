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

const guard = (run: () => void) => {
	try {
		run()
	} catch {}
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
