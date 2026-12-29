// The tracker's uuid needs crypto.getRandomValues, which Hermes lacks; this must load first.
import 'react-native-get-random-values'
// The plugin's validation library builds a TextDecoder at load, which Hermes lacks; this must load before the plugin.
import '@bacons/text-decoder/install'
import { AppRegistry } from 'react-native'

import { name as appName } from './app.json'
import { App } from './src/App'

AppRegistry.registerComponent(appName, () => App)
