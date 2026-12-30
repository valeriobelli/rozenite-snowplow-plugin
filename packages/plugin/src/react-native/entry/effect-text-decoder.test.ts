import { execFileSync } from 'node:child_process'

import { expect, it } from 'vitest'

const IMPORT_SCHEMA = "await import('effect/Schema')"

const runModule = (source: string) =>
	execFileSync(process.execPath, ['--input-type=module', '--eval', source], {
		cwd: import.meta.dirname,
		stdio: 'pipe',
	})

it('effect/Schema loads where a global TextDecoder exists', () => {
	expect(() => runModule(IMPORT_SCHEMA)).not.toThrow()
})

it('effect/Schema fails to load without a global TextDecoder, which is why the entry turns the plugin off', () => {
	expect(() => runModule(`delete globalThis.TextDecoder; ${IMPORT_SCHEMA}`)).toThrow(/TextDecoder is not defined/u)
})
