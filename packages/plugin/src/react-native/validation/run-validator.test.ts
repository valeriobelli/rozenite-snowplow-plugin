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

class ReactNative076Url {
	get hash(): string {
		throw new Error('URL.hash is not implemented')
	}
}

beforeEach(() => vi.stubGlobal('URL', ReactNative076Url))

it('resolves a local $ref without the URL class, whose getters throw on React Native 0.76', () =>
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

it('refuses a $ref in a schema with a nested id, which changes the base the $ref resolves against', () =>
	expect(
		runValidator({ $ref: '#/definitions/a', definitions: { a: { id: '#x', type: 'string' } } }, 'a')
	).toMatchObject({
		kind: 'unsupported',
	}))

it('reports a pattern the library cannot compile with the u flag as unsupported', () =>
	expect(runValidator({ pattern: '\\-', type: 'string' }, 'a')).toMatchObject({ kind: 'unsupported' }))

it('reports a $ref whose target is missing as unresolved', () =>
	expect(runValidator({ $ref: '#/definitions/missing' }, 1)).toMatchObject({
		kind: 'unsupported',
		reason: expect.stringContaining('Unresolved $ref'),
	}))

it('resolves a $ref under a later-draft keyword, which the library evaluates under draft 4 too', () =>
	expect(
		runValidator({ contains: { $ref: '#/definitions/a' }, definitions: { a: { type: 'number' } } }, ['x'])
	).toMatchObject({ kind: 'done', valid: false }))

it('treats a $ref inside enum values as data, not a reference', () =>
	expect(runValidator({ enum: [{ $ref: 'http://a.b/c' }] }, { $ref: 'http://a.b/c' })).toMatchObject({
		kind: 'done',
		valid: true,
	}))

it('checks new data against a schema it has checked before', () => {
	const withRef = { definitions: { text: { type: 'string' } }, properties: { title: { $ref: '#/definitions/text' } } }

	expect(runValidator(withRef, { title: 'a' })).toMatchObject({ kind: 'done', valid: true })
	expect(runValidator(withRef, { title: 1 })).toMatchObject({ kind: 'done', valid: false })
})
