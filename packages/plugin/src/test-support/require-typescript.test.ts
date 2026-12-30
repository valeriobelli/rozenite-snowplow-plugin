import { createRequire } from 'node:module'

import { expect, it, onTestFinished } from 'vitest'

import { registerTypeScriptRequire } from './require-typescript'

const requireFromHere = createRequire(import.meta.url)

const EXTENSIONLESS_TYPESCRIPT_MODULE = '../shared/constants'

it("needs a hook, because Node's require does not add .ts to an extensionless relative path", () =>
	expect(() => {
		requireFromHere(EXTENSIONLESS_TYPESCRIPT_MODULE)
	}).toThrow(/Cannot find module/u))

it('resolves an extensionless relative require to its .ts file', () => {
	const hooks = registerTypeScriptRequire()

	onTestFinished(() => hooks.deregister())

	expect(requireFromHere(EXTENSIONLESS_TYPESCRIPT_MODULE)).toMatchObject({ PLUGIN_ID: 'rozenite-snowplow-plugin' })
})
