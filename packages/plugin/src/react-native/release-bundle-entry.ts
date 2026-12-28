import { useSnowplowDevTools, withSnowplowDevTools } from '../../react-native'

// Bundled by release-bundle.test.ts only: it uses both exports so Metro cannot treat the entry as unused.
export const config = withSnowplowDevTools({ endpoint: 'https://collector.example.com', namespace: 'app' })

export const hook = useSnowplowDevTools
