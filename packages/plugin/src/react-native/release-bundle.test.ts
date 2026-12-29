import path from 'node:path'

import * as Schema from 'effect/Schema'
import { loadConfig, mergeConfig, runBuild } from 'metro'
import { describe, expect, it } from 'vitest'

const repoRoot = path.resolve(import.meta.dirname, '../../../..')
const entry = path.join(import.meta.dirname, 'release-bundle-entry.ts')

const DEVICE_ONLY = [
	'capture/',
	'validation/',
	'registry/',
	'@cfworker/json-schema',
	'@rozenite/agent-bridge',
	'node_modules/effect/',
	'src/ui/',
]

const SourceMap = Schema.Struct({ sources: Schema.mutable(Schema.Array(Schema.String)) })

// The example app's own Metro config, so the test bundles the way an app does. The React Native CLI replaces the
// InitializeCore lookup, which fails outside it; the test bundle does not need that module.
const modulesOf = async (dev: boolean) => {
	const appConfig = await loadConfig({ config: path.join(repoRoot, 'example/metro.config.js') })
	const config = mergeConfig(appConfig, {
		reporter: { update: () => null },
		serializer: { getModulesRunBeforeMainModule: () => [] },
	})
	const { map } = await runBuild(config, { dev, entry, minify: !dev, platform: 'ios', sourceMap: true })

	// A release bundle has numeric module IDs, so the source map is the only list of paths.
	return Schema.decodeUnknownSync(SourceMap)(JSON.parse(map)).sources
}

// Without these, the negative check below would pass on an empty list.
const expectEntryAndGuard = (modules: string[]) => {
	expect(modules).toEqual(
		expect.arrayContaining([
			expect.stringContaining('release-bundle-entry'),
			expect.stringContaining('packages/plugin/react-native.ts'),
		])
	)
}

describe('the release bundle', () => {
	it('leaves the device code out', { timeout: 300_000 }, async () => {
		const devModules = await modulesOf(true)
		const releaseModules = await modulesOf(false)

		expectEntryAndGuard(devModules)
		expectEntryAndGuard(releaseModules)
		expect(devModules.some((modulePath) => modulePath.includes('capture/event-store'))).toBe(true)
		expect(devModules.some((modulePath) => modulePath.includes('@rozenite/agent-bridge'))).toBe(true)
		expect(releaseModules.filter((modulePath) => DEVICE_ONLY.some((name) => modulePath.includes(name)))).toEqual([])
	})
})
