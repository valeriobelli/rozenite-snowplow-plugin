import { useSnowplowDevTools, withSnowplowDevTools } from '../../../react-native'

export const config = withSnowplowDevTools({ endpoint: 'https://collector.example.com', namespace: 'app' })

export const hook = useSnowplowDevTools
