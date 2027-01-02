import { Alert, Button, Dialog, useToast } from '@rozenite/ui'
import { useCallback } from 'react'

import type { CapturedEvent } from '../../shared/types'
import { toExport } from '../export'

interface Props {
	events: CapturedEvent[]
	onOpenChange: (open: boolean) => void
	open: boolean
}

const FILE_NAME = 'snowplow-events.json'

const CANCEL_BUTTON = <Button tone="neutral" variant="outline" />

const DOWNLOAD_BUTTON = <Button />

const countOf = (count: number) => `${count} ${count === 1 ? 'event' : 'events'}`

const download = (events: CapturedEvent[]) => {
	const url = URL.createObjectURL(new Blob([toExport(events)], { type: 'application/json' }))

	Object.assign(document.createElement('a'), { download: FILE_NAME, href: url }).click()
	URL.revokeObjectURL(url)
}

export const ExportDialog = ({ events, onOpenChange, open }: Props) => {
	const toast = useToast()

	const exportEvents = useCallback(() => {
		download(events)
		toast.add({ title: `Exported ${countOf(events.length)}` })
	}, [events, toast])

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<Dialog.Content>
				<Dialog.Header>
					<Dialog.Title>{`Export ${countOf(events.length)}`}</Dialog.Title>
					<Dialog.Description>
						The file holds the events in the list, as JSON. Registries and keys are left out.
					</Dialog.Description>
				</Dialog.Header>
				<Alert tone="warning">
					<Alert.Title>Exports can contain personal data</Alert.Title>
					<Alert.Description>Payloads are saved as the app tracked them. Share the file with care.</Alert.Description>
				</Alert>
				<Dialog.Footer>
					<Dialog.Close render={CANCEL_BUTTON}>Cancel</Dialog.Close>
					<Dialog.Close onClick={exportEvents} render={DOWNLOAD_BUTTON}>
						Download
					</Dialog.Close>
				</Dialog.Footer>
			</Dialog.Content>
		</Dialog>
	)
}
