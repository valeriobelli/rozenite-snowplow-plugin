const { useSnowplowDevTools, withSnowplowDevTools } = require('rozenite-snowplow-plugin')

module.exports = {
	config: withSnowplowDevTools({ endpoint: 'https://collector.example.com', namespace: 'app' }),
	hook: useSnowplowDevTools,
}
