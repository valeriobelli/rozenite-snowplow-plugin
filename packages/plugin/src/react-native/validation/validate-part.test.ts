import { describe, expect, it } from 'vitest'

import cases from '../../../fidelity/cases.json'
import microResults from '../../../fidelity/micro-results.json'

import { prepareSchema } from './prepare-schema'
import type { JsonObject } from './run-validator'
import { validateData } from './validate-part'

const check = (schema: JsonObject, data: unknown) => validateData(prepareSchema(schema), data)

const product = {
	additionalProperties: false,
	properties: { id: { type: 'string' }, price: { type: 'number' } },
	required: ['id', 'price'],
	type: 'object',
}

const run = (data: unknown) => check(product, data)

it('gives one error per field with path, received value and rule', () =>
	expect(run({ extra: 1, price: '12' }).errors).toEqual([
		{ path: '/id', received: undefined, rule: 'required' },
		{ path: '/price', received: '12', rule: 'expected number' },
		{ path: '/extra', received: 1, rule: 'not allowed by the schema' },
	]))

it('is valid for good data', () =>
	expect(run({ id: 'a', price: 1 })).toEqual({ errors: [], ignoredKeywords: [], state: 'valid' }))

it('reports the deepest error of nested data', () =>
	expect(
		check({ properties: { a: { properties: { b: { type: 'string' } }, type: 'object' } } }, { a: { b: 1 } }).errors
	).toEqual([{ path: '/a/b', received: 1, rule: 'expected string' }]))

it('names the missing property of a dependency', () =>
	expect(check({ dependencies: { a: ['b'] } }, { a: 1 }).errors).toEqual([
		{ path: '/b', received: undefined, rule: 'required' },
	]))

it('stays invalid when a real error sits beside an unchecked format', () =>
	expect(
		check(
			{ properties: { price: { type: 'number' }, tel: { format: 'phone', type: 'string' } } },
			{ price: '12', tel: 'call me' }
		)
	).toMatchObject({ errors: [{ path: '/price', received: '12', rule: 'expected number' }], state: 'invalid' }))

it('stays invalid when a real error sits beside a pattern JavaScript cannot compile', () =>
	expect(
		check(
			{ properties: { price: { type: 'number' }, sku: { pattern: '^[A-Z]+\\-[0-9]+$', type: 'string' } } },
			{ price: '12', sku: 'AB-1' }
		)
	).toMatchObject({ errors: [{ path: '/price', received: '12', rule: 'expected number' }], state: 'invalid' }))

it('is unverifiable for a regex value JavaScript rejects', () =>
	expect(check({ properties: { re: { format: 'regex', type: 'string' } } }, { re: '\\-' })).toMatchObject({
		errors: [],
		state: 'unverifiable',
	}))

it('is unverifiable when only unchecked keywords remain', () => {
	const result = check({ properties: { tel: { format: 'phone', type: 'string' } } }, { tel: '+39 02 1234567' })

	expect(result).toMatchObject({ errors: [], state: 'unverifiable' })
	expect(result.reason).toContain('format phone at /properties/tel')
})

it('is unverifiable for the whole part when blocked', () =>
	expect(
		check({ properties: { price: { type: 'number' }, tel: { not: { format: 'phone' } } } }, { price: '12', tel: 'a' })
	).toMatchObject({ errors: [], state: 'unverifiable' }))

it('lists the keywords Snowplow ignores', () =>
	expect(check({ properties: { a: { const: 1 } } }, { a: 2 })).toEqual({
		errors: [],
		ignoredKeywords: ['const'],
		state: 'valid',
	}))

it('is invalid when the schema itself is invalid', () =>
	expect(check({ exclusiveMinimum: 0, minimum: 0 }, {})).toEqual({
		errors: [],
		ignoredKeywords: [],
		reason: 'the schema itself is invalid',
		state: 'invalid',
	}))

it('is unverifiable for a remote $ref', () =>
	expect(check({ $ref: 'http://a.b/c' }, {})).toMatchObject({ errors: [], state: 'unverifiable' }))

it.each([
	['a@example.com', 'valid'],
	['qa@example.test', 'unverifiable'],
	['nope', 'invalid'],
])('email %s is %s', (email, state) =>
	expect(check({ properties: { email: { format: 'email', type: 'string' } } }, { email }).state).toBe(state)
)

it('matches email endings in lowercase only', () =>
	expect(check({ format: 'email', type: 'string' }, 'A@EXAMPLE.COM').state).toBe('unverifiable'))

it('is unverifiable for an uncommon email ending under not', () =>
	expect(check({ not: { format: 'email' } }, 'qa@example.test')).toMatchObject({
		errors: [],
		state: 'unverifiable',
	}))

