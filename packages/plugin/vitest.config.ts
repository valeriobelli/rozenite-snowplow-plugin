import { createRequire } from 'node:module'

import { defineConfig } from 'vitest/config'

const requireFromHere = createRequire(import.meta.url)

const pluginBridgeCommonJsBuild = requireFromHere.resolve('@rozenite/plugin-bridge')

export default defineConfig({
	test: {
		alias: {
			'@rozenite/plugin-bridge': pluginBridgeCommonJsBuild,
		},
		coverage: { include: ['src/**/*.{ts,tsx}', '*.ts'], provider: 'v8', reporter: ['json'] },
		environment: 'node',
		include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
	},
})
