import { createRequire } from 'node:module'

import { defineConfig } from 'vitest/config'

const requireFromHere = createRequire(import.meta.url)

export default defineConfig({
	test: {
		alias: {
			// @rozenite/agent-bridge ships CommonJS, so Node gives it the CommonJS build of @rozenite/plugin-bridge while
			// ESM imports get the ESM one, and the agent tools would not see the test's RozeniteChannelProvider. Pointing every
			// import at the CommonJS build keeps one copy in tests. Metro bundles both copies of plugin-bridge and
			// agent-shared in an app, which works there because the Fusebox dispatcher keeps the last Domain per name.
			'@rozenite/plugin-bridge': requireFromHere.resolve('@rozenite/plugin-bridge'),
		},
		// fallow reads the JSON report to score each function's change risk from measured coverage.
		coverage: { include: ['src/**/*.{ts,tsx}', '*.ts'], provider: 'v8', reporter: ['json'] },
		environment: 'node',
		include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
	},
})
