import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

// The entry loads device code with require, which Vitest hands to Node. Node strips types itself but does not add
// the .ts extension that our imports leave out, so this hook adds it.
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