it('is unverifiable for an uncommon email ending under oneOf', () =>
	expect(check({ oneOf: [{ format: 'email' }, { pattern: 'test$' }] }, 'qa@example.test')).toMatchObject({
		errors: [],
		state: 'unverifiable',
	}))

it.each(['a@example.com', 'qa@example.test'])('stays invalid for email %s beside a real error', (email) =>
	expect(
		check({ properties: { email: { format: 'email' }, price: { type: 'number' } } }, { email, price: '12' })
	).toMatchObject({ errors: [{ path: '/price', received: '12', rule: 'expected number' }], state: 'invalid' })
)

it('reports only the errors both email runs agree on', () =>
	expect(
		check({ properties: { e: { not: { format: 'email' } }, n: { type: 'number' } } }, { e: 'qa@x.test', n: 's' })
	).toMatchObject({ errors: [{ path: '/n', received: 's', rule: 'expected number' }], state: 'invalid' }))

it('says once why a blocked part cannot be checked', () =>
	expect(check({ properties: { tel: { not: { format: 'phone' } } } }, { tel: 'a' }).reason).toBe(
		'The plugin cannot check format phone at /properties/tel/not, which is under not.'
	))

it.each([
	['oneOf', 'must match exactly one option'],
	['anyOf', 'must match at least one option'],
])('reports an extra property under a failing %s once', (keyword, rule) =>
	expect(
		check(
			{ [keyword]: [{ additionalProperties: false, properties: { a: {} } }, { required: ['b'] }] },
			{ a: 1, extra: 2 }
		).errors
	).toEqual([{ path: '', received: { a: 1, extra: 2 }, rule }])
)

it('reports a forbidden additional item', () =>
	expect(check({ additionalItems: false, items: [{ type: 'number' }] }, [1, 2]).errors).toEqual([
		{ path: '/1', received: 2, rule: 'not allowed by the schema' },
	]))

it('reports a failing schema dependency', () =>
	expect(check({ dependencies: { a: { required: ['b'] } } }, { a: 1 }).errors).toEqual([
		{ path: '/b', received: undefined, rule: 'required' },
	]))

it.each([
	[{ exclusiveMinimum: true, minimum: 5 }, 5, 'at or below the minimum'],
	[{ exclusiveMaximum: true, maximum: 5 }, 5, 'at or above the maximum'],
	[{ minimum: 5 }, 4, 'below the minimum'],
	[{ maximum: 5 }, 6, 'above the maximum'],
])('words the limit of %o for %d as %s', (limits, value, rule) =>
	expect(check({ properties: { a: limits } }, { a: value }).errors).toEqual([{ path: '/a', received: value, rule }])
)

it('reports a failing oneOf once', () =>
	expect(check({ properties: { a: { oneOf: [{ type: 'string' }, { type: 'boolean' }] } } }, { a: 5 }).errors).toEqual([
		{ path: '/a', received: 5, rule: 'must match exactly one option' },
	]))

it('reports a failing anyOf once', () =>
	expect(check({ properties: { a: { anyOf: [{ type: 'string' }, { type: 'boolean' }] } } }, { a: 5 }).errors).toEqual([
		{ path: '/a', received: 5, rule: 'must match at least one option' },
	]))

describe('fidelity with Snowplow Micro', () => {
	// Malformed entities and envelopes, missing versions and superseded schemas need the resolver: Task 9.
	const COVERED_BY_TASK_9 = new Set([
		'contexts-data-object',
		'entity-extra-key',
		'entity-valid',
		'iglu-uri-malformed',
		'superseded',
		'superseded-invalid',
		'version-not-in-registry',
	])

	const ALLOWED: Record<string, string[]> = {
		bad: ['invalid', 'unverifiable', 'not-found'],
		good: ['valid', 'unverifiable'],
	}

	const micro: Record<string, { verdict: string }> = microResults

	const plain = cases.filter((testCase) => !COVERED_BY_TASK_9.has(testCase.id))

	it('skips only the cases listed for Task 9', () => {
		expect(plain.filter((testCase) => 'rawEntity' in testCase)).toEqual([])
		expect(plain.filter((testCase) => 'supersededBy' in testCase)).toEqual([])
		expect(cases.length - plain.length).toBe(COVERED_BY_TASK_9.size)
	})

	const rows = plain.map(
		(testCase) => [testCase.id, testCase, ALLOWED[micro[testCase.id]?.verdict ?? ''] ?? []] as const
	)

	it.each(rows)('%s', (_id, testCase, allowedByMicro) => {
		expect(allowedByMicro).toContain(testCase.expected)
		expect(check(testCase.schema, testCase.data).state).toBe(testCase.expected)
	})
})
