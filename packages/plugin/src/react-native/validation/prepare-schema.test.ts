import { expect, it } from 'vitest'

import { prepareSchema } from './prepare-schema'
import type { Prepared } from './prepare-schema'

const IGLU = 'http://iglucentral.com/schemas/com.snowplowanalytics.self-desc/schema/jsonschema/1-0-0#'

const ready = (prepared: Prepared) => {
	if (prepared.kind !== 'ready') {
		throw new Error(`expected ready, got ${prepared.kind}`)
	}

	return prepared
}

it('rejects a schema that breaks the draft-4 metaschema', () =>
	expect(prepareSchema({ exclusiveMinimum: 0, minimum: 0 })).toEqual({
		kind: 'invalid-schema',
		reason: 'the schema itself is invalid',
	}))

it('refuses another dialect', () =>
	expect(prepareSchema({ $schema: 'http://json-schema.org/draft-07/schema#', type: 'object' })).toEqual({
		kind: 'unverifiable',
		reason: 'unsupported dialect',
	}))

it('accepts a schema without a dialect', () => expect(prepareSchema({}).kind).toBe('ready'))

it.each([
	IGLU,
	'https://iglucentral.com/x',
	'http://json-schema.org/draft-04/schema',
	'http://json-schema.org/draft-04/schema#',
])('accepts the dialect %s', ($schema) => expect(prepareSchema({ $schema }).kind).toBe('ready'))

it('removes newer keywords and lists them', () => {
	const prepared = ready(
		prepareSchema({ $schema: IGLU, properties: { value: { const: 'a', type: 'string' } }, type: 'object' })
	)

	expect(prepared.ignoredKeywords).toEqual(['const'])
	expect(prepared.schema).toEqual({ $schema: IGLU, properties: { value: { type: 'string' } }, type: 'object' })
})

it('keeps properties called const, if, format and $ref', () => {
	const properties = {
		$ref: { type: 'string' },
		const: { type: 'number' },
		format: { type: 'string' },
		if: { type: 'boolean' },
	}

	const prepared = ready(prepareSchema({ properties, required: ['const', '$ref'], type: 'object' }))

	expect(prepared.schema).toEqual({ properties, required: ['const', '$ref'], type: 'object' })
	expect(prepared.ignoredKeywords).toEqual([])
	expect(prepared.unchecked).toEqual([])
	expect(prepared.blocked).toBeNull()
})

it('keeps enum and default values untouched', () => {
	const schema = { properties: { a: { default: { if: 1 }, enum: [{ const: 1 }] } } }

	expect(ready(prepareSchema(schema)).schema).toEqual(schema)
})

it('keeps $defs as a $ref target', () => {
	const schema = { $defs: { price: { minimum: 0, type: 'number' } }, properties: { price: { $ref: '#/$defs/price' } } }

	expect(ready(prepareSchema(schema)).schema).toEqual(schema)
})

it('removes unchecked formats and uncompilable patterns', () => {
	const prepared = ready(
		prepareSchema({
			properties: {
				sku: { pattern: '^[A-Z]+\\-[0-9]+$', type: 'string' },
				tel: { format: 'phone', type: 'string' },
				url: { format: 'url', type: 'string' },
			},
			type: 'object',
		})
	)

	expect(prepared.unchecked).toEqual(['format phone at /properties/tel', 'pattern at /properties/sku'])

	expect(prepared.schema).toEqual({
		properties: { sku: { type: 'string' }, tel: { type: 'string' }, url: { type: 'string' } },
		type: 'object',
	})

	expect(prepared.blocked).toBeNull()
})

it('removes format regex', () => {
	const prepared = ready(prepareSchema({ properties: { re: { format: 'regex', type: 'string' } }, type: 'object' }))

	expect(prepared.unchecked).toContain('format regex at /properties/re')
	expect(prepared.schema).toEqual({ properties: { re: { type: 'string' } }, type: 'object' })
})

it('never mutates the schema it is given', () => {
	const schema = { properties: { tel: { const: 'a', format: 'phone' } } }
	const copy = structuredClone(schema)

	prepareSchema(schema)

	expect(schema).toEqual(copy)
})

const phone = { format: 'phone', type: 'string' }

it.each([
	['not', phone],
	['oneOf', [phone, { type: 'number' }]],
	['anyOf', [phone, { type: 'number' }]],
])('blocks the part when one is under %s', (keyword, value) =>
	expect(ready(prepareSchema({ properties: { tel: { [keyword]: value } } })).blocked).toEqual(expect.any(String))
)

it('blocks the part for an uncompilable patternProperties key', () =>
	expect(ready(prepareSchema({ patternProperties: { '^\\-x$': { type: 'string' } } })).blocked).toEqual(
		expect.any(String)
	))

it('blocks the part when the schema also uses $ref', () =>
	expect(
		ready(
			prepareSchema({
				definitions: { text: { type: 'string' } },
				properties: { tel: { format: 'phone', type: 'string' }, title: { $ref: '#/definitions/text' } },
			})
		).blocked
	).toEqual(expect.any(String)))

it('does not block the part for a property called $ref', () =>
	expect(
		ready(prepareSchema({ properties: { $ref: { type: 'string' }, tel: { format: 'phone', type: 'string' } } })).blocked
	).toBeNull())

it('builds an email check only when the schema uses format email', () => {
	expect(ready(prepareSchema({ properties: { a: { type: 'string' } } })).emailCheck).toBeNull()
	expect(ready(prepareSchema({ properties: { a: { format: 'email' } } })).emailCheck).not.toBeNull()
})

it('prepares a schema object once, and a copy of it again', () => {
	const schema = { properties: { a: { type: 'string' } } }
	const prepared = prepareSchema(schema)

	expect(prepareSchema(schema)).toBe(prepared)
	expect(prepareSchema({ ...schema })).not.toBe(prepared)
})
