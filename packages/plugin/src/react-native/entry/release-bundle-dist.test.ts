import { existsSync } from 'node:fs'
import path from 'node:path'

import { beforeAll, describe, expect, it } from 'vitest'

import { bundledModulePaths, deviceOnlyModules } from '../../test-support/metro-bundle'

const pluginRoot = path.resolve(import.meta.dirname, '../../..')

const exampleAppMetroConfig = path.resolve(pluginRoot, '../../example/metro.config.js')

const PUBLISHED_ENTRIES = [
	{ dist: 'dist/react-native/react-native.js', fixture: 'release-bundle-import-entry.js', via: 'import' },
	{ dist: 'dist/react-native/cjs/react-native.js', fixture: 'release-bundle-require-entry.js', via: 'require' },
]

beforeAll(() => {
	const missing = PUBLISHED_ENTRIES.filter(({ dist }) => !existsSync(path.join(pluginRoot, dist)))

	if (missing.length > 0) {
		throw new Error(`Build the plugin first with pnpm build: ${missing.map(({ dist }) => dist).join(', ')} is missing`)
	}
})

describe.each(PUBLISHED_ENTRIES)('the published entry an app reaches through $via', ({ dist, fixture }) => {
	it(
		'keeps the device code in a development bundle and leaves it out of a release bundle',
		{ timeout: 300_000 },
		async () => {
			const entry = path.join(import.meta.dirname, fixture)
			const devModules = await bundledModulePaths(exampleAppMetroConfig, entry, true)
			const releaseModules = await bundledModulePaths(exampleAppMetroConfig, entry, false)

			expect(devModules).toEqual(expect.arrayContaining([expect.stringContaining(`packages/plugin/${dist}`)]))
			expect(releaseModules).toEqual(expect.arrayContaining([expect.stringContaining(`packages/plugin/${dist}`)]))
			expect(devModules.some((modulePath) => modulePath.includes('capture/event-store'))).toBe(true)
			expect(deviceOnlyModules(releaseModules)).toEqual([])
		}
	)
})
