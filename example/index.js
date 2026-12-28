// The tracker's uuid needs crypto.getRandomValues, which Hermes lacks; this must load first.
import 'react-native-get-random-values'
import { AppRegistry } from 'react-native'

import { name as appName } from './app.json'
import { App } from './src/App'

AppRegistry.registerComponent(appName, () => App)
