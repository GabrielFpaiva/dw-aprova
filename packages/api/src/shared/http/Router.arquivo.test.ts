import { beforeAll, describe, expect, it } from 'bun:test'
import { BaseError } from '@shared/types/BaseError'
import { Handler } from '@shared/types/Handler'
import { Hono } from 'hono'
import { container, injectable } from 'tsyringe-neo'
import { z } from 'zod'
import type { HonoEnv } from './HonoEnv'
import { createRouter } from './Router'

const BYTES = new TextEncoder().encode('conteúdo do pdf carimbado')

const ArquivoInput = z.object({})
const ArquivoOutput = z.object({
	bytes: z.instanceof(Uint8Array),
	nomeArquivo: z.string(),
	contentType: z.string(),
})

/** O nome do arquivo tem acento de propósito — ver a nota em `content-disposition` abaixo. */
@injectable()
class ArquivoUsecase extends Handler<typeof ArquivoInput, typeof ArquivoOutput> {
	readonly name = 'arquivo_usecase'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = ArquivoInput
	readonly outputSchema = ArquivoOutput
	override readonly publico = true

	protected async handle(): Promise<this['output']> {
		return { bytes: BYTES, nomeArquivo: 'relatório.pdf', contentType: 'application/pdf' }
	}
}

@injectable()
class ArquivoQueFalha extends Handler<typeof ArquivoInput, typeof ArquivoOutput> {
	readonly name = 'arquivo_que_falha'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = ArquivoInput
	readonly outputSchema = ArquivoOutput
	override readonly publico = true

	protected async handle(): Promise<this['output']> {
		throw new BaseError('DOCUMENTO_NAO_ENCONTRADO')
	}
}

let app: Hono<HonoEnv>

beforeAll(() => {
	app = new Hono<HonoEnv>()

	const rota = createRouter(app)
	rota
		.get('/teste/arquivo', ArquivoUsecase, { resposta: 'arquivo' })
		.get('/teste/arquivo-que-falha', ArquivoQueFalha, {
			resposta: 'arquivo',
			erros: { DOCUMENTO_NAO_ENCONTRADO: 404 },
		})

	container.register(ArquivoUsecase, { useClass: ArquivoUsecase })
	container.register(ArquivoQueFalha, { useClass: ArquivoQueFalha })
})

describe('createRouter · rota de arquivo', () => {
	it('a rota declarada como arquivo devolve os bytes, não JSON', async () => {
		const resposta = await app.request('/teste/arquivo')

		expect(resposta.headers.get('content-type')).toBe('application/pdf')
		// Percent-encoded, não cru: um `ó` puro no header seria inválido — ver o teste abaixo.
		expect(resposta.headers.get('content-disposition')).toContain(encodeURIComponent('relatório.pdf'))
		expect(new Uint8Array(await resposta.arrayBuffer())).toEqual(BYTES)
	})

	/**
	 * O nome do arquivo tem acento — é o nome do usuário, e o agregado o guarda assim de
	 * propósito. `content-disposition` com byte não-ASCII cru é header inválido, então o nome
	 * vai em `filename*=UTF-8''...` percent-encoded.
	 */
	it('nome com acento sai em filename*, não cru no header', async () => {
		const resposta = await app.request('/teste/arquivo')
		expect(resposta.headers.get('content-disposition')).toContain("filename*=UTF-8''")
	})

	/** Documento de cliente não fica no cache do navegador nem de proxy. */
	it('o arquivo sai com cache-control no-store', async () => {
		const resposta = await app.request('/teste/arquivo')
		expect(resposta.headers.get('cache-control')).toBe('private, no-store')
	})

	it('erro de domínio na rota de arquivo continua respondendo JSON', async () => {
		const resposta = await app.request('/teste/arquivo-que-falha')

		expect(resposta.status).toBe(404)
		expect(await resposta.json()).toEqual({ error: 'DOCUMENTO_NAO_ENCONTRADO' })
	})
})
