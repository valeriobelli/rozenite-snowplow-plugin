import type { FieldError } from '../../shared/types'

import { escapeToken } from './json-pointer'
import { valueAt } from './run-validator'
import type { RawError } from './run-validator'

interface Candidate extends FieldError {
	depth: number
}

const WRAPPER_KEYWORDS = new Set([
	'$ref',
	'additionalItems',
	'additionalProperties',
	'allOf',
	'items',
	'patternProperties',
	'properties',
])

const BRANCHES = new Set(['anyOf', 'oneOf'])

const CONTAINER_RULES: Record<string, string> = {
	additionalItems: 'not allowed by the schema',
	additionalProperties: 'not allowed by the schema',
}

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

const DEPENDANT_SCHEMA = /^Instance has ".*" but does not match dependant schema\.$/su

const QUOTED = /"([^"]*)"/gu

const pointerFromLocation = (location: string) => decodeURIComponent(location.slice(1))

const segments = (location: string) => location.split('/').length

const isSchemaDependency = (error: RawError) => error.keyword === 'dependencies' && DEPENDANT_SCHEMA.test(error.error)

const wrapsErrorsBelow = (error: RawError) => WRAPPER_KEYWORDS.has(error.keyword) || isSchemaDependency(error)

const missingProperty = (error: RawError): null | string =>
	REQUIRED.exec(error.error)?.[1] ?? DEPENDENCY.exec(error.error)?.[1] ?? null

const typeRule = (message: string) => {
	const expected = message.slice(message.indexOf('Expected'))

	return `expected ${[...expected.matchAll(QUOTED)].map(([, name]) => name).join(' or ')}`
}

const isExclusive = (message: string) => message.includes('or equal to')

const formatRule = (message: string) => {
	const [, format = ''] = [...message.matchAll(QUOTED)].at(-1) ?? []

	return `format ${format}`
}

const EXCLUSIVE_LIMIT_RULES: Partial<Record<string, string>> = {
	maximum: 'at or above the maximum',
	minimum: 'at or below the minimum',
}

const exclusiveLimitRule = (error: RawError) =>
	isExclusive(error.error) ? EXCLUSIVE_LIMIT_RULES[error.keyword] : undefined

const ruleOf = (error: RawError) => {
	if (error.keyword === 'type') {
		return typeRule(error.error)
	}

	if (error.keyword === 'format') {
		return formatRule(error.error)
	}

	if (wrapsErrorsBelow(error)) {
		return CONTAINER_RULES[error.keyword] ?? 'does not match the schema'
	}

	return exclusiveLimitRule(error) ?? RULES[error.keyword] ?? error.keyword
}

const toCandidate = (error: RawError, data: unknown): Candidate => {
	const pointer = pointerFromLocation(error.instanceLocation)

	const depth = segments(error.keywordLocation)

	const isRequired = !wrapsErrorsBelow(error) && (error.keyword === 'required' || error.keyword === 'dependencies')

	const missing = isRequired ? missingProperty(error) : null

	if (missing !== null) {
		return { depth, path: `${pointer}/${escapeToken(missing)}`, received: undefined, rule: 'required' }
	}

	return { depth, path: pointer, received: valueAt(data, pointer), rule: isRequired ? 'required' : ruleOf(error) }
}

const withFalseSchemaKeywordLocations = (errors: RawError[]): RawError[] =>
	errors.map((error, index) =>
		error.keyword === 'false' ? { ...error, keywordLocation: errors[index - 1]?.keywordLocation ?? '' } : error
	)

const deepestPerPath = (candidates: Candidate[]): FieldError[] => {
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

export const toFieldErrors = (rawErrors: RawError[], data: unknown): FieldError[] => {
	const errors = withFalseSchemaKeywordLocations(rawErrors)

	const branchPrefixes = errors
		.filter((error) => BRANCHES.has(error.keyword))
		.map((error) => `${error.keywordLocation}/`)

	const outsideBranches = errors.filter(
		(error) => !branchPrefixes.some((prefix) => error.keywordLocation.startsWith(prefix))
	)

	const leaves = outsideBranches.filter((error) => !wrapsErrorsBelow(error))

	const kept = leaves.length > 0 ? leaves : outsideBranches

	return deepestPerPath(kept.map((error) => toCandidate(error, data)))
}
