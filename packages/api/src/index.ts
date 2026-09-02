const port = Number(process.env.PORT ?? 3333)

const server = Bun.serve({
	port,
	fetch(request) {
		const url = new URL(request.url)
		if (url.pathname === '/health') {
			return Response.json({ status: 'ok' })
		}
		return new Response('Not Found', { status: 404 })
	},
})

console.log(`api ouvindo em http://localhost:${server.port}`)
