import { Button, ScrollView, StyleSheet, Text } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { useSnowplowDevTools } from 'rozenite-snowplow-plugin'

import {
	trackAddToCart,
	trackFlakyEvent,
	trackRemoteRefEvent,
	trackScreenView,
	trackStructuredEvent,
	trackUnknownEvent,
} from './tracker'
import { VALIDATOR_CASES } from './validator-cases'

const styles = StyleSheet.create({
	container: { flex: 1 },
	content: { gap: 8, padding: 16 },
	title: { fontSize: 20, fontWeight: 'bold' },
})

const runCase = (passes: () => boolean) => {
	try {
		return passes()
	} catch {
		return false
	}
}

const onTrackValid = () => void trackAddToCart(true)
const onTrackInvalid = () => void trackAddToCart(false)
const onTrackUnknown = () => void trackUnknownEvent()
const onTrackStructured = () => void trackStructuredEvent()
const onTrackScreenView = () => void trackScreenView()
const onTrackRemoteRef = () => void trackRemoteRefEvent()
const onTrackFlaky = () => void trackFlakyEvent()

const results = VALIDATOR_CASES.map(({ name, passes }) => ({ name, passed: runCase(passes) }))

export const App = () => {
	useSnowplowDevTools()

	return (
		<SafeAreaProvider>
			<SafeAreaView style={styles.container}>
				<ScrollView contentContainerStyle={styles.content}>
					<Button onPress={onTrackValid} testID="track-valid-event" title="Track a valid event" />
					<Button onPress={onTrackInvalid} testID="track-invalid-event" title="Track an invalid event" />
					<Button onPress={onTrackUnknown} testID="track-unknown-event" title="Track an unknown event" />
					<Button onPress={onTrackStructured} testID="track-structured-event" title="Track a structured event" />
					<Button onPress={onTrackScreenView} testID="track-screen-view" title="Track a screen view" />
					<Button
						onPress={onTrackRemoteRef}
						testID="track-remote-ref-event"
						title="Track an event with a remote $ref"
					/>
					<Button onPress={onTrackFlaky} testID="track-flaky-event" title="Track an event on the flaky tracker" />
					<Text style={styles.title}>Validator spike</Text>
					{results.map(({ name, passed }) => (
						<Text key={name}>
							{passed ? 'PASS' : 'FAIL'} {name}
						</Text>
					))}
				</ScrollView>
			</SafeAreaView>
		</SafeAreaProvider>
	)
}
