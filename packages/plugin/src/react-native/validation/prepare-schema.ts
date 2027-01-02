import { DRAFT4_METASCHEMA } from './draft4-metaschema'
import { runValidator } from './run-validator'
import type { JsonObject } from './run-validator'
import { walkSchema } from './schema-walk'

export type Prepared =
	| {
			blocked: null | string
			emailCheck: JsonObject | null
			ignoredKeywords: string[]
			kind: 'ready'
			schema: JsonObject
			unchecked: string[]
	  }
	| { kind: 'invalid-schema'; reason: 'the schema itself is invalid' }
	| { kind: 'unverifiable'; reason: string }

const DRAFT4 = 'http://json-schema.org/draft-04/schema'

const isSupportedDialect = (dialect: unknown) =>
	dialect === undefined ||
	dialect === DRAFT4 ||
	dialect === `${DRAFT4}#` ||
	(typeof dialect === 'string' &&
		(dialect.startsWith('http://iglucentral.com/') || dialect.startsWith('https://iglucentral.com/')))

const unverifiable = (reason: string): Prepared => ({ kind: 'unverifiable', reason })

const sorted = (items: string[]) => [...new Set(items)].sort()

const prepare = (schema: JsonObject): Prepared => {
	const meta = runValidator(DRAFT4_METASCHEMA, schema)

	if (meta.kind === 'unsupported') {
		return unverifiable(meta.reason)
	}

	if (!meta.valid) {
		return { kind: 'invalid-schema', reason: 'the schema itself is invalid' }
	}

	if (!isSupportedDialect(schema.$schema)) {
		return unverifiable('unsupported dialect')
	}

	const walked = walkSchema(schema)

	const unchecked = sorted(walked.unchecked)

	const uncheckedReachableByRef =
		walked.hasRef && unchecked.length > 0 ? `${unchecked.join(', ')}, in a schema that uses $ref` : null

	return {
		blocked: walked.blocked[0] ?? uncheckedReachableByRef,
		emailCheck: walked.hasEmail ? walked.email : null,
		ignoredKeywords: sorted(walked.ignored),
		kind: 'ready',
		schema: walked.schema,
		unchecked,
	}
}

const preparedBySchema = new WeakMap<JsonObject, Prepared>()

const prepareWithoutThrowing = (schema: JsonObject): Prepared => {
	try {
		return prepare(schema)
	} catch (error) {
		return unverifiable(error instanceof Error ? error.message : String(error))
	}
}

export const prepareSchema = (schema: JsonObject): Prepared => {
	const known = preparedBySchema.get(schema)

	if (known !== undefined) {
		return known
	}

	const prepared = prepareWithoutThrowing(schema)

	preparedBySchema.set(schema, prepared)

	return prepared
}
