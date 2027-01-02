import type { Field } from '../../shared/payload-fields'
import { readEntities, readEvent } from '../../shared/payload-fields'

export interface IgluKey {
	format: string
	name: string
	vendor: string
	version: [model: number, revision: number, addition: number]
}

type PartKind = 'entity' | 'event'

export type Part =
	| { data: unknown; index: number; key: IgluKey; kind: PartKind; ok: true; uri: string }
	| { index: number; kind: PartKind; ok: false; reason: string; uri: null | string }

// upstream: https://github.com/snowplow/iglu-scala-core/blob/1.1.6/iglu-core/src/main/scala/com.snowplowanalytics.iglu/core/SchemaKey.scala#L81-L86 the same grammar as schemaUriRegex, so the panel accepts exactly the Iglu URIs the pipeline accepts
const IGLU_URI = /^iglu:([\w.-]{1,128})\/([\w-]{1,128})\/([\w-]{1,128})\/([1-9]\d*)-(0|[1-9]\d*)-(0|[1-9]\d*)$/u

const ENVELOPE_KEYS = new Set(['data', 'schema'])

export const parseIgluUri = (uri: unknown): IgluKey | null => {
	if (typeof uri !== 'string') {
		return null
	}

	const match = IGLU_URI.exec(uri)

	if (match === null) {
		return null
	}

	const [, vendor = '', name = '', format = '', model = '', revision = '', addition = ''] = match

	return { format, name, vendor, version: [Number(model), Number(revision), Number(addition)] }
}

export const formatIgluUri = (key: IgluKey): string =>
	`iglu:${key.vendor}/${key.name}/${key.format}/${key.version.join('-')}`

const failure = (kind: PartKind, index: number, reason: string, uri: null | string = null): Part => ({
	index,
	kind,
	ok: false,
	reason,
	uri,
})

const checkPart = (kind: PartKind, index: number, value: unknown): Part => {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		return failure(kind, index, 'not a self-describing JSON object')
	}

	const entries: Record<string, unknown> = { ...value }
	const uri = typeof entries.schema === 'string' ? entries.schema : null
	const unexpected = Object.keys(entries).find((name) => !ENVELOPE_KEYS.has(name))

	if (unexpected !== undefined) {
		return failure(kind, index, `unexpected property "${unexpected}"`, uri)
	}

	if (!Object.hasOwn(entries, 'schema')) {
		return failure(kind, index, 'missing "schema"')
	}

	if (uri === null) {
		return failure(kind, index, '"schema" is not a string')
	}

	const key = parseIgluUri(uri)

	if (key === null) {
		return failure(kind, index, 'malformed schema reference', uri)
	}

	if (!Object.hasOwn(entries, 'data')) {
		return failure(kind, index, 'missing "data"', uri)
	}

	return { data: entries.data, index, key, kind, ok: true, uri }
}

const fieldFailure = (kind: PartKind, field: Field<unknown>): Part[] => {
	if (field.kind === 'undecodable') {
		return [failure(kind, 0, kind === 'event' ? 'cannot decode the event data' : 'cannot decode the entities')]
	}

	if (field.kind === 'malformed') {
		return [failure(kind, 0, kind === 'event' ? 'malformed event envelope' : 'malformed entities envelope')]
	}

	return []
}

const eventParts = (payload: Record<string, unknown>): Part[] => {
	const field = readEvent(payload)

	if (field.kind === 'ok') {
		return [checkPart('event', 0, field.value)]
	}

	const isSelfDescribingEvent = payload.e === 'ue'

	if (field.kind === 'absent' && isSelfDescribingEvent) {
		return [failure('event', 0, 'missing the event data')]
	}

	return fieldFailure('event', field)
}

const entityParts = (payload: Record<string, unknown>): Part[] => {
	const field = readEntities(payload)

	if (field.kind !== 'ok') {
		return fieldFailure('entity', field)
	}

	return field.value.map((item, index) => checkPart('entity', index, item))
}

export const extractParts = (payload: Record<string, unknown>): Part[] => [
	...eventParts(payload),
	...entityParts(payload),
]
