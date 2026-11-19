import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Os cinco modelos da Human que a identidade usa (task 29, spec de 17/11), servidos pelo próprio app em `/modelos/`: no
 * dev pelo servidor do Vite, no build como arquivos do `dist` (Vercel e o pacote do APK). Nada de CDN.
 */
function modelosDaHuman(): Plugin {
	const pasta = join(dirname(createRequire(import.meta.url).resolve('@vladmandic/human')), '..', 'models')
	const arquivos = ['blazeface', 'facemesh', 'faceres', 'antispoof', 'liveness'].flatMap(m => [
		`${m}.json`,
		`${m}.bin`,
	])
	return {
		name: 'modelos-da-human',
		configureServer(server) {
			server.middlewares.use('/modelos', (req, res, seguir) => {
				const nome = req.url?.slice(1).split('?')[0] ?? ''
				if (!arquivos.includes(nome)) return seguir()
				res.setHeader(
					'Content-Type',
					nome.endsWith('.json') ? 'application/json' : 'application/octet-stream',
				)
				res.end(readFileSync(join(pasta, nome)))
			})
		},
		generateBundle() {
			for (const nome of arquivos)
				this.emitFile({ type: 'asset', fileName: `modelos/${nome}`, source: readFileSync(join(pasta, nome)) })
		},
	}
}

/** O app lê `TelaId`, `EstadoJornada` e `TERMOS_VIGENTES` de `packages/api` por caminho relativo: arquivos sem alias. */
export default defineConfig({
	plugins: [react(), tailwindcss(), modelosDaHuman()],
	server: { port: 3300, strictPort: true },
	build: { target: 'es2022', sourcemap: true },
})
