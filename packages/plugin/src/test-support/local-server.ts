import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

export const listen = (handler: (request: IncomingMessage, response: ServerResponse) => void) =>
	new Promise<Server>((resolve) => {
		const created = createServer(handler)

		created.listen(0, '127.0.0.1', () => resolve(created))
	})

export const close = (closing: Server) =>
	new Promise<void>((resolve) => {
		closing.closeAllConnections()
		closing.close(() => resolve())
	})

export const urlOf = (listening: Server) => {
	const address: AddressInfo | null | string = listening.address()

	return typeof address === 'object' && address !== null ? `http://127.0.0.1:${address.port}` : ''
}
