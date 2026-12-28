const path = require('node:path')

const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config')
const { withRozenite } = require('@rozenite/metro')

const workspaceRoot = path.resolve(__dirname, '..')

// The workspace hoists dependencies to the root, and the example imports plugin sources from packages/.
const config = {
	resolver: {
		nodeModulesPaths: [path.resolve(__dirname, 'node_modules'), path.resolve(workspaceRoot, 'node_modules')],
	},
	watchFolders: [workspaceRoot],
}

module.exports = withRozenite(mergeConfig(getDefaultConfig(__dirname), config), {
	enabled: process.env.WITH_ROZENITE === 'true',
})
