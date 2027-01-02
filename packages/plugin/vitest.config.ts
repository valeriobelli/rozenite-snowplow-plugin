import { createRequire } from 'node:module'

import { configDefaults, defineConfig } from 'vitest/config'

const requireFromHere = createRequire(import.meta.url)

const pluginBridgeCommonJsBuild = requireFromHere.resolve('@rozenite/plugin-bridge')

const DIST_TESTS = ['src/react-native/entry/release-bundle-dist.test.ts']

export default defineConfig({
	test: {
		alias: {
			'@rozenite/plugin-bridge': pluginBridgeCommonJsBuild,
		},
		coverage: { include: ['src/**/*.{ts,tsx}', '*.ts'], provider: 'v8', reporter: ['json'] },
		environment: 'node',
		// The dist project bundles the built package, so it runs after a build. CI's build runs in parallel with the
		// unit tests.
		projects: [
			{
				extends: true,
				test: {
					exclude: [...configDefaults.exclude, ...DIST_TESTS],
					include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
					name: 'unit',
				},
			},
			{ extends: true, test: { include: DIST_TESTS, name: 'dist' } },
		],
	},
})
