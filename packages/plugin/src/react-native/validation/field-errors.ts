import type { FieldError } from '../../shared/types'

import { valueAt } from './run-validator'
import type { RawError } from './run-validator'

interface Candidate extends FieldError {
	depth: number
}

// These only say that something below them failed; the error below is the useful one.
const CONTAINERS = new Set([
	'$ref',
	'additionalItems',
	'additionalProperties',
	'allOf',
	'items',
	'patternProperties',
	'properties',
])

const BRANCHES = new Set(['anyOf', 'oneOf'])

const RULES: Record<string, string> = {
	anyOf: 'must match at least one option',
	enum: 'not one of the allowed values',
	false: 'not allowed by the schema',
	maximum: 'above the maximum',
	maxItems: 'too many items',
	maxLength: 'too long',
	maxProperties: 'too many properties',
	minimum: 'below the minimum',
	minItems: 'too few items',
	minLength: 'too short',
	minProperties: 'too few properties',
	multipleOf: 'not a multiple of the allowed step',
	not: 'matches a schema it must not match',
	oneOf: 'must match exactly one option',
	pattern: 'does not match the pattern',
	uniqueItems: 'has duplicate items',
}

const REQUIRED = /^Instance does not have required property "(.*)"\.$/su

const DEPENDENCY = /^Instance has ".*" but does not have "(.*)"\.$/su

const QUOTED = /"([^"]*)"/gu

const escapeToken = (token: string) => token.replaceAll('~', '~0').replaceAll('/', '~1')

// The library writes locations as `#` plus a URI-encoded JSON pointer.
const pointerOf = (location: string) => decodeURIComponent(location.slice(1))

const segments = (location: string) => location.split('/').length

const missingProperty = (error: RawError): null | string =>
	REQUIRED.exec(error.error)?.[1] ?? DEPENDENCY.exec(error.error)?.[1] ?? null

const typeRule = (message: string) => {
	const expected = message.slice(message.indexOf('Expected'))

	return `expected ${[...expected.matchAll(QUOTED)].map(([, name]) => name).join(' or ')}`
}

const ruleOf = (error: RawError) => {
	if (error.keyword === 'type') {
		return typeRule(error.error)
	}

	if (error.keyword === 'format') {
		const [, format = ''] = [...error.error.matchAll(QUOTED)].at(-1) ?? []

		return `format ${format}`
	}

	return RULES[error.keyword] ?? error.keyword
}

const toCandidate = (error: RawError, data: unknown): Candidate | null => {
	const pointer = pointerOf(error.instanceLocation)

	const depth = segments(error.keywordLocation)

	if (error.keyword === 'required' || error.keyword === 'dependencies') {
		const missing = missingProperty(error)

		// A dependency on a schema only wraps the errors below it.
		if (missing === null) {
			return null
		}

		return { depth, path: `${pointer}/${escapeToken(missing)}`, received: undefined, rule: 'required' }
	}

	return { depth, path: pointer, received: valueAt(data, pointer), rule: ruleOf(error) }
}

// A `false` schema reports its instance location as its keyword location; the container error the library
// pushes right before it holds the real one, which the oneOf and anyOf filter needs.
const withFalseLocations = (errors: RawError[]): RawError[] =>
	errors.map((error, index) =>
		error.keyword === 'false' ? { ...error, keywordLocation: errors[index - 1]?.keywordLocation ?? '' } : error
	)

export const toFieldErrors = (rawErrors: RawError[], data: unknown): FieldError[] => {
	const errors = withFalseLocations(rawErrors)

	const branchPrefixes = errors
		.filter((error) => BRANCHES.has(error.keyword))
		.map((error) => `${error.keywordLocation}/`)

	const candidates = errors
		.filter((error) => !CONTAINERS.has(error.keyword))
		.filter((error) => !branchPrefixes.some((prefix) => error.keywordLocation.startsWith(prefix)))
		.flatMap((error) => toCandidate(error, data) ?? [])

	const paths = [...new Set(candidates.map((candidate) => candidate.path))]

	return paths.flatMap((path) => {
		const deepest = candidates
			.filter((candidate) => candidate.path === path)
			.reduce<Candidate | null>(
				(best, candidate) => (best === null || candidate.depth > best.depth ? candidate : best),
				null
			)

		return deepest === null ? [] : [{ path: deepest.path, received: deepest.received, rule: deepest.rule }]
	})
}
