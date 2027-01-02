import { newTracker } from '@snowplow/react-native-tracker'
import { Platform } from 'react-native'
import { withSnowplowDevTools } from 'rozenite-snowplow-plugin'

const collectorUrl = Platform.select({
	android: 'http://10.0.2.2:9090',
	default: 'http://localhost:9090',
})

const registryUrl = Platform.select({
	android: 'http://10.0.2.2:8099',
	default: 'http://localhost:8099',
})

const flakyCollectorUrl = Platform.select({
	android: 'http://10.0.2.2:9091',
	default: 'http://localhost:9091',
})

const trackerReady = newTracker(
	withSnowplowDevTools(
		{ endpoint: collectorUrl, namespace: 'app' },
		{ registries: [{ name: 'Local schemas', url: registryUrl }] }
	)
)

const flakyTrackerReady = newTracker(withSnowplowDevTools({ endpoint: flakyCollectorUrl, namespace: 'flaky' }))

export const trackAddToCart = async (valid: boolean) => {
	const tracker = await trackerReady

	tracker.trackSelfDescribingEvent({
		data: valid ? { item: 'coffee', quantity: 2 } : { item: 'coffee', quantity: 'two' },
		schema: 'iglu:com.acme/add_to_cart/jsonschema/1-0-0',
	})
}

export const trackUnknownEvent = async () => {
	const tracker = await trackerReady

	tracker.trackSelfDescribingEvent({
		data: { item: 'coffee', quantity: 2 },
		schema: 'iglu:com.acme/unknown_event/jsonschema/1-0-0',
	})
}

export const trackStructuredEvent = async () => {
	const tracker = await trackerReady

	tracker.trackStructuredEvent({
		action: 'add',
		category: 'cart',
		label: 'coffee',
		property: 'item',
		value: 2,
	})
}

export const trackScreenView = async () => {
	const tracker = await trackerReady

	tracker.trackScreenViewEvent({ name: 'Example screen' })
}

export const trackRemoteRefEvent = async () => {
	const tracker = await trackerReady

	tracker.trackSelfDescribingEvent({
		data: { link: { targetUrl: 'https://example.com' } },
		schema: 'iglu:com.acme/remote_ref/jsonschema/1-0-0',
	})
}

export const trackFlakyEvent = async () => {
	const tracker = await flakyTrackerReady

	tracker.trackSelfDescribingEvent({
		data: { item: 'coffee', quantity: 1 },
		schema: 'iglu:com.acme/add_to_cart/jsonschema/1-0-0',
	})
}
