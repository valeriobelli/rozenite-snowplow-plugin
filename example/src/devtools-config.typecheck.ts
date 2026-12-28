import { newTracker } from '@snowplow/react-native-tracker'

import { withSnowplowDevTools } from '../../packages/plugin/react-native'

// Checked by tsc only, never run. The plugin types the tracker config locally (see capture/with-snowplow-dev-tools.ts),
// so this file proves the real Configuration still fits it and comes back unchanged.
type Configuration = Parameters<typeof newTracker>[0]

type FullConfig = Required<
	Pick<
		Configuration,
		| 'encodeBase64'
		| 'endpoint'
		| 'eventMethod'
		| 'namespace'
		| 'onRequestFailure'
		| 'onRequestSuccess'
		| 'plugins'
		| 'sessionContext'
	>
>

declare const fullConfig: FullConfig

const wrapped: Configuration = withSnowplowDevTools(fullConfig, { maxEvents: 100, validation: true })

export const createTracker = () => newTracker(withSnowplowDevTools(fullConfig))

export const createWrappedTracker = () => newTracker(wrapped)

export const rejectsRegistryKeys = () =>
	// @ts-expect-error Registry keys are entered in the panel only, never in app code.
	withSnowplowDevTools(fullConfig, { registries: [{ key: 'c', name: 'a', url: 'https://iglu.example.com' }] })
