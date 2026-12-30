import type * as Hook from './src/react-native/hooks/use-snowplow-dev-tools'
import type * as Runtime from './src/react-native/session/runtime'

type Implementation = typeof Hook & Pick<typeof Runtime, 'withSnowplowDevTools'>

const productionImplementation: Implementation = {
	useSnowplowDevTools: (): void => undefined,
	withSnowplowDevTools: (config) => config,
}

const missingTextDecoder = (): boolean => {
	if (typeof Reflect.get(globalThis, 'TextDecoder') === 'function') {
		return false
	}

	// oxlint-disable-next-line eslint/no-console
	console.warn(
		'rozenite-snowplow-plugin is off: it needs a global TextDecoder that supports the fatal and ignoreBOM options. ' +
			'React Native 0.88 and later have one; on older versions, install a polyfill such as @exodus/bytes/encoding-lite.js and import it before the plugin.'
	)

	return true
}

const implementation: Implementation =
	process.env.NODE_ENV === 'production' || missingTextDecoder()
		? productionImplementation
		: {
				// oxlint-disable-next-line typescript/no-unsafe-type-assertion
				useSnowplowDevTools: (require('./src/react-native/hooks/use-snowplow-dev-tools') as typeof Hook)
					.useSnowplowDevTools,
				// oxlint-disable-next-line typescript/no-unsafe-type-assertion
				withSnowplowDevTools: (require('./src/react-native/session/runtime') as typeof Runtime).withSnowplowDevTools,
			}

export const { useSnowplowDevTools, withSnowplowDevTools } = implementation

export type { DevToolsOptions } from './src/react-native/capture/with-snowplow-dev-tools'
export type { CapturedEvent } from './src/shared/types'
