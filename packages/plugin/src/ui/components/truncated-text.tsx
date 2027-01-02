import type { Tone } from '@rozenite/ui'
import { Text, Tooltip } from '@rozenite/ui'
import { useMemo } from 'react'

interface Props {
	tone: Tone
	value: string
	variant: 'body' | 'code'
}

export const TruncatedText = ({ tone, value, variant }: Props) => {
	const text = useMemo(() => <Text className="block min-w-0 truncate" tone={tone} variant={variant} />, [tone, variant])

	return (
		<Tooltip>
			<Tooltip.Trigger render={text}>{value}</Tooltip.Trigger>
			<Tooltip.Content>{value}</Tooltip.Content>
		</Tooltip>
	)
}
