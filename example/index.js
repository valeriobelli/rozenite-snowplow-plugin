import 'react-native-get-random-values'
import './src/install-text-decoder'
import { AppRegistry } from 'react-native'

import { name as appName } from './app.json'
import { App } from './src/App'

AppRegistry.registerComponent(appName, () => App)
