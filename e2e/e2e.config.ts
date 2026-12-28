import { mobile } from '@e2e-dev/mobile'
import { defineConfig } from 'e2e'

import { BUNDLE_ID, METRO_URL } from './support/app'

// A debug build with Metro: the plugin is off in release builds, and Rozenite runs inside Metro.
export default defineConfig({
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
