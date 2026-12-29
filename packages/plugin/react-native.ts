import type * as Runtime from './src/react-native/runtime'
import type * as Hook from './src/react-native/use-snowplow-dev-tools'

type Implementation = typeof Hook & Pick<typeof Runtime, 'withSnowplowDevTools'>

const productionImplementation: Implementation = {
	useSnowplowDevTools: (): void => undefined,
	withSnowplowDevTools: (config) => config,
}

// Effect's Schema builds a TextDecoder at load, and Hermes has none: without the app's polyfill every device module
// would fail to load and crash the app's render, so the plugin turns itself off instead.
const missingTextDecoder = (): boolean => {
	if (typeof Reflect.get(globalThis, 'TextDecoder') === 'function') {
		return false
	}

	// oxlint-disable-next-line eslint/no-console -- the app's developer must see why the plugin is off, and no logger exists.
	console.warn(
		'rozenite-snowplow-plugin is off: it needs a global TextDecoder that supports the fatal and ignoreBOM options. ' +
			'Install a polyfill such as @bacons/text-decoder and import it before the plugin.'
	)

	return true
}

// Metro folds this condition in release builds, so the requires below and every device module behind them leave the
// bundle. A static import would keep them. The type imports above also put these files in the published build.
const implementation: Implementation =
	process.env.NODE_ENV === 'production' || missingTextDecoder()
		? productionImplementation
		: {
				// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- require returns any; the module type is known.
				useSnowplowDevTools: (require('./src/react-native/use-snowplow-dev-tools') as typeof Hook).useSnowplowDevTools,
				// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- require returns any; the module type is known.
				withSnowplowDevTools: (require('./src/react-native/runtime') as typeof Runtime).withSnowplowDevTools,
			}

export const { useSnowplowDevTools, withSnowplowDevTools } = implementation

export type { DevToolsOptions } from './src/react-native/capture/with-snowplow-dev-tools'
export type { CapturedEvent } from './src/shared/types'
