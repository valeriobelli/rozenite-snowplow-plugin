const path = require('node:path')

const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config')
const { withRozenite } = require('@rozenite/metro')

const workspaceRoot = path.resolve(__dirname, '..')

const hoistedNodeModules = path.resolve(workspaceRoot, 'node_modules')

const config = {
	resolver: {
		nodeModulesPaths: [path.resolve(__dirname, 'node_modules'), hoistedNodeModules],
	},
	watchFolders: [workspaceRoot],
}

module.exports = withRozenite(mergeConfig(getDefaultConfig(__dirname), config), {
	enabled: process.env.WITH_ROZENITE === 'true',
})
