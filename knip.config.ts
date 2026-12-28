import type { KnipConfig } from 'knip'

const config: KnipConfig = {
	// Types such as RawError are exported as part of a module's contract and used by its other exports.
	ignoreExportsUsedInFile: { interface: true, type: true },
	workspaces: {
		// Scripts run by hand, such as the Snowplow Micro recording, and the end-to-end config and tests e2e loads.
		'.': { entry: ['scripts/*.mjs', 'e2e/e2e.config.ts', 'e2e/tests/**/*.e2e.ts'] },
		example: {
			// Type tests are checked by tsc and never imported.
			entry: ['index.js', 'src/App.tsx', 'src/*.typecheck.ts'],
			ignoreDependencies: [
				// @react-native/babel-preset loads these.
				'@babel/preset-env',
				'@babel/runtime',
				// The example imports the plugin by path.
				'rozenite-snowplow-plugin',
			],
			project: ['src/**/*.{ts,tsx}', '*.{js,ts}'],
		},
		'packages/plugin': {
			// The public entry, the file the release bundle test hands to Metro by path, and the panel Rozenite builds.
			entry: ['react-native.ts', 'src/react-native/release-bundle-entry.ts', 'rozenite.config.ts', 'src/ui/panel.tsx'],
			// The panel HTML that @rozenite/vite-plugin generates imports it.
			ignoreDependencies: ['react-native-web'],
			project: ['src/**/*.{ts,tsx}', '*.{ts,mts}'],
		},
	},
}

export default config
