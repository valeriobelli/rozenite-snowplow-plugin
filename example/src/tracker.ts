import { newTracker } from '@snowplow/react-native-tracker'

import { withSnowplowDevTools } from '../../packages/plugin/react-native'

// No collector runs yet: the emulator reaches the host as 10.0.2.2. The plugin captures the event before delivery.
const trackerReady = newTracker(withSnowplowDevTools({ endpoint: 'http://10.0.2.2:9090', namespace: 'app' }))

export const trackLinkClick = async () => {
	const tracker = await trackerReady

	tracker.trackSelfDescribingEvent({
		data: { targetUrl: 'https://example.com' },
		schema: 'iglu:com.snowplowanalytics.snowplow/link_click/jsonschema/1-0-1',
	})
}
