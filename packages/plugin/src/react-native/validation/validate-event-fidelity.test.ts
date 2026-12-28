import { expect, it } from 'vitest'

import cases from '../../../fidelity/cases.json'
import microResults from '../../../fidelity/micro-results.json'
import { CONTEXTS_SCHEMA, UNSTRUCT_EVENT_SCHEMA } from '../payload-fields'
import type { Answer, RegistryClient } from '../registry/registry-client'
import { createRegistryList } from '../registry/registry-list'
import { createSchemaResolver } from '../registry/schema-resolver'

import { formatIgluUri } from './parts'
import type { JsonObject } from './run-validator'
import { validateEvent } from './validate-event'

// The cases Task 6 cannot run on a plain schema: they need parts, envelopes or the resolver.
const IDS = [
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

const micro: Record<string, { verdict: string }> = microResults

interface FidelityCase {
	data: unknown
	id: string
	rawEntity?: unknown
	schema: JsonObject
	supersededBy?: JsonObject
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value)

const selfUri = (schema: JsonObject) => {
	const self = isRecord(schema.self) ? schema.self : {}

	return `iglu:${String(self.vendor)}/${String(self.name)}/${String(self.format)}/${String(self.version)}`
}

// Serves the case's schemas from one custom registry, the way the recording's static registry does.
const clientFor = (testCase: FidelityCase): RegistryClient => {
	const served = new Map(
		[testCase.schema, testCase.supersededBy].flatMap((schema) =>
			schema === undefined ? [] : [[selfUri(schema), schema]]
		)
	)

	return {
		fetchSchema: (registry, key) => {
			const schema = registry.url === 'https://fidelity.test' ? served.get(formatIgluUri(key)) : undefined
			const answer: Answer = schema === undefined ? { kind: 'missing' } : { kind: 'schema', schema }

			return Promise.resolve(answer)
		},
		test: () => Promise.resolve({ kind: 'untestable' }),
	}
}

// Built as the fidelity README describes how each case is sent.
const payloadFor = (testCase: FidelityCase): Record<string, unknown> => {
	const { data, rawEntity, schema } = testCase

	if (rawEntity === undefined) {
		return {
			e: 'ue',
			eid: '1',
			ue_pr: JSON.stringify({ data: { data, schema: selfUri(schema) }, schema: UNSTRUCT_EVENT_SCHEMA }),
		}
	}

	const contexts =
		isRecord(rawEntity) && rawEntity.schema === CONTEXTS_SCHEMA
			? rawEntity
			: { data: [rawEntity], schema: CONTEXTS_SCHEMA }

	return { co: JSON.stringify(contexts), e: 'se', eid: '1', se_ac: 'a', se_ca: 'c' }
}

const run = (testCase: FidelityCase) => {
	const list = createRegistryList()

	list.addConfig([{ name: 'Fidelity', url: 'https://fidelity.test' }])

	return validateEvent(payloadFor(testCase), createSchemaResolver({ client: clientFor(testCase), list }))
}

const selected = cases.filter((testCase) => IDS.includes(testCase.id))

const caseNamed = (id: string) => {
	const testCase = selected.find((candidate) => candidate.id === id)

	if (testCase === undefined) {
		throw new Error(`no fidelity case ${id}`)
	}

	return testCase
}

const rows = selected.map(
	(testCase) => [testCase.id, testCase, ALLOWED[micro[testCase.id]?.verdict ?? ''] ?? []] as const
)

it('finds every selected case', () => expect(selected.map((testCase) => testCase.id)).toEqual(IDS))

it.each(rows)('matches the expected state on %s', async (_id, testCase, allowedByMicro) => {
	expect(allowedByMicro).toContain(testCase.expected)
	expect(await run(testCase)).toMatchObject({ kind: 'done', schemaState: testCase.expected })
})

it('validates a superseded schema with the newer version', async () =>
	expect(await run(caseNamed('superseded'))).toMatchObject({
		parts: [{ state: 'valid', validatedWith: '1-0-1' }],
	}))

// Micro raises a system error here and records no verdict (see the fidelity README), so the case is written here.
it('is unverifiable when $supersededBy is not greater than the version', async () => {
	const schema = {
		$schema: 'http://iglucentral.com/schemas/com.snowplowanalytics.self-desc/schema/jsonschema/1-0-0#',
		$supersededBy: '1-0-0',
		properties: { value: { type: 'string' } },
		self: { format: 'jsonschema', name: 'superseded-older', vendor: 'com.acme.fidelity', version: '1-0-0' },
		type: 'object',
	}

	expect(await run({ data: { value: 'x' }, id: 'superseded-older', schema })).toMatchObject({
		kind: 'done',
		schemaState: 'unverifiable',
	})
})
