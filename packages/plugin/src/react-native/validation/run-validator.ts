import { validate } from '@cfworker/json-schema'
import type { OutputUnit } from '@cfworker/json-schema'

import { unescapeToken } from './json-pointer'

export type JsonObject = Record<string, unknown>

export interface RawError {
	error: string
	instanceLocation: string
	keyword: string
	keywordLocation: string
}

export type RunResult = { errors: RawError[]; kind: 'done'; valid: boolean } | { kind: 'unsupported'; reason: string }

type Unsupported = Extract<RunResult, { kind: 'unsupported' }>

type Scan = { kind: 'scanned'; refTable: Record<string, boolean | JsonObject> } | Unsupported

interface SchemaNode {
	nested: boolean
	schema: JsonObject
}

const SUBSCHEMA_KEYWORDS = [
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
	...SUBSCHEMA_KEYWORDS.map((keyword) => schema[keyword]),
	...SCHEMA_ARRAY_KEYWORDS.flatMap((keyword) => asArray(schema[keyword])),
	...SCHEMA_MAP_KEYWORDS.flatMap((keyword) => {
		const value = schema[keyword]

		return isJsonObject(value) ? Object.values(value) : []
	}),
]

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

const localRefTable = (root: JsonObject, refs: string[]): Record<string, boolean | JsonObject> =>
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

const unsupported = (reason: string): Unsupported => ({ kind: 'unsupported', reason })

const scan = (schema: JsonObject): Scan => {
	const nodes = schemaNodes(schema, false)
	const refs = nodes.flatMap((node) => (typeof node.schema.$ref === 'string' ? [node.schema.$ref] : []))
	const remoteRef = refs.find((ref) => !ref.startsWith('#'))

	if (remoteRef !== undefined) {
		return unsupported(`The $ref "${remoteRef}" points outside the schema.`)
	}

	const hasNestedId = nodes.some(
		(node) => node.nested && (typeof node.schema.id === 'string' || typeof node.schema.$id === 'string')
	)

	if (refs.length > 0 && hasNestedId) {
		return unsupported('The schema uses $ref together with a nested id.')
	}

	return { kind: 'scanned', refTable: localRefTable(schema, refs) }
}

const scanBySchema = new WeakMap<JsonObject, Scan>()

const scanOnce = (schema: JsonObject): Scan => {
	const known = scanBySchema.get(schema)

	if (known !== undefined) {
		return known
	}

	const scanned = scan(schema)

	scanBySchema.set(schema, scanned)

	return scanned
}

export const runValidator = (schema: JsonObject, data: unknown): RunResult => {
	const scanned = scanOnce(schema)

	if (scanned.kind === 'unsupported') {
		return scanned
	}

	try {
		const result = validate(data, schema, '4', scanned.refTable, false)

		return { errors: result.errors.map(toRawError), kind: 'done', valid: result.valid }
	} catch (error) {
		return unsupported(error instanceof Error ? error.message : String(error))
	}
}
