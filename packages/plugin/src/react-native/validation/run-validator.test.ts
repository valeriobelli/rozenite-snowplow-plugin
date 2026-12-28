import { beforeEach, expect, it, vi } from 'vitest'

import { DRAFT4_METASCHEMA } from './draft4-metaschema'
import { runValidator } from './run-validator'

const schema = {
	$schema: 'http://iglucentral.com/schemas/com.snowplowanalytics.self-desc/schema/jsonschema/1-0-0#',
	additionalProperties: false,
	definitions: { text: { type: 'string' } },
	properties: { price: { type: 'number' }, title: { $ref: '#/definitions/text' } },
	type: 'object',
}

// A URL class that behaves like React Native 0.76's: reading `hash` throws.
beforeEach(() =>
	vi.stubGlobal(
		'URL',
		class {
			get hash() {
				throw new Error('not implemented')
			}
		}
	)
)

it('accepts valid data', () =>
	expect(runValidator(schema, { price: 1, title: 'a' })).toMatchObject({ kind: 'done', valid: true }))

it('reports every error', () =>
	expect(runValidator(schema, { price: '12', title: 3 })).toMatchObject({
		errors: expect.arrayContaining([
			expect.objectContaining({ instanceLocation: '#/price' }),
			expect.objectContaining({ instanceLocation: '#/title' }),
		]),
		kind: 'done',
	}))

it('validates a schema against the metaschema', () => {
	expect(runValidator(DRAFT4_METASCHEMA, schema)).toMatchObject({ valid: true })
	expect(runValidator(DRAFT4_METASCHEMA, { exclusiveMinimum: 0, minimum: 0 })).toMatchObject({ valid: false })
	expect(runValidator(DRAFT4_METASCHEMA, { pattern: '^[A-Z]+\\-[0-9]+$' })).toMatchObject({ valid: true })
})

it('refuses a remote $ref', () =>
	expect(runValidator({ $ref: 'http://a.b/c' }, {})).toMatchObject({ kind: 'unsupported' }))

it('refuses a $ref in a schema with a nested id', () =>
	expect(
		runValidator({ $ref: '#/definitions/a', definitions: { a: { id: '#x', type: 'string' } } }, 'a')
	).toMatchObject({
		kind: 'unsupported',
	}))

it('reports an uncompilable pattern as unsupported', () =>
	expect(runValidator({ pattern: '\\-', type: 'string' }, 'a')).toMatchObject({ kind: 'unsupported' }))
