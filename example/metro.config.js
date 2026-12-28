const path = require('node:path')

const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config')
const { withRozenite } = require('@rozenite/metro')

const workspaceRoot = path.resolve(__dirname, '..')

// The workspace hoists dependencies to the root, and the example imports plugin sources from packages/.
const config = {
	resolver: {
		nodeModulesPaths: [path.resolve(__dirname, 'node_modules'), path.resolve(workspaceRoot, 'node_modules')],
	},
	// Workaround, not a fix: with React Native's default inlineRequires, arktype's @ark/schema evaluates its circular
	// imports in another order and throws at load ("Cannot read property 'name' of undefined" in BaseScope), so every
	// device module that imports arktype fails. Remove this once the plugin's device code loads on the default config.
	transformer: {
		getTransformOptions: async () => ({ transform: { experimentalImportSupport: false, inlineRequires: false } }),
	},
	watchFolders: [workspaceRoot],
}

module.exports = withRozenite(mergeConfig(getDefaultConfig(__dirname), config), {
	enabled: process.env.WITH_ROZENITE === 'true',
})
