import { newTracker } from '@snowplow/react-native-tracker'

import { withSnowplowDevTools } from '../../packages/plugin/react-native'

const UNUSED_COLLECTOR_ON_ANDROID_EMULATOR_HOST = 'http://10.0.2.2:9090'

const trackerReady = newTracker(
	withSnowplowDevTools({ endpoint: UNUSED_COLLECTOR_ON_ANDROID_EMULATOR_HOST, namespace: 'app' })
)

export const trackLinkClick = async () => {
	const tracker = await trackerReady

	tracker.trackSelfDescribingEvent({
		data: { targetUrl: 'https://example.com' },
		schema: 'iglu:com.snowplowanalytics.snowplow/link_click/jsonschema/1-0-1',
	})
}
