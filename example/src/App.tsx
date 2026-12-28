import { Button, ScrollView, StyleSheet, Text } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'

import { useSnowplowDevTools } from '../../packages/plugin/react-native'

import { trackLinkClick } from './tracker'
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

const onTrackValid = () => void trackLinkClick()

const results = VALIDATOR_CASES.map(({ name, passes }) => ({ name, passed: runCase(passes) }))

export const App = () => {
	useSnowplowDevTools()

	return (
		<SafeAreaProvider>
			<SafeAreaView style={styles.container}>
				<ScrollView contentContainerStyle={styles.content}>
					<Button onPress={onTrackValid} testID="track-valid-event" title="Track a valid event" />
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
