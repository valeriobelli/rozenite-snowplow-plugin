import type * as Runtime from './src/react-native/runtime'
import type * as Hook from './src/react-native/use-snowplow-dev-tools'

type Implementation = typeof Hook & Pick<typeof Runtime, 'withSnowplowDevTools'>

const productionImplementation: Implementation = {
	useSnowplowDevTools: (): void => undefined,
	withSnowplowDevTools: (config) => config,
}

// Metro folds this condition in release builds, so the requires below and every device module behind them leave the
// bundle. A static import would keep them. The type imports above also put these files in the published build.
const implementation: Implementation =
	process.env.NODE_ENV === 'production'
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
