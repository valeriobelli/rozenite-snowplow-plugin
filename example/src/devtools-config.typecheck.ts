import { newTracker } from '@snowplow/react-native-tracker'

import { withSnowplowDevTools } from '../../packages/plugin/react-native'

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

const wrappedConfigStaysATrackerConfiguration: Configuration = withSnowplowDevTools(fullConfig, {
	maxEvents: 100,
	validation: true,
})

export const pluginAcceptsTheRealTrackerConfiguration = () => newTracker(withSnowplowDevTools(fullConfig))

export const trackerAcceptsTheWrappedConfiguration = () => newTracker(wrappedConfigStaysATrackerConfiguration)
