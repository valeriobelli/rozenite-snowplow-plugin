import * as Effect from 'effect/Effect'
import { expect, it } from 'vitest'

import { eventFields, type FidelityCase, fidelityCases, selfUri } from '#fidelity/cases'
import { microResults } from '#fidelity/micro-results'

import type { Answer, RegistryClient } from '../registry/client'
import { createRegistryList } from '../registry/list'
import { createSchemaResolver } from '../registry/schema-resolver'

import { formatIgluUri } from './parts'
import { validateEvent } from './validate-event'

const CASES_NEEDING_PARTS_ENVELOPES_OR_THE_RESOLVER = [
	'contexts-data-object',
	'entity-extra-key',
	'entity-valid',
	'iglu-uri-malformed',
	'superseded',
	'superseded-invalid',
	'version-not-in-registry',
]

const ALLOWED: Record<string, string[]> = {
	bad: ['invalid', 'unverifiable', 'not-found'],
	good: ['valid', 'unverifiable'],
}

const staticRegistryServing = (testCase: FidelityCase): RegistryClient => {
	const served = new Map(
		[testCase.schema, testCase.supersededBy].flatMap((schema) =>
			schema === undefined ? [] : [[selfUri(schema), schema]]
		)
	)

	return {
		fetchSchema: (registry, key) => {
			const schema = registry.url === 'https://fidelity.test' ? served.get(formatIgluUri(key)) : undefined
			const answer: Answer = schema === undefined ? { kind: 'missing' } : { kind: 'schema', schema }

			return Effect.succeed(answer)
		},
		test: () => Effect.succeed({ kind: 'untestable' }),
	}
}

const run = (testCase: FidelityCase) => {
	const list = createRegistryList()

	list.addConfig([{ name: 'Fidelity', url: 'https://fidelity.test' }])

	return Effect.runPromise(
		validateEvent(
			{ eid: '1', ...eventFields(testCase) },
			createSchemaResolver({ client: staticRegistryServing(testCase), list })
		)
	)
}

const selected = fidelityCases.filter((testCase) => CASES_NEEDING_PARTS_ENVELOPES_OR_THE_RESOLVER.includes(testCase.id))

const caseNamed = (id: string) => {
	const testCase = selected.find((candidate) => candidate.id === id)

	if (testCase === undefined) {
		throw new Error(`no fidelity case ${id}`)
	}

	return testCase
}

const rows = selected.map(
	(testCase) => [testCase.id, testCase, ALLOWED[microResults[testCase.id]?.verdict ?? ''] ?? []] as const
)

it('finds every selected case', () =>
	expect(selected.map((testCase) => testCase.id)).toEqual(CASES_NEEDING_PARTS_ENVELOPES_OR_THE_RESOLVER))

it.each(rows)('matches the expected state on %s', async (_id, testCase, allowedByMicro) => {
	expect(allowedByMicro).toContain(testCase.expected)
	expect(await run(testCase)).toMatchObject({ kind: 'done', schemaState: testCase.expected })
})

it('validates a superseded schema with the newer version', async () =>
	expect(await run(caseNamed('superseded'))).toMatchObject({
		parts: [{ state: 'valid', validatedWith: '1-0-1' }],
	}))

it('is unverifiable when $supersededBy is not greater than the version, a case Micro records no verdict for', async () => {
	const schema = {
		$schema: 'http://iglucentral.com/schemas/com.snowplowanalytics.self-desc/schema/jsonschema/1-0-0#',
		$supersededBy: '1-0-0',
		properties: { value: { type: 'string' } },
		self: { format: 'jsonschema', name: 'superseded-older', vendor: 'com.acme.fidelity', version: '1-0-0' },
		type: 'object',
	}

	expect(await run({ data: { value: 'x' }, expected: 'unverifiable', id: 'superseded-older', schema })).toMatchObject({
		kind: 'done',
		schemaState: 'unverifiable',
	})
})
