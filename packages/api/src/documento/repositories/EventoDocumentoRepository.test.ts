import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { AcaoDocumento, FinalidadeDownload } from '@documento/enums'
import { db } from '@shared/db/drizzle'
import { documento as documentoTable } from '@shared/db/drizzle/schema'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	NEGOCIACAO_ID,
	semearCliente,
	semearCorretores,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	truncar,
} from '@test/support'
import { DrizzleEventoDocumentoRepository } from './DrizzleEventoDocumentoRepository'
import { EventoDocumentoRepository } from './EventoDocumentoRepository'
import { MockEventoDocumentoRepository } from './MockEventoDocumentoRepository'

const DOCUMENTO = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const USUARIO = CORRETOR_ID
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'

/**
 * O mesmo argumento do `RedistribuicaoRepository`: linha de auditoria que se edita deixa de
 * servir para auditar. O teste afirma a ausência dos métodos porque é isso que impede
 * alguém de acrescentá-los "só para corrigir um registro errado".
 *
 * É propriedade da classe abstrata, não de uma instância — roda uma vez só, fora do
 * `contrato()` que se repete por implementação.
 */
describe('EventoDocumentoRepository', () => {
	it('a porta não oferece jeito de atualizar nem de apagar', () => {
		const metodos = Object.getOwnPropertyNames(EventoDocumentoRepository.prototype)

		expect(metodos).not.toContain('atualizar')
		expect(metodos).not.toContain('apagar')
		expect(metodos).not.toContain('save')
	})
})

/**
 * O mesmo contrato rodado nas duas implementações — mesmo molde de
 * `documento/repositories/DocumentoRepository.test.ts`. Sem isto o mock vira ficção: ele
 * aceitaria uma combinação acao/finalidade que o `CHECK evento_documento_finalidade_
 * consistente` recusaria no Drizzle, e um usecase passaria no teste sem nunca exercitar a
 * regra que a tabela impõe.
 *
 * `preparar` é o que o Mock não precisa e o Drizzle precisa: truncar e semear de novo
 * `cliente`, `usuario`, `negociacao` e um `documento` de verdade — `evento_documento.
 * documento_id` tem FK para `documento`, que por sua vez encadeia `negociacao`, `unidade` e
 * `cliente`.
 */
function contrato(
	nome: string,
	repositorio: () => EventoDocumentoRepository,
	preparar?: () => Promise<void>,
) {
	describe(`EventoDocumentoRepository · contrato · ${nome}`, () => {
		beforeEach(async () => {
			await preparar?.()
		})

		it('registra a abertura sem finalidade', async () => {
			const repo = repositorio()
			await repo.registrar({
				documentoId: DOCUMENTO,
				usuarioId: USUARIO,
				acao: AcaoDocumento.ABERTURA,
				finalidade: null,
				descricao: null,
			})

			const eventos = await repo.listarPorDocumento(DOCUMENTO)
			expect(eventos).toHaveLength(1)
			expect(eventos[0]?.acao).toBe(AcaoDocumento.ABERTURA)
		})

		it('guarda a finalidade declarada no download — é o que o administrador vai ler', async () => {
			const repo = repositorio()
			await repo.registrar({
				documentoId: DOCUMENTO,
				usuarioId: USUARIO,
				acao: AcaoDocumento.DOWNLOAD,
				finalidade: FinalidadeDownload.OUTRO,
				descricao: 'conferir o endereço com a certidão',
			})

			const [evento] = await repo.listarPorDocumento(DOCUMENTO)
			expect(evento?.finalidade).toBe(FinalidadeDownload.OUTRO)
			expect(evento?.descricao).toBe('conferir o endereço com a certidão')
		})

		it('acumula, não substitui', async () => {
			const repo = repositorio()
			for (const acao of [AcaoDocumento.ABERTURA, AcaoDocumento.ABERTURA, AcaoDocumento.DOWNLOAD]) {
				await repo.registrar({
					documentoId: DOCUMENTO,
					usuarioId: USUARIO,
					acao,
					// `DOWNLOAD` exige finalidade — o mesmo CHECK que a tabela impõe.
					finalidade: acao === AcaoDocumento.DOWNLOAD ? FinalidadeDownload.ENVIAR_CAIXA : null,
					descricao: null,
				})
			}

			expect(await repo.listarPorDocumento(DOCUMENTO)).toHaveLength(3)
		})
	})
}

contrato('Mock', () => new MockEventoDocumentoRepository())

contrato(
	'Drizzle',
	() => new DrizzleEventoDocumentoRepository(),
	async () => {
		await truncar(TABELAS)
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE)
		await semearNegociacao(UNIDADE)
		await db.insert(documentoTable).values({
			id: DOCUMENTO,
			clienteId: CLIENTE_ID,
			negociacaoId: NEGOCIACAO_ID,
			tipo: 'RG_CPF',
			origem: 'WHATSAPP',
			nomeArquivo: 'rg.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
			tentativa: 1,
			anexadoPor: CORRETOR_ID,
		})
	},
)

afterAll(async () => {
	await truncar(TABELAS)
})
