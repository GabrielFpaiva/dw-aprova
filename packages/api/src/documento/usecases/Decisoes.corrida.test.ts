import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { acessoDocumento, negociacao as negociacaoTable } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { Solicitacao } from '@solicitacao/entities'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import { INSTANCE_REGISTRY as SOLICITACAO_REGISTRY } from '@solicitacao/registry'
import { SolicitacaoRepository } from '@solicitacao/repositories'
import { AprovarSolicitacao, CancelarSolicitacao, RecusarSolicitacao } from '@solicitacao/usecases'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	semearCliente,
	semearEquipeCompleta,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { AprovarDocumento } from './AprovarDocumento'
import { DevolverDocumento } from './DevolverDocumento'

const admin = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}

describe('decisões concorrentes · Postgres', () => {
	let bed: TestBed
	let negociacaoId: string
	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				CLIENTE_REGISTRY,
				DOCUMENTO_REGISTRY,
				ESTOQUE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				SOLICITACAO_REGISTRY,
				SHARED_REGISTRY,
			],
			tables: TABELAS,
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		await semearCliente()
		const unidade = await semearUnidade(crypto.randomUUID())
		negociacaoId = await semearNegociacao(unidade)
		await db
			.update(negociacaoTable)
			.set({ correspondenteId: CORRESPONDENTE_ID })
			.where(eq(negociacaoTable.id, negociacaoId))
	})
	afterAll(async () => {
		await bed.destroy()
	})

	it('aprovar e devolver não sobrescrevem a decisão vencedora', async () => {
		const repo = bed.resolve<DocumentoRepository>(DocumentoRepository)
		const documento = Documento.criar({
			clienteId: CLIENTE_ID,
			negociacaoId,
			tipo: TipoDocumento.RG_CPF,
			origem: OrigemDocumento.WHATSAPP,
			nomeArquivo: 'rg.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
			anexadoPor: CORRETOR_ID,
			tentativa: 1,
		})
		documento.confirmarEnvio()
		await repo.save(documento)
		const id = documento.id.value
		const resultados = await Promise.allSettled([
			bed.resolve<AprovarDocumento>(AprovarDocumento).execute({ id }, correspondente),
			bed.resolve<DevolverDocumento>(DevolverDocumento).execute({ id, motivo: 'ilegível' }, admin),
		])
		const ganhos = resultados.filter(r => r.status === 'fulfilled')
		expect(ganhos).toHaveLength(1)
		const perdas = resultados.filter(r => r.status === 'rejected')
		expect(perdas).toHaveLength(1)
		expect(perdas[0]?.reason.code).toBe('TRANSICAO_DE_DOCUMENTO_INVALIDA')
		const persistido = await repo.findById(id)
		expect(persistido?.situacao).toBe(ganhos[0]?.value.situacao)
		expect(persistido?.revisadoPor?.value).toBe(
			persistido?.situacao === SituacaoDocumento.APROVADO ? CORRESPONDENTE_ID : ADMIN_ID,
		)
	})

	for (const concorrente of ['aprovar', 'recusar', 'cancelar'] as const) {
		it(`aprovar vs ${concorrente}: uma decisão e concessão consistente`, async () => {
			const repo = bed.resolve<SolicitacaoRepository>(SolicitacaoRepository)
			const solicitacao = Solicitacao.criar({
				negociacaoId,
				tipo: TipoSolicitacao.LIBERACAO_DE_ACESSO,
				solicitanteId: CORRETOR_ID,
				motivo: 'conferir cadastro',
				unidadeNovaId: null,
			})
			await repo.save(solicitacao)
			const id = solicitacao.id.value
			const segunda = () =>
				concorrente === 'aprovar'
					? bed.resolve<AprovarSolicitacao>(AprovarSolicitacao).execute({ id }, admin)
					: concorrente === 'recusar'
						? bed
								.resolve<RecusarSolicitacao>(RecusarSolicitacao)
								.execute({ id, motivo: 'sem necessidade' }, admin)
						: bed.resolve<CancelarSolicitacao>(CancelarSolicitacao).execute({ id }, corretor)
			const resultados = await Promise.allSettled([
				bed.resolve<AprovarSolicitacao>(AprovarSolicitacao).execute({ id }, admin),
				segunda(),
			])
			expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)
			const perdas = resultados.filter(r => r.status === 'rejected')
			expect(perdas).toHaveLength(1)
			expect(perdas[0]?.reason.code).toBe('SOLICITACAO_JA_DECIDIDA')
			const persistido = await repo.findById(id)
			const concessoes = await db
				.select()
				.from(acessoDocumento)
				.where(eq(acessoDocumento.negociacaoId, negociacaoId))
			expect(concessoes).toHaveLength(persistido?.estado === EstadoSolicitacao.APROVADA ? 1 : 0)
		})
	}
})
