import { Column, EmptyState, PluginHeader, PluginShell, RozeniteLoader, Split, Text } from '@rozenite/ui'
import { useMemo, useState } from 'react'

import { eventKey } from '../shared/types'

import { EventDetails } from './components/event-details'
import { EventList } from './components/event-list'
import { EventsToolbar } from './components/toolbar'
import type { Filter } from './problems'
import { filterEvents } from './problems'
import type { Device } from './use-device'
import { useDevice } from './use-device'
import './globals.css'

interface InspectorProps {
	device: Device
}

const NO_FILTER: Filter = { namespace: null, problemsOnly: false, text: '' }

const STATUS_TEXT: Record<Exclude<Device['status'], 'ready'>, string> = {
	connecting: 'Connecting to DevTools',
	waiting: 'Waiting for the app: open a screen that calls useSnowplowDevTools',
}

const subtitleOf = ({ status, trackers, validation }: Device) => {
	if (status !== 'ready') {
		return STATUS_TEXT[status]
	}

	return `${trackers.length} ${trackers.length === 1 ? 'tracker' : 'trackers'} · validation ${validation ? 'on' : 'off'}`
}

const Inspector = ({ device }: InspectorProps) => {
	const [filter, setFilter] = useState(NO_FILTER)
	const [selected, setSelected] = useState<null | string>(null)
	const events = useMemo(() => filterEvents(device.events, filter), [device.events, filter])
	const selectedEvent = device.events.find((event) => eventKey(event) === selected)

	return (
		<>
			<EventsToolbar device={device} events={events} filter={filter} setFilter={setFilter} />
			<Column fill>
				<Split>
					<Split.Pane defaultSize={60} minSize={30}>
						<EventList
							allEvents={device.events}
							events={events}
							multipleTrackers={device.trackers.length > 1}
							onSelect={setSelected}
							problemsOnly={filter.problemsOnly}
							selected={selected}
							validation={device.validation}
						/>
					</Split.Pane>
					<Split.Handle />
					<Split.Pane defaultSize={40} minSize={20}>
						{selectedEvent === undefined ? (
							<EmptyState title="Select an event to see its details" />
						) : (
							<EventDetails event={selectedEvent} />
						)}
					</Split.Pane>
				</Split>
			</Column>
		</>
	)
}

const SnowplowPanel = () => {
	const device = useDevice()

	return (
		<PluginShell>
			<PluginHeader>
				<PluginHeader.Title>Snowplow</PluginHeader.Title>
				<PluginHeader.Subtitle>{subtitleOf(device)}</PluginHeader.Subtitle>
				<PluginHeader.Actions>
					<PluginHeader.ThemeSwitcher />
				</PluginHeader.Actions>
			</PluginHeader>
			<PluginShell.Body>
				{device.status === 'ready' ? (
					<Inspector device={device} />
				) : (
					<Column align="center" fill gap={3} justify="center">
						<RozeniteLoader label={STATUS_TEXT[device.status]} />
						<Text variant="caption">{STATUS_TEXT[device.status]}</Text>
					</Column>
				)}
			</PluginShell.Body>
		</PluginShell>
	)
}

export default SnowplowPanel
