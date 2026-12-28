import { Column, Text } from '@rozenite/ui'

import { useDevice } from './use-device'
import '@rozenite/ui/styles.css'

// Temporary panel for the end-to-end spike: Task 13 replaces it with the real one.
const Panel = () => {
	const { events } = useDevice()

	return (
		<Column gap={2}>
			{events.map(({ eid, name, namespace }) => (
				<Text key={`${namespace}:${eid}`}>{name}</Text>
			))}
		</Column>
	)
}

export default Panel
