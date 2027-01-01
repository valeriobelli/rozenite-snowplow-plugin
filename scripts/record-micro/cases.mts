import { randomUUID } from 'node:crypto'

import * as Schema from 'effect/Schema'

const CONTEXTS = 'iglu:com.snowplowanalytics.snowplow/contexts/jsonschema/1-0-0'
const UNSTRUCT = 'iglu:com.snowplowanalytics.snowplow/unstruct_event/jsonschema/1-0-0'

const igluSchema = Schema.StructWithRest(
	Schema.Struct({
		self: Schema.Struct({ format: Schema.String, name: Schema.String, vendor: Schema.String, version: Schema.String }),
	}),
	[Schema.Record(Schema.String, Schema.Unknown)]
)

type IgluSchema = typeof igluSchema.Type

const fidelityCase = Schema.Struct({
	data: Schema.optionalKey(Schema.Unknown),
	id: Schema.String,
	rawEntity: Schema.optionalKey(Schema.Unknown),
	schema: igluSchema,
	supersededBy: Schema.optionalKey(igluSchema),
})

export type FidelityCase = typeof fidelityCase.Type

export const decodeCases = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Array(fidelityCase)))

const isContexts = Schema.is(Schema.Struct({ schema: Schema.Literal(CONTEXTS) }))

const selfPath = ({ self: { format, name, vendor, version } }: IgluSchema) => `${vendor}/${name}/${format}/${version}`

export const registryFiles = (cases: ReadonlyArray<FidelityCase>): ReadonlyMap<string, string> =>
	new Map(
		cases.flatMap((testCase) =>
			[testCase.schema, testCase.supersededBy]
				.filter((schema) => schema !== undefined)
				.map((schema) => [`/schemas/${selfPath(schema)}`, JSON.stringify(schema)] as const)
		)
	)

export const toPayload = (testCase: FidelityCase, now: number) => {
	const common = { aid: testCase.id, dtm: String(now), eid: randomUUID(), p: 'mob', tv: 'rozenite-fidelity-0' }

	if (testCase.rawEntity === undefined) {
		return {
			...common,
			e: 'ue',
			ue_pr: JSON.stringify({
				data: { data: testCase.data, schema: `iglu:${selfPath(testCase.schema)}` },
				schema: UNSTRUCT,
			}),
		}
	}

	const contexts = isContexts(testCase.rawEntity)
		? testCase.rawEntity
		: { data: [testCase.rawEntity], schema: CONTEXTS }

	return { ...common, co: JSON.stringify(contexts), e: 'se', se_ac: 'case', se_ca: 'fidelity' }
}
