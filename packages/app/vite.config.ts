import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** O app lê `TelaId`, `EstadoJornada` e `TERMOS_VIGENTES` de `packages/api` por caminho relativo: arquivos sem alias. */
export default defineConfig({
	plugins: [react(), tailwindcss()],
	server: { port: 3300, strictPort: true },
	build: { target: 'es2022', sourcemap: true },
})
