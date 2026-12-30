import { Column, Text } from '@rozenite/ui'

import { useDevice } from './use-device'
import '@rozenite/ui/styles.css'

const SpikePanel = () => {
	const { events } = useDevice()

	return (
		<Column gap={2}>
			{events.map(({ eid, name, namespace }) => (
				<Text key={`${namespace}:${eid}`}>{name}</Text>
			))}
		</Column>
	)
}

export default SpikePanel
