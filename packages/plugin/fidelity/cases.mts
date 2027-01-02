import * as Schema from 'effect/Schema'

import casesJson from './cases.json' with { type: 'json' }

const CONTEXTS = 'iglu:com.snowplowanalytics.snowplow/contexts/jsonschema/1-0-0'
const UNSTRUCT = 'iglu:com.snowplowanalytics.snowplow/unstruct_event/jsonschema/1-0-0'

const igluSchema = Schema.StructWithRest(
	Schema.Struct({
		self: Schema.Struct({ format: Schema.String, name: Schema.String, vendor: Schema.String, version: Schema.String }),
	}),
	[Schema.Record(Schema.String, Schema.Unknown)]
)

export type IgluSchema = typeof igluSchema.Type

const fidelityCase = Schema.Struct({
	data: Schema.optionalKey(Schema.Unknown),
	expected: Schema.Literals(['invalid', 'not-found', 'unverifiable', 'valid']),
	id: Schema.String,
	rawEntity: Schema.optionalKey(Schema.Unknown),
	schema: igluSchema,
	supersededBy: Schema.optionalKey(igluSchema),
})

export type FidelityCase = typeof fidelityCase.Type

export const fidelityCases = Schema.decodeUnknownSync(Schema.Array(fidelityCase))(casesJson)

const isContexts = Schema.is(Schema.Struct({ schema: Schema.Literal(CONTEXTS) }))

export const selfPath = ({ self: { format, name, vendor, version } }: IgluSchema) =>
	`${vendor}/${name}/${format}/${version}`

export const selfUri = (schema: IgluSchema) => `iglu:${selfPath(schema)}`

export const eventFields = ({ data, rawEntity, schema }: FidelityCase) => {
	if (rawEntity === undefined) {
		return { e: 'ue', ue_pr: JSON.stringify({ data: { data, schema: selfUri(schema) }, schema: UNSTRUCT }) }
	}

	const contexts = isContexts(rawEntity) ? rawEntity : { data: [rawEntity], schema: CONTEXTS }

	return { co: JSON.stringify(contexts), e: 'se', se_ac: 'case', se_ca: 'fidelity' }
}
