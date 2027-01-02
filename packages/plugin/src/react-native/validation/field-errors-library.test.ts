import { expect, it } from 'vitest'

import { toFieldErrors } from './field-errors'
import { runValidator } from './run-validator'
import type { JsonObject, RawError } from './run-validator'

const rawErrorsOf = (schema: JsonObject, data: unknown): RawError[] => {
	const result = runValidator(schema, data)

	expect(result.kind).toBe('done')

	return result.kind === 'done' ? result.errors : []
}

it('reads the library locations as # plus a URI-encoded JSON pointer', () => {
	const schema = { properties: { 'a b': { type: 'string' } } }
	const raw = rawErrorsOf(schema, { 'a b': 1 })

	expect(raw).toContainEqual(expect.objectContaining({ instanceLocation: '#/a%20b', keyword: 'type' }))
	expect(toFieldErrors(raw, { 'a b': 1 })).toEqual([{ path: '/a b', received: 1, rule: 'expected string' }])
})

it('tells a draft 4 exclusive minimum apart by its message, as the library reports it under minimum', () => {
	const raw = rawErrorsOf({ exclusiveMinimum: true, minimum: 0 }, 0)

	expect(raw).toEqual([expect.objectContaining({ error: expect.stringContaining('or equal to'), keyword: 'minimum' })])
	expect(toFieldErrors(raw, 0)).toEqual([{ path: '', received: 0, rule: 'at or below the minimum' }])
})

it('tells a draft 4 exclusive maximum apart by its message, as the library reports it under maximum', () => {
	const raw = rawErrorsOf({ exclusiveMaximum: true, maximum: 0 }, 0)

	expect(raw).toEqual([expect.objectContaining({ error: expect.stringContaining('or equal to'), keyword: 'maximum' })])
	expect(toFieldErrors(raw, 0)).toEqual([{ path: '', received: 0, rule: 'at or above the maximum' }])
})

it('takes the keyword location of a false schema from the error before it, as the library reports the instance location', () => {
	const schema = { oneOf: [{ properties: { a: false } }, { properties: { a: false } }] }
	const raw = rawErrorsOf(schema, { a: 1 })

	expect(raw).toContainEqual(expect.objectContaining({ keyword: 'false', keywordLocation: '#/a' }))

	expect(toFieldErrors(raw, { a: 1 })).toEqual([
		{ path: '', received: { a: 1 }, rule: 'must match exactly one option' },
	])
})
