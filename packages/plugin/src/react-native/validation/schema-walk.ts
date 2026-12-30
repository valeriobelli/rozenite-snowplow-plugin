import { escapeToken } from './json-pointer'
import { isJsonObject } from './run-validator'
import type { JsonObject } from './run-validator'

interface Findings {
	blocked: string[]
	hasEmail: boolean
	hasRef: boolean
	ignored: string[]
	unchecked: string[]
}

export interface Walked extends Findings {
	email: JsonObject
	schema: JsonObject
}

interface Piece extends Findings {
	email: unknown
	keep: boolean
	schema: unknown
}

const IGNORED_KEYWORDS = new Set([
	'$dynamicRef',
	'$recursiveRef',
	'const',
	'contains',
	'dependentRequired',
	'dependentSchemas',
	'else',
	'if',
	'maxContains',
	'minContains',
	'prefixItems',
	'propertyNames',
	'then',
	'unevaluatedItems',
	'unevaluatedProperties',
])

const UNCHECKED_FORMATS = new Set([
	'alpha',
	'alphanumeric',
	'color',
	'duration',
	'idn-email',
	'idn-hostname',
	'ip-address',
	'ipv4',
	'iri',
	'iri-reference',
	'phone',
	'regex',
	'style',
	'utc-millisec',
])

const DROPPED_FORMATS = new Set(['json-pointer-uri-fragment', 'url'])

const EMAIL_ENDINGS = [
	'ae',
	'app',
	'at',
	'be',
	'biz',
	'ch',
	'co',
	'com',
	'de',
	'dev',
	'edu',
	'es',
	'eu',
	'fr',
	'gov',
	'gr',
	'info',
	'io',
	'it',
	'net',
	'nl',
	'org',
	'pl',
	'pt',
	'ro',
	'sa',
	'tr',
	'uk',
	'us',
]

const LOWERCASE_EMAIL_ENDING_PATTERN = `\\.(?:${EMAIL_ENDINGS.join('|')})$`

const SINGLE_POSITIONS = new Set(['additionalItems', 'additionalProperties', 'items', 'not'])

const ARRAY_POSITIONS = new Set(['allOf', 'anyOf', 'items', 'oneOf'])

const MAP_POSITIONS = new Set(['$defs', 'definitions', 'dependencies', 'patternProperties', 'properties'])

const UNSAFE_TO_PRUNE_UNDER = new Set(['anyOf', 'not', 'oneOf'])

const NONE: Findings = { blocked: [], hasEmail: false, hasRef: false, ignored: [], unchecked: [] }

const merge = (all: Findings[]): Findings => ({
	blocked: all.flatMap((findings) => findings.blocked),
	hasEmail: all.some((findings) => findings.hasEmail),
	hasRef: all.some((findings) => findings.hasRef),
	ignored: all.flatMap((findings) => findings.ignored),
	unchecked: all.flatMap((findings) => findings.unchecked),
})

const compilesWithUFlag = (source: string): boolean => {
	try {
		return Boolean(new RegExp(source, 'u'))
	} catch {
		return false
	}
}

const place = (at: string) => (at === '' ? 'the root' : at)

const kept = (value: unknown, findings: Findings = NONE): Piece => ({
	...findings,
	email: value,
	keep: true,
	schema: value,
})

const removed = (findings: Partial<Findings>): Piece => ({
	...NONE,
	...findings,
	email: undefined,
	keep: false,
	schema: undefined,
})

const uncheckedPiece = (finding: string, guard: null | string): Piece =>
	removed({ blocked: guard === null ? [] : [`${finding}, which is under ${guard}`], unchecked: [finding] })

const fromWalked = ({ email, schema, ...findings }: Walked): Piece => ({ ...findings, email, keep: true, schema })

const fromChildren = (children: Piece[], rebuild: (values: unknown[]) => unknown): Piece => ({
	...merge(children),
	email: rebuild(children.map((child) => child.email)),
	keep: true,
	schema: rebuild(children.map((child) => child.schema)),
})

