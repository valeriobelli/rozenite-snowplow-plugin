import type { BadgeProps } from '@rozenite/ui'
import { Badge } from '@rozenite/ui'

import type { Label } from '../labels'

interface Props {
	label: Label | null
	size?: BadgeProps['size']
}

export const StateBadge = ({ label, size }: Props) =>
	label === null ? null : (
		<Badge size={size} tone={label.tone}>
			{label.text}
		</Badge>
	)
