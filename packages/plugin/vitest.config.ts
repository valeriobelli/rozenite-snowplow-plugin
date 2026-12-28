import { createRequire } from 'node:module'

import { defineConfig } from 'vitest/config'

const requireFromHere = createRequire(import.meta.url)

export default defineConfig({
	test: {
		alias: {
			// @rozenite/agent-bridge ships CommonJS, so Node gives it the CommonJS build of @rozenite/plugin-bridge while
			// ESM imports get the ESM one. Two copies mean two React contexts, and the agent tools would not see the test's
			// RozeniteChannelProvider. Pointing every import at the CommonJS build keeps one copy.
			'@rozenite/plugin-bridge': requireFromHere.resolve('@rozenite/plugin-bridge'),
		},
		environment: 'node',
		include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
	},
})
