import { useSnowplowDevTools, withSnowplowDevTools } from 'rozenite-snowplow-plugin'

export const config = withSnowplowDevTools({ endpoint: 'https://collector.example.com', namespace: 'app' })

export const hook = useSnowplowDevTools
