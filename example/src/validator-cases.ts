import { DRAFT4_METASCHEMA } from '../../packages/plugin/src/react-native/validation/draft4-metaschema'
import { runValidator } from '../../packages/plugin/src/react-native/validation/run-validator'
import type { RunResult } from '../../packages/plugin/src/react-native/validation/run-validator'

interface ValidatorCase {
	name: string
	passes: () => boolean
}

const schema = {
	$schema: 'http://iglucentral.com/schemas/com.snowplowanalytics.self-desc/schema/jsonschema/1-0-0#',
	additionalProperties: false,
	definitions: { text: { type: 'string' } },
	properties: { price: { type: 'number' }, title: { $ref: '#/definitions/text' } },
	type: 'object',
}

const isDone = (result: RunResult, valid: boolean) => result.kind === 'done' && result.valid === valid

const hasErrorsAt = (result: RunResult, locations: string[]) =>
	result.kind === 'done' &&
	locations.every((location) => result.errors.some((error) => error.instanceLocation === location))

// The same six cases as run-validator.test.ts, run against React Native's own URL class instead of a stub.
export const VALIDATOR_CASES: ValidatorCase[] = [
	{ name: 'accepts valid data', passes: () => isDone(runValidator(schema, { price: 1, title: 'a' }), true) },
	{
		name: 'reports every error',
		passes: () => hasErrorsAt(runValidator(schema, { price: '12', title: 3 }), ['#/price', '#/title']),
	},
	{
		name: 'validates a schema against the metaschema',
		passes: () =>
			isDone(runValidator(DRAFT4_METASCHEMA, schema), true) &&
			isDone(runValidator(DRAFT4_METASCHEMA, { exclusiveMinimum: 0, minimum: 0 }), false) &&
			isDone(runValidator(DRAFT4_METASCHEMA, { pattern: '^[A-Z]+\\-[0-9]+$' }), true),
	},
	{
		name: 'refuses a remote $ref',
		passes: () => runValidator({ $ref: 'http://a.b/c' }, {}).kind === 'unsupported',
	},
	{
		name: 'refuses a $ref in a schema with a nested id',
		passes: () =>
			runValidator({ $ref: '#/definitions/a', definitions: { a: { id: '#x', type: 'string' } } }, 'a').kind ===
			'unsupported',
	},
	{
		name: 'reports an uncompilable pattern as unsupported',
		passes: () => runValidator({ pattern: '\\-', type: 'string' }, 'a').kind === 'unsupported',
	},
]
