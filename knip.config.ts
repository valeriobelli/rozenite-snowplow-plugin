import type { KnipConfig } from 'knip'

const config: KnipConfig = {
	// Types such as RawError are exported as part of a module's contract and used by its other exports.
	ignoreExportsUsedInFile: { interface: true, type: true },
	workspaces: {
		// Scripts run by hand, such as the Snowplow Micro recording.
		'.': { entry: ['scripts/*.mjs'] },
		example: {
			entry: ['index.js', 'src/App.tsx'],
			ignoreDependencies: [
				// @react-native/babel-preset loads these.
				'@babel/preset-env',
				'@babel/runtime',
				// The tracker and its native dependencies come in with the tracker setup; the plugin is still imported by path.
				'@react-native-async-storage/async-storage',
				'@snowplow/react-native-tracker',
				'react-native-get-random-values',
				'rozenite-snowplow-plugin',
			],
			project: ['src/**/*.{ts,tsx}', '*.{js,ts}'],
		},
		'packages/plugin': {
			project: ['src/**/*.{ts,tsx}', '*.{ts,mts}'],
		},
	},
}

export default config
