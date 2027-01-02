import * as Schema from 'effect/Schema'
import { loadConfig, mergeConfig, runBuild } from 'metro'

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

const testBundleOverrides = {
	reporter: { update: () => null },
	serializer: { getModulesRunBeforeMainModule: () => [] },
}

export const bundledModulePaths = async (metroConfig: string, entry: string, dev: boolean): Promise<string[]> => {
	const config = mergeConfig(await loadConfig({ config: metroConfig }), testBundleOverrides)
	const { map } = await runBuild(config, { dev, entry, minify: !dev, platform: 'ios', sourceMap: true })

	return Schema.decodeUnknownSync(IndexedSourceMap)(JSON.parse(map)).sections.flatMap((section) => section.map.sources)
}

export const deviceOnlyModules = (modules: string[]): string[] =>
	modules.filter((modulePath) => DEVICE_ONLY.some((name) => modulePath.includes(name)))
