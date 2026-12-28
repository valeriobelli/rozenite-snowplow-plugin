import type { CapturedEvent, DeliveryState, SchemaState } from '../shared/types'

export interface Filter {
	namespace: null | string
	problemsOnly: boolean
	text: string
}

const SCHEMA_PROBLEMS = new Set<null | SchemaState>(['invalid', 'not-found', 'unverifiable'])

const DELIVERY_PROBLEMS = new Set<DeliveryState>(['failed', 'retrying'])

const isProblem = ({ delivery, schemaState }: CapturedEvent) =>
	SCHEMA_PROBLEMS.has(schemaState) || DELIVERY_PROBLEMS.has(delivery)

const matchesText = ({ eid, name, parts }: CapturedEvent, text: string) =>
	[name, eid, ...parts.map(({ schema }) => schema ?? '')].some((value) => value.toLowerCase().includes(text))

export const filterEvents = (events: CapturedEvent[], filter: Filter): CapturedEvent[] => {
	const text = filter.text.trim().toLowerCase()

	return events.filter(
		(event) =>
			(filter.namespace === null || event.namespace === filter.namespace) &&
			(!filter.problemsOnly || isProblem(event)) &&
			(text === '' || matchesText(event, text))
	)
}

// Shown when "Problems only" is empty, so a list still being checked does not read as all clear.
export const pendingCounts = (events: CapturedEvent[]): { checking: number; notChecked: number } => ({
	checking: events.filter(({ schemaState }) => schemaState === 'checking').length,
	notChecked: events.filter(({ schemaState }) => schemaState === 'not-checked').length,
})
