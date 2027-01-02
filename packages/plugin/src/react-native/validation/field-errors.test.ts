import { expect, it } from 'vitest'

import { toFieldErrors } from './field-errors'

it('keeps a required error whose property name cannot be read', () =>
	expect(
		toFieldErrors(
			[
				{
					error: 'Some other wording.',
					instanceLocation: '#/a',
					keyword: 'required',
					keywordLocation: '#/properties/a/required',
				},
			],
			{ a: { b: 1 } }
		)
	).toEqual([{ path: '/a', received: { b: 1 }, rule: 'required' }]))

it('keeps a dependency error whose property name cannot be read', () =>
	expect(
		toFieldErrors(
			[
				{
					error: 'Some other wording.',
					instanceLocation: '#',
					keyword: 'dependencies',
					keywordLocation: '#/dependencies',
				},
			],
			{ a: 1 }
		)
	).toEqual([{ path: '', received: { a: 1 }, rule: 'required' }]))

it('falls back to container errors when nothing else is left', () =>
	expect(
		toFieldErrors(
			[
				{
					error: 'Items did not match additional items schema.',
					instanceLocation: '#',
					keyword: 'additionalItems',
					keywordLocation: '#/additionalItems',
				},
			],
			[1, 2]
		)
	).toEqual([{ path: '', received: [1, 2], rule: 'not allowed by the schema' }]))

it('falls back to a schema dependency when nothing else is left', () =>
	expect(
		toFieldErrors(
			[
				{
					error: 'Instance has "a" but does not match dependant schema.',
					instanceLocation: '#',
					keyword: 'dependencies',
					keywordLocation: '#/dependencies',
				},
			],
			{ a: 1 }
		)
	).toEqual([{ path: '', received: { a: 1 }, rule: 'does not match the schema' }]))
