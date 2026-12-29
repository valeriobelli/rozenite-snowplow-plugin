import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as Entry from '../../react-native'
import { registerTypeScriptRequire } from '../test-support/require-typescript'

registerTypeScriptRequire()

const loadEntry = (nodeEnv: string): Promise<typeof Entry> => {
	vi.stubEnv('NODE_ENV', nodeEnv)
	vi.resetModules()

	return import('../../react-native')
}

const createConfig = () => ({ endpoint: 'https://collector.example.com', namespace: 'app', plugins: [] })

afterEach(() => {
	vi.unstubAllEnvs()
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
})

describe('in production', () => {
	it('returns the same config object', async () => {
		const { withSnowplowDevTools } = await loadEntry('production')
		const config = createConfig()

		expect(withSnowplowDevTools(config, { registries: [{ name: 'a', url: 'https://a.example.com' }] })).toBe(config)
	})

	it('makes the hook do nothing', async () => {
		const { useSnowplowDevTools } = await loadEntry('production')

		expect(() => useSnowplowDevTools()).not.toThrow()
	})
})

describe('in development', () => {
	it('adds one plugin to the config', async () => {
		const { withSnowplowDevTools } = await loadEntry('development')
		const config = createConfig()

		const result = withSnowplowDevTools(config)

		expect(result).not.toBe(config)
		expect(result.plugins).toHaveLength(config.plugins.length + 1)
	})

	it('turns itself off with a warning where TextDecoder is missing', async () => {
		vi.stubGlobal('TextDecoder', null)
		const warn = vi.fn<(message: string) => void>()
		vi.spyOn(console, 'warn').mockImplementation(warn)
		const { useSnowplowDevTools, withSnowplowDevTools } = await loadEntry('development')
		const config = createConfig()

		expect(withSnowplowDevTools(config)).toBe(config)
		expect(() => useSnowplowDevTools()).not.toThrow()
		expect(warn).toHaveBeenCalledWith(expect.stringContaining('TextDecoder'))
	})
})

describe('types', () => {
	it('rejects a registry with an API key', async () => {
		const { withSnowplowDevTools } = await loadEntry('production')

		// @ts-expect-error Registry keys are entered in the panel only, never in app code.
		withSnowplowDevTools({ endpoint: 'b', namespace: 'a' }, { registries: [{ key: 'c', name: 'a', url: 'b' }] })

		expect.assertions(0)
	})
})
