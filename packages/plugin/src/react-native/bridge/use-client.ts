import type { Channel, RozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { getRozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { useEffect, useState } from 'react'

export const openClientOrNull =
	<M extends Record<string, unknown>>(pluginId: string) =>
	async (channel: Channel | undefined): Promise<null | RozeniteDevToolsClient<M>> => {
		try {
			return await getRozeniteDevToolsClient<M>(pluginId, channel === undefined ? undefined : { channel })
		} catch {
			return null
		}
	}

export const useClient = <T>(
	open: (channel: Channel | undefined) => Promise<null | T>,
	channel: Channel | undefined
) => {
	const [client, setClient] = useState<null | T>(null)

	useEffect(() => {
		const mounted = new Set(['mounted'])

		const keep = async () => {
			const opened = await open(channel)

			if (!mounted.has('mounted')) {
				return
			}

			setClient(opened)
		}

		void keep()

		return () => {
			mounted.delete('mounted')
		}
	}, [open, channel])

	return client
}
