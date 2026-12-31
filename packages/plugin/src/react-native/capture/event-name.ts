import { readEvent } from '../../shared/payload-fields'

const IGLU_NAME = /^iglu:[^/]+\/([^/]+)\//u

const FIXED_NAMES = new Map([
	['', 'unknown'],
	['pp', 'page_ping'],
	['pv', 'page_view'],
])

export const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value)

const selfDescribingName = (payload: Record<string, unknown>) => {
	const field = readEvent(payload)

	if (field.kind !== 'ok' || !isRecord(field.value) || typeof field.value.schema !== 'string') {
		return 'ue'
	}

	return IGLU_NAME.exec(field.value.schema)?.[1] ?? 'ue'
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

export const eventName = (payload: Record<string, unknown>) => {
	const kind = text(payload.e)

	if (kind === 'se') {
		return `struct: ${text(payload.se_ca)} / ${text(payload.se_ac)}`
	}

	return kind === 'ue' ? selfDescribingName(payload) : (FIXED_NAMES.get(kind) ?? kind)
}
