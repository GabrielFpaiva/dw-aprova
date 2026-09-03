import 'reflect-metadata'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { ObterJornada } from '@jornada/usecases'
import { registerAll } from '@shared/types/Registry'
import { toHttpResponse } from '@shared/utils/HttpError'
import { container } from 'tsyringe-neo'

registerAll(container, INSTANCE_REGISTRY.real)

const obterJornada = container.resolve(ObterJornada)
const port = Number(process.env.PORT ?? 3333)

const server = Bun.serve({
	port,
	async fetch(request) {
		const url = new URL(request.url)

		if (url.pathname === '/health') {
			return Response.json({ status: 'ok' })
		}

		if (url.pathname === '/jornada' && request.method === 'GET') {
			const clienteId = url.searchParams.get('clienteId')

			if (!clienteId) {
				return Response.json({ error: 'CLIENTE_ID_OBRIGATORIO' }, { status: 400 })
			}

			try {
				return Response.json(await obterJornada.execute({ clienteId }))
			} catch (error) {
				const { body, status } = toHttpResponse(error, { JORNADA_NAO_ENCONTRADA: 404 })
				return Response.json(body, { status })
			}
		}

		return new Response('Not Found', { status: 404 })
	},
})

console.log(`api ouvindo em http://localhost:${server.port}`)
