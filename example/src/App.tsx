import { Text } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'

export const App = () => (
	<SafeAreaProvider>
		<SafeAreaView>
			<Text>Snowplow plugin example</Text>
		</SafeAreaView>
	</SafeAreaProvider>
)
