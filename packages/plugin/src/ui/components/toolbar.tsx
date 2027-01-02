import { Column, ConfirmDialog, Field, SearchField, Select, Switch, Toolbar } from '@rozenite/ui'
import type { ChangeEvent, Dispatch, SetStateAction } from 'react'
import { useCallback, useMemo, useState } from 'react'

import type { CapturedEvent } from '../../shared/types'
import type { Filter } from '../problems'
import type { Device } from '../use-device'

import { ExportDialog } from './export-dialog'
import { RegistriesDialog } from './registries-dialog'

type SetFilter = Dispatch<SetStateAction<Filter>>

interface Props {
	device: Device
	events: CapturedEvent[]
	filter: Filter
	setFilter: SetFilter
}

interface SearchProps {
	setFilter: SetFilter
	text: string
}

interface TrackerSelectProps {
	namespace: Filter['namespace']
	setFilter: SetFilter
	trackers: Device['trackers']
}

interface ProblemsOnlyProps {
	checked: boolean
	setFilter: SetFilter
}

interface ActionsProps {
	device: Device
	events: CapturedEvent[]
}

type OpenDialog = 'clear' | 'export' | 'registries' | null

const ALL_TRACKERS = ''

const SearchEvents = ({ setFilter, text }: SearchProps) => {
	const search = useCallback(
		(change: ChangeEvent<HTMLInputElement>) => setFilter((current) => ({ ...current, text: change.target.value })),
		[setFilter]
	)

	const clear = useCallback(() => setFilter((current) => ({ ...current, text: '' })), [setFilter])

	return (
		<Column className="min-w-40 flex-1">
			<SearchField
				aria-label="Search events"
				onChange={search}
				onClear={clear}
				placeholder="Search name, schema or event ID"
				size="sm"
				value={text}
			/>
		</Column>
	)
}

const TrackerSelect = ({ namespace, setFilter, trackers }: TrackerSelectProps) => {
	const items = useMemo(
		() => [
			{ label: 'All trackers', value: ALL_TRACKERS },
			...trackers.map((tracker) => ({ label: tracker.namespace, value: tracker.namespace })),
		],
		[trackers]
	)

	const choose = useCallback(
		(value: null | string) =>
			setFilter((current) => ({ ...current, namespace: value === ALL_TRACKERS ? null : value })),
		[setFilter]
	)

	return (
		<Select items={items} onValueChange={choose} value={namespace ?? ALL_TRACKERS}>
			<Select.Trigger aria-label="Tracker" className="w-36 shrink-0" size="sm">
				<Select.Value />
			</Select.Trigger>
			<Select.Content>
				{items.map(({ label, value }) => (
					<Select.Item key={value} value={value}>
						{label}
					</Select.Item>
				))}
			</Select.Content>
		</Select>
	)
}

const ProblemsOnly = ({ checked, setFilter }: ProblemsOnlyProps) => {
	const toggle = useCallback(
		(problemsOnly: boolean) => setFilter((current) => ({ ...current, problemsOnly })),
		[setFilter]
	)

	return (
		<Field className="flex-row items-center gap-2">
			<Switch checked={checked} onCheckedChange={toggle} />
			<Field.Label className="whitespace-nowrap">Problems only</Field.Label>
		</Field>
	)
}

const EventActions = ({ device, events }: ActionsProps) => {
	const [dialog, setDialog] = useState<OpenDialog>(null)
	const openRegistries = useCallback(() => setDialog('registries'), [])
	const openExport = useCallback(() => setDialog('export'), [])
	const openClear = useCallback(() => setDialog('clear'), [])
	const closeDialog = useCallback(() => setDialog(null), [])

	return (
		<>
			{device.validation ? (
				<>
					<Toolbar.Button onClick={openRegistries}>Registries</Toolbar.Button>
					<Toolbar.Button onClick={device.recheck}>Recheck</Toolbar.Button>
				</>
			) : null}
			<Toolbar.Button onClick={openExport}>Export</Toolbar.Button>
			<Toolbar.Button onClick={openClear}>Clear</Toolbar.Button>
			<RegistriesDialog device={device} onOpenChange={closeDialog} open={dialog === 'registries'} />
			<ExportDialog events={events} onOpenChange={closeDialog} open={dialog === 'export'} />
			<ConfirmDialog
				confirmLabel="Clear events"
				description="The app forgets them, and they do not come back."
				onConfirm={device.clear}
				onOpenChange={closeDialog}
				open={dialog === 'clear'}
				title="Clear all events?"
				tone="danger"
			/>
		</>
	)
}

export const EventsToolbar = ({ device, events, filter, setFilter }: Props) => (
	<Toolbar className="flex-wrap">
		<SearchEvents setFilter={setFilter} text={filter.text} />
		<TrackerSelect namespace={filter.namespace} setFilter={setFilter} trackers={device.trackers} />
		<ProblemsOnly checked={filter.problemsOnly} setFilter={setFilter} />
		<Toolbar.Separator />
		<EventActions device={device} events={events} />
	</Toolbar>
)
