export const UNSTRUCT_EVENT_SCHEMA = 'iglu:com.snowplowanalytics.snowplow/unstruct_event/jsonschema/1-0-0'

export const CONTEXTS_SCHEMA = 'iglu:com.snowplowanalytics.snowplow/contexts/jsonschema/1-0-0'

export type Field<T> = { kind: 'absent' } | { kind: 'malformed' } | { kind: 'ok'; value: T } | { kind: 'undecodable' }

type Decoded = { kind: 'ok'; value: unknown } | { kind: 'undecodable' }

const ABSENT = { kind: 'absent' } as const

const MALFORMED = { kind: 'malformed' } as const

const UNDECODABLE = { kind: 'undecodable' } as const

const parseJson = (text: string): Decoded => {
	try {
		const value: unknown = JSON.parse(text)

		return { kind: 'ok', value }
	} catch {
		return UNDECODABLE
	}
}

const toBase64 = (base64url: string) => {
	const base64 = base64url.replaceAll('-', '+').replaceAll('_', '/')

	return base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
}

const percentEscapeByte = (char: string) => `%${(char.codePointAt(0) ?? 0).toString(16).padStart(2, '0')}`

const decodeBase64Json = (base64url: string): Decoded => {
	try {
		const binary = atob(toBase64(base64url))

		return parseJson(decodeURIComponent(Array.from(binary, percentEscapeByte).join('')))
	} catch {
		return UNDECODABLE
	}
}

const decodePlainOrBase64 = (plain: unknown, encoded: unknown): Field<unknown> => {
	if (typeof plain === 'string') {
		return parseJson(plain)
	}

	return typeof encoded === 'string' ? decodeBase64Json(encoded) : ABSENT
}

const isObjectRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value)

const isEnvelopeOf = (entries: Record<string, unknown>, schema: string) =>
	Object.keys(entries).length === 2 && Object.hasOwn(entries, 'data') && entries.schema === schema

const envelopeData = (envelope: unknown, schema: string): Field<unknown> => {
	if (!isObjectRecord(envelope)) {
		return MALFORMED
	}

	const entries: Record<string, unknown> = { ...envelope }

	return isEnvelopeOf(entries, schema) ? { kind: 'ok', value: entries.data } : MALFORMED
}

const readEnvelope = (
	payload: Record<string, unknown>,
	plainKey: string,
	base64Key: string,
	schema: string
): Field<unknown> => {
	const decoded = decodePlainOrBase64(payload[plainKey], payload[base64Key])

	return decoded.kind === 'ok' ? envelopeData(decoded.value, schema) : decoded
}

export const readEvent = (payload: Record<string, unknown>): Field<unknown> =>
	readEnvelope(payload, 'ue_pr', 'ue_px', UNSTRUCT_EVENT_SCHEMA)

export const readEntities = (payload: Record<string, unknown>): Field<unknown[]> => {
	const field = readEnvelope(payload, 'co', 'cx', CONTEXTS_SCHEMA)

	if (field.kind !== 'ok') {
		return field
	}

	return Array.isArray(field.value) ? { kind: 'ok', value: field.value } : MALFORMED
}
