import path from 'node:path'

import * as Schema from 'effect/Schema'
import { loadConfig, mergeConfig, runBuild } from 'metro'
import { describe, expect, it } from 'vitest'

const repoRoot = path.resolve(import.meta.dirname, '../../../../..')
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

const IndexedSourceMap = Schema.Struct({
	sections: Schema.Array(Schema.Struct({ map: Schema.Struct({ sources: Schema.Array(Schema.String) }) })),
})

const exampleAppMetroConfig = path.join(repoRoot, 'example/metro.config.js')

const testBundleOverrides = {
	reporter: { update: () => null },
	serializer: { getModulesRunBeforeMainModule: () => [] },
}

const modulePathsFromSourceMap = async (dev: boolean) => {
	const config = mergeConfig(await loadConfig({ config: exampleAppMetroConfig }), testBundleOverrides)
	const { map } = await runBuild(config, { dev, entry, minify: !dev, platform: 'ios', sourceMap: true })

	return Schema.decodeUnknownSync(IndexedSourceMap)(JSON.parse(map)).sections.flatMap((section) => section.map.sources)
}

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
			const devModules = await modulePathsFromSourceMap(true)
			const releaseModules = await modulePathsFromSourceMap(false)

			expectBundleHoldsEntryAndGuard(devModules)
			expectBundleHoldsEntryAndGuard(releaseModules)
			expect(devModules.some((modulePath) => modulePath.includes('capture/event-store'))).toBe(true)
			expect(devModules.some((modulePath) => modulePath.includes('@rozenite/agent-bridge'))).toBe(true)
			expect(releaseModules.filter((modulePath) => DEVICE_ONLY.some((name) => modulePath.includes(name)))).toEqual([])
		}
	)
})
