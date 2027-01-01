import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { bundledModulePaths, deviceOnlyModules } from '../../test-support/metro-bundle'

const exampleAppMetroConfig = path.resolve(import.meta.dirname, '../../../../../example/metro.config.js')

const entry = path.join(import.meta.dirname, 'release-bundle-entry.ts')

const expectBundleHoldsEntryAndGuard = (modules: string[]) => {
	expect(modules).toEqual(
		expect.arrayContaining([
			expect.stringContaining('release-bundle-entry'),
			expect.stringContaining('packages/plugin/react-native.ts'),
		])
	)
}

describe('the release bundle', () => {
	it(
		'leaves the device code out of a bundle that still holds the entry and its guard',
		{ timeout: 300_000 },
		async () => {
			const devModules = await bundledModulePaths(exampleAppMetroConfig, entry, true)
			const releaseModules = await bundledModulePaths(exampleAppMetroConfig, entry, false)

			expectBundleHoldsEntryAndGuard(devModules)
			expectBundleHoldsEntryAndGuard(releaseModules)
			expect(devModules.some((modulePath) => modulePath.includes('capture/event-store'))).toBe(true)
			expect(devModules.some((modulePath) => modulePath.includes('@rozenite/agent-bridge'))).toBe(true)
			expect(deviceOnlyModules(releaseModules)).toEqual([])
		}
	)
})
