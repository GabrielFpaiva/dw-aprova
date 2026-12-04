import { describe, expect, it } from 'bun:test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { ROTAS_PUBLICAS } from './site'

/**
 * Pasta em `public/` com o nome de uma rota tira a rota do Next. Na Vercel, `/colaboradores`
 * caía no diretório estático `public/colaboradores/` (as fotos dos corretores), e o redirect de
 * diretório levava a pessoa para o `*.vercel.app` em vez de ficar no domínio da DW.
 */
describe('public/ não sombreia rota pública', () => {
	// o `/dwhub` também: é o `start_url` do Hub instalado (#351), e o `/app`, o link da bio do Instagram (#418)
	for (const rota of [...ROTAS_PUBLICAS.filter(r => r !== '/'), '/dwhub', '/app']) {
		it(rota, () => expect(existsSync(join(import.meta.dir, '..', 'public', rota))).toBe(false))
	}
})