const formatPiece = (format: unknown, at: string, guard: null | string): Piece => {
	if (typeof format !== 'string') {
		return kept(format)
	}

	if (DROPPED_FORMATS.has(format)) {
		return removed({})
	}

	if (UNCHECKED_FORMATS.has(format)) {
		return uncheckedPiece(`format ${format} at ${place(at)}`, guard)
	}

	return kept(format, { ...NONE, hasEmail: format === 'email' })
}

const mapPiece = (key: string, map: JsonObject, at: string, guard: null | string): Piece => {
	const entries = Object.entries(map)

	const badKeys = key === 'patternProperties' ? entries.filter(([pattern]) => !compilesWithUFlag(pattern)) : []

	const children = entries.map(([name, child]) =>
		isJsonObject(child) ? fromWalked(walkSchema(child, `${at}/${key}/${escapeToken(name)}`, guard)) : kept(child)
	)

	const blocked = badKeys.map(
		([pattern]) =>
			`the patternProperties key "${pattern}" at ${place(at)}, which JavaScript cannot compile with the u flag`
	)

	const piece = fromChildren(children, (values) =>
		Object.fromEntries(entries.map(([name], index) => [name, values[index]]))
	)

	return { ...piece, blocked: [...blocked, ...piece.blocked] }
}

const isUncompilablePattern = (key: string, value: unknown) =>
	key === 'pattern' && typeof value === 'string' && !compilesWithUFlag(value)

const keywordPiece = (key: string, value: unknown, at: string, guard: null | string): Piece | undefined => {
	if (IGNORED_KEYWORDS.has(key)) {
		return removed({ ignored: [key] })
	}

	if (key === 'format') {
		return formatPiece(value, at, guard)
	}

	if (isUncompilablePattern(key, value)) {
		return uncheckedPiece(`pattern at ${place(at)}`, guard)
	}

	return key === '$ref' ? kept(value, { ...NONE, hasRef: typeof value === 'string' }) : undefined
}

const arrayPiece = (items: unknown[], here: string, guard: null | string): Piece => {
	const children = items.map((child, index) =>
		isJsonObject(child) ? fromWalked(walkSchema(child, `${here}/${index}`, guard)) : kept(child)
	)

	return fromChildren(children, (values) => values)
}

const positionPiece = (key: string, value: unknown, at: string, guard: null | string): Piece | undefined => {
	const here = `${at}/${key}`

	const childGuard = UNSAFE_TO_PRUNE_UNDER.has(key) ? key : guard

	if (SINGLE_POSITIONS.has(key) && isJsonObject(value)) {
		return fromWalked(walkSchema(value, here, childGuard))
	}

	if (ARRAY_POSITIONS.has(key) && Array.isArray(value)) {
		return arrayPiece(value, here, childGuard)
	}

	return MAP_POSITIONS.has(key) && isJsonObject(value) ? mapPiece(key, value, at, guard) : undefined
}

const childPiece = (key: string, value: unknown, at: string, guard: null | string): Piece =>
	keywordPiece(key, value, at, guard) ?? positionPiece(key, value, at, guard) ?? kept(value)

const withEmailPattern = (node: JsonObject): JsonObject => {
	const allOf: unknown[] = Array.isArray(node.allOf) ? node.allOf : []

	return { ...node, allOf: [...allOf, { pattern: LOWERCASE_EMAIL_ENDING_PATTERN }] }
}

export const walkSchema = (node: JsonObject, at = '', guard: null | string = null): Walked => {
	const pieces = Object.entries(node).map(([key, value]) => [key, childPiece(key, value, at, guard)] as const)

	const keptPieces = pieces.filter(([, piece]) => piece.keep)

	const email = Object.fromEntries(keptPieces.map(([key, piece]) => [key, piece.email]))

	return {
		...merge(pieces.map(([, piece]) => piece)),
		email: node.format === 'email' ? withEmailPattern(email) : email,
		schema: Object.fromEntries(keptPieces.map(([key, piece]) => [key, piece.schema])),
	}
}
