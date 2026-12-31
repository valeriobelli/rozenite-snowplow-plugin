import { mobile } from '@e2e-dev/mobile'
import { defineConfig } from 'e2e'

import { fakeCollector } from './services/fake-collector'
import { micro } from './services/micro'
import { schemas } from './services/schemas'
import { BUNDLE_ID, METRO_URL } from './support/app'

export default defineConfig({
	services: { fakeCollector, micro, schemas },
	targets: [
		{
			app: {
				bundleId: BUNDLE_ID,
				command: {
					args: ['start'],
					cwd: '../example',
					executable: 'pnpm',
					log: '.e2e/logs/metro.log',
					startupTimeout: 120_000,
				},
				readyUrl: `${METRO_URL}/status`,
			},
			engine: mobile({ platform: 'android' }),
			name: 'android',
		},
	],
	workers: 1,
})
