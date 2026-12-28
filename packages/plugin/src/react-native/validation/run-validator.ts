import { validate } from '@cfworker/json-schema'
import type { OutputUnit } from '@cfworker/json-schema'

export type JsonObject = Record<string, unknown>

export interface RawError {
	error: string
	instanceLocation: string
	keyword: string
	keywordLocation: string
}

export type RunResult = { errors: RawError[]; kind: 'done'; valid: boolean } | { kind: 'unsupported'; reason: string }

interface SchemaNode {
	nested: boolean
	schema: JsonObject
}

// Every keyword the library evaluates as a subschema, whatever the draft, plus the containers `$ref` points into.
const SCHEMA_KEYWORDS = [
	'additionalItems',
	'additionalProperties',
	'contains',
	'else',
	'if',
	'items',
	'not',
	'propertyNames',
	'then',
	'unevaluatedItems',
	'unevaluatedProperties',
]

const SCHEMA_ARRAY_KEYWORDS = ['allOf', 'anyOf', 'items', 'oneOf', 'prefixItems']

const SCHEMA_MAP_KEYWORDS = [
	'$defs',
	'definitions',
	'dependencies',
	'dependentSchemas',
	'patternProperties',
	'properties',
]

const ARRAY_INDEX = /^(?:0|[1-9]\d*)$/u

export const isJsonObject = (value: unknown): value is JsonObject =>
	typeof value === 'object' && value !== null && !Array.isArray(value)

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

const childSchemas = (schema: JsonObject): unknown[] => [
	...SCHEMA_KEYWORDS.map((keyword) => schema[keyword]),
	...SCHEMA_ARRAY_KEYWORDS.flatMap((keyword) => asArray(schema[keyword])),
	...SCHEMA_MAP_KEYWORDS.flatMap((keyword) => {
		const value = schema[keyword]

		return isJsonObject(value) ? Object.values(value) : []
	}),
]

// Walks schema positions only, so a property named `$ref` or `id` is data, not a keyword.
const schemaNodes = (schema: JsonObject, nested: boolean): SchemaNode[] => [
	{ nested, schema },
	...childSchemas(schema)
		.filter(isJsonObject)
		.flatMap((child) => schemaNodes(child, true)),
]

const childAt = (node: unknown, token: string): unknown => {
	if (Array.isArray(node)) {
		const items: unknown[] = node

		return ARRAY_INDEX.test(token) ? items[Number(token)] : undefined
	}

	return isJsonObject(node) && Object.hasOwn(node, token) ? node[token] : undefined
}

const unescapeToken = (token: string) => token.replaceAll('~1', '/').replaceAll('~0', '~')

export const valueAt = (root: unknown, pointer: string): unknown =>
	pointer
		.split('/')
		.slice(1)
		.map(unescapeToken)
		.reduce<unknown>((node, token) => childAt(node, token), root)

const resolvePointer = (root: JsonObject, ref: string): unknown => {
	const pointer = decodeURIComponent(ref.slice(1))

	if (pointer !== '' && !pointer.startsWith('/')) {
		return undefined
	}

	return valueAt(root, pointer)
}

// The library's own table comes from dereference(), which resolves every reference through the global URL,
// and React Native's URL throws on property reads. A target that does not resolve is left out, so the
// library reports it as an unresolved $ref.
const refTable = (root: JsonObject, refs: string[]): Record<string, boolean | JsonObject> =>
	Object.fromEntries(
		refs.flatMap((ref) => {
			const target = resolvePointer(root, ref)

			return isJsonObject(target) || typeof target === 'boolean' ? [[ref, target] as const] : []
		})
	)

const toRawError = ({ error, instanceLocation, keyword, keywordLocation }: OutputUnit): RawError => ({
	error,
	instanceLocation,
	keyword,
	keywordLocation,
})

const unsupported = (reason: string): RunResult => ({ kind: 'unsupported', reason })

export const runValidator = (schema: JsonObject, data: unknown): RunResult => {
	const nodes = schemaNodes(schema, false)
	const refs = nodes.flatMap((node) => (typeof node.schema.$ref === 'string' ? [node.schema.$ref] : []))
	const remoteRef = refs.find((ref) => !ref.startsWith('#'))

	if (remoteRef !== undefined) {
		return unsupported(`The $ref "${remoteRef}" points outside the schema.`)
	}

	// A nested id changes the base that a $ref resolves against, which a table of local pointers cannot follow.
	const hasNestedId = nodes.some(
		(node) => node.nested && (typeof node.schema.id === 'string' || typeof node.schema.$id === 'string')
	)

	if (refs.length > 0 && hasNestedId) {
		return unsupported('The schema uses $ref together with a nested id.')
	}

	try {
		const result = validate(data, schema, '4', refTable(schema, refs), false)

		return { errors: result.errors.map(toRawError), kind: 'done', valid: result.valid }
	} catch (error) {
		return unsupported(error instanceof Error ? error.message : String(error))
	}
}
