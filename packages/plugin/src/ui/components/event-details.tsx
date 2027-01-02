import {
	Card,
	Column,
	Copy,
	DescriptionList,
	IconButton,
	JsonInspector,
	Row,
	Tabs,
	Text,
	useCopyToClipboard,
	useToast,
} from '@rozenite/ui'
import { useCallback } from 'react'

import { readEntities, readEvent } from '../../shared/payload-fields'
import type { CapturedEvent, FieldError, PartResult } from '../../shared/types'
import { deliveryLabel, eventSchemaLabel, schemaStateLabel } from '../labels'

import { NotCheckedLink } from './not-checked-link'
import { StateBadge } from './state-badge'
import { TruncatedText } from './truncated-text'

interface Props {
	event: CapturedEvent
}

interface PartProps {
	part: PartResult
}

interface HttpProps {
	http: CapturedEvent['http']
}

interface EventIdProps {
	eid: string
}

const JSON_DEPTH = 3

const DETAILS_SECTION = <section aria-label="Event details" />

const PRE = <pre />

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

const receivedText = (received: unknown) => `received ${JSON.stringify(received) ?? 'missing'}`

const ErrorItem = ({ path, received, rule }: FieldError) => (
	<DescriptionList.Item label={path}>
		<Column className="min-w-0">
			<TruncatedText tone="danger" value={rule} variant="body" />
			<Text variant="code">{receivedText(received)}</Text>
		</Column>
	</DescriptionList.Item>
)

const ErrorsCard = ({ part }: PartProps) => (
	<Card>
		<Card.Header>
			{`${plural(part.errors.length, 'schema error')}${part.kind === 'entity' ? ' in an entity' : ''}`}
		</Card.Header>
		<Card.Body>
			<DescriptionList>
				{part.errors.map((error) => (
					<ErrorItem key={error.path} {...error} />
				))}
			</DescriptionList>
		</Card.Body>
	</Card>
)

const partNote = ({ ignoredKeywords, reason, registry, validatedWith }: PartResult) =>
	[
		registry,
		validatedWith === undefined ? undefined : `validated with ${validatedWith}`,
		reason,
		ignoredKeywords.length === 0 ? undefined : `ignored by Snowplow: ${ignoredKeywords.join(', ')}`,
	]
		.filter((text) => text !== undefined)
		.join(' · ')

const PartNote = ({ part }: PartProps) => {
	if (part.state === 'not-checked') {
		return <NotCheckedLink />
	}

	const note = partNote(part)

	return note === '' ? null : (
		<Text className="wrap-anywhere" variant="caption">
			{note}
		</Text>
	)
}

const PartItem = ({ part }: PartProps) => (
	<DescriptionList.Item label={part.kind === 'event' ? 'Schema' : 'Entity'}>
		<Column className="min-w-0" gap={1}>
			<Row align="center" className="min-w-0" gap={2}>
				<StateBadge label={schemaStateLabel(part.state)} size="sm" />
				<TruncatedText tone="neutral" value={part.schema ?? 'not a valid Iglu URI'} variant="code" />
			</Row>
			<PartNote part={part} />
		</Column>
	</DescriptionList.Item>
)

const httpText = ({ message, status }: NonNullable<CapturedEvent['http']>) =>
	[status, message].filter((value) => value !== undefined).join(' ')

const HttpItem = ({ http }: HttpProps) =>
	http === undefined ? null : (
		<DescriptionList.Item label="HTTP">
			<TruncatedText tone="neutral" value={httpText(http)} variant="code" />
		</DescriptionList.Item>
	)

const EventIdItem = ({ eid }: EventIdProps) => {
	const { copy } = useCopyToClipboard()
	const toast = useToast()

	const copyEid = useCallback(() => {
		void copy(eid).then((copied) =>
			toast.add({ title: copied ? 'Event ID copied' : 'The event ID could not be copied' })
		)
	}, [copy, eid, toast])

	return (
		<DescriptionList.Item label="Event ID">
			<Row align="center" className="min-w-0" gap={1}>
				<TruncatedText tone="neutral" value={eid} variant="code" />
				<IconButton label="Copy event ID" onClick={copyEid} size="sm" tone="neutral" variant="ghost">
					<Copy />
				</IconButton>
			</Row>
		</DescriptionList.Item>
	)
}

const eventData = (payload: CapturedEvent['payload']) => {
	const field = readEvent(payload)

	return field.kind === 'ok' ? field.value : payload
}

const entitiesOf = (payload: CapturedEvent['payload']) => {
	const field = readEntities(payload)

	return field.kind === 'ok' ? field.value : []
}

const DetailsTabs = ({ event }: Props) => {
	const entities = entitiesOf(event.payload)

	return (
		<Tabs defaultValue="event">
			<Tabs.List>
				<Tabs.Tab value="event">Event</Tabs.Tab>
				<Tabs.Tab value="entities">{`Entities (${entities.length})`}</Tabs.Tab>
				<Tabs.Tab value="raw">Raw</Tabs.Tab>
			</Tabs.List>
			<Tabs.Panel value="event">
				<JsonInspector data={eventData(event.payload)} defaultExpandedDepth={JSON_DEPTH} />
			</Tabs.Panel>
			<Tabs.Panel value="entities">
				<JsonInspector data={entities} defaultExpandedDepth={JSON_DEPTH} />
			</Tabs.Panel>
			<Tabs.Panel value="raw">
				<Text className="whitespace-pre-wrap break-all" render={PRE} variant="code">
					{JSON.stringify(event.payload, null, 2)}
				</Text>
			</Tabs.Panel>
		</Tabs>
	)
}

export const EventDetails = ({ event }: Props) => (
	<Column className="p-3" gap={3} render={DETAILS_SECTION}>
		<Row align="center" gap={2} wrap>
			<Text variant="heading">{event.name}</Text>
			<StateBadge label={deliveryLabel(event.delivery)} />
			<StateBadge label={eventSchemaLabel(event)} />
		</Row>
		{event.parts
			.filter(({ errors }) => errors.length > 0)
			.map((part) => (
				<ErrorsCard key={`${part.kind}:${part.index}`} part={part} />
			))}
		<DescriptionList>
			{event.parts.map((part) => (
				<PartItem key={`${part.kind}:${part.index}`} part={part} />
			))}
			<DescriptionList.Item label="Tracker">{event.namespace}</DescriptionList.Item>
			<HttpItem http={event.http} />
			<EventIdItem eid={event.eid} />
			{event.previousSession ? (
				<DescriptionList.Item label="Previous session">Tracked before the app reloaded</DescriptionList.Item>
			) : null}
		</DescriptionList>
		<DetailsTabs event={event} />
	</Column>
)
