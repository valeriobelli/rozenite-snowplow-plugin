import { once } from 'node:events'
import { createServer } from 'node:http'

import { defineService } from 'e2e'

import { FAKE_COLLECTOR_PORT } from '../support/hosts'

type CollectorStatus = 400 | 500

export const fakeCollector = defineService({
	async *start({ signal }) {
		let status: CollectorStatus = 500

		const server = createServer((request, response) => {
			request.resume()

			request.on('end', () => {
				response.writeHead(status).end()
			})
		})

		server.listen({ host: '127.0.0.1', port: FAKE_COLLECTOR_PORT, signal })
		await once(server, 'listening', { signal })

		yield {
			setStatus: (next: CollectorStatus) => {
				status = next
			},
		}

		server.close()
		server.closeAllConnections()
		await once(server, 'close')
	},
})
