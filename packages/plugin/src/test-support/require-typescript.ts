import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

export const registerTypeScriptRequire = () =>
	registerHooks({
		resolve: (specifier, context, nextResolve) => {
			const parent = context.parentURL

			if (!specifier.startsWith('.') || parent === undefined || !parent.endsWith('.ts')) {
				return nextResolve(specifier, context)
			}

			const candidate = new URL(`${specifier}.ts`, parent)

			return existsSync(fileURLToPath(candidate))
				? { shortCircuit: true, url: candidate.href }
				: nextResolve(specifier, context)
		},
	})
