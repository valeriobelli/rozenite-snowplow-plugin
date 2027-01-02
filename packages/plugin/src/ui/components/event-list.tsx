import type { VirtualizedDataTableProps } from '@rozenite/ui'
import { Badge, EmptyState, IndicatorDot, Row, Text, VirtualizedDataTable } from '@rozenite/ui'
import { useCallback, useMemo } from 'react'

import type { CapturedEvent } from '../../shared/types'
import { eventKey } from '../../shared/types'
import { deliveryLabel, eventSchemaLabel, timeOf } from '../labels'
import { pendingCounts } from '../problems'

import { NotCheckedLink } from './not-checked-link'
import { StateBadge } from './state-badge'

type Column = VirtualizedDataTableProps<CapturedEvent>['columns'][number]

interface Props {
	allEvents: CapturedEvent[]
	events: CapturedEvent[]
	multipleTrackers: boolean
	onSelect: (key: string) => void
	problemsOnly: boolean
	selected: null | string
	validation: boolean
}

interface EmptyEventsProps {
	events: CapturedEvent[]
	problemsOnly: boolean
}

const FILL = { height: '100%' }

const NOT_CHECKED_ACTION = <NotCheckedLink />

const markerColumn = (selected: null | string): Column => ({
	cell: ({ row }) =>
		eventKey(row.original) === selected ? (
			<Row>
				<IndicatorDot />
			</Row>
		) : null,
	enableResizing: false,
	header: '',
	id: 'marker',
	size: 20,
})

const TIME_COLUMN: Column = {
	cell: ({ row }) => <Text variant="numeric">{timeOf(row.original.timestamp)}</Text>,
	header: 'Time',
	id: 'time',
	size: 84,
}

const nameColumn = (multipleTrackers: boolean): Column => ({
	cell: ({ row }) => (
		<Row align="center" gap={1}>
			<Text className="min-w-0 truncate">{row.original.name}</Text>
			{multipleTrackers ? (
				<Badge size="sm" tone="neutral" variant="outline">
					{row.original.namespace}
				</Badge>
			) : null}
		</Row>
	),
	header: 'Name',
	id: 'name',
	size: 240,
})

const SCHEMA_COLUMN: Column = {
	cell: ({ row }) => <StateBadge label={eventSchemaLabel(row.original)} size="sm" />,
	header: 'Schema',
	id: 'schema',
	size: 150,
}

const DELIVERY_COLUMN: Column = {
	cell: ({ row }) => <StateBadge label={deliveryLabel(row.original.delivery)} size="sm" />,
	header: 'Delivery',
	id: 'delivery',
	size: 150,
}

const columnsOf = (selected: null | string, multipleTrackers: boolean, validation: boolean): Column[] => [
	markerColumn(selected),
	TIME_COLUMN,
	nameColumn(multipleTrackers),
	...(validation ? [SCHEMA_COLUMN] : []),
	DELIVERY_COLUMN,
]

const nameOf = ({ name }: CapturedEvent) => name

const EmptyEvents = ({ events, problemsOnly }: EmptyEventsProps) => {
	if (events.length === 0) {
		return <EmptyState description="Events appear here when the app tracks them." title="No events yet" />
	}

	if (!problemsOnly) {
		return <EmptyState title="No matching events" />
	}

	const { checking, notChecked } = pendingCounts(events)

	return (
		<EmptyState
			action={notChecked > 0 ? NOT_CHECKED_ACTION : null}
			description={`${checking} still checking, ${notChecked} not checked`}
			title="No problems"
		/>
	)
}

export const EventList = ({
	allEvents,
	events,
	multipleTrackers,
	onSelect,
	problemsOnly,
	selected,
	validation,
}: Props) => {
	const columns = useMemo(
		() => columnsOf(selected, multipleTrackers, validation),
		[multipleTrackers, selected, validation]
	)

	const selectRow = useCallback((event: CapturedEvent) => onSelect(eventKey(event)), [onSelect])

	const renderEmptyState = useCallback(
		() => <EmptyEvents events={allEvents} problemsOnly={problemsOnly} />,
		[allEvents, problemsOnly]
	)

	return (
		<VirtualizedDataTable
			ariaLabel="Events"
			columnResizing
			columns={columns}
			data={events}
			getRowId={eventKey}
			getRowTextValue={nameOf}
			onRowClick={selectRow}
			renderEmptyState={renderEmptyState}
			style={FILL}
		/>
	)
}
