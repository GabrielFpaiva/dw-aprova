import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Financeiro } from '@financeiro/entities'
import { EtapaFinanceiro, FormaDePagamento } from '@financeiro/enums'
import { INSTANCE_REGISTRY as FINANCEIRO } from '@financeiro/registry'
import { FinanceiroRepository } from '@financeiro/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO } from '@negociacao/registry'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { negociacao } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarProcessoCompleto,
	eventosDe,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq } from 'drizzle-orm'
import { ZodError } from 'zod'
import {
	EncerrarFinanceiro,
	ObterFinanceiro,
	RegistrarNotaEmitida,
	RegistrarPagamento,
	RegistrarPagamentoDaPrefeitura,
} from './index'

const como = (papel: Papel, id: string = randomUUID()): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'quem@dwimoveisjp.com.br', papel },
})
const gerente = como(Papel.GERENTE, ADMIN_ID)
const financeiro = como(Papel.FINANCEIRO)
const corretor = como(Papel.CORRETOR, CORRETOR_ID)
const correspondente = como(Papel.CORRESPONDENTE, CORRESPONDENTE_ID)

const nota = { numero: 'NFS-e 457', emitidaEm: '2026-09-25', valor: '4500' }
const pagamento = { pagoEm: '2026-09-28', valor: '4500.00', forma: FormaDePagamento.TRANSFERENCIA }

describe('financeiro · usecases', () => {
	let bed: TestBed
	let negociacaoId: string
	let clienteId: string

	const usecase = <T>(token: new (...args: never[]) => T): T => bed.resolve<T>(token)
	const obter = (quem = gerente, id = negociacaoId) => usecase(ObterFinanceiro).execute({ id }, quem)
	const prefeitura = (quem = gerente, id = negociacaoId) =>
		usecase(RegistrarPagamentoDaPrefeitura).execute({ id, pagoEm: '2026-09-20' }, quem)
	const emitirNota = (quem = gerente) =>
		usecase(RegistrarNotaEmitida).execute({ id: negociacaoId, ...nota }, quem)
	const pagar = (quem = gerente) =>
		usecase(RegistrarPagamento).execute({ id: negociacaoId, ...pagamento }, quem)
	const encerrar = (quem = gerente) => usecase(EncerrarFinanceiro).execute({ id: negociacaoId }, quem)

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, NEGOCIACAO, FINANCEIRO],
			tables: TABELAS,
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		const { n, c, p } = await criarProcessoCompleto({
			correspondenteId: CORRESPONDENTE_ID,
			corretorId: CORRETOR_ID,
			processo: { etapa: 'CONFORME', encerradoEm: new Date() },
		})
		negociacaoId = n.id
		clienteId = c.id
		await bed
			.resolve<FinanceiroRepository>(FinanceiroRepository)
			.salvar(Financeiro.abrir({ negociacaoId: n.id, processoId: p.id }))
	})
	afterAll(() => bed.destroy())

	it('o Gerente registra as quatro etapas em ordem, e cada uma deixa evento no cliente', async () => {
		expect((await prefeitura()).etapa).toBe(EtapaFinanceiro.PREFEITURA_PAGOU)
		expect((await emitirNota()).etapa).toBe(EtapaFinanceiro.NOTA_EMITIDA)
		expect((await pagar()).etapa).toBe(EtapaFinanceiro.PAGAMENTO_EFETUADO)
		const fim = await encerrar()

		expect(fim).toMatchObject({
			negociacaoId,
			etapa: EtapaFinanceiro.ENCERRADO,
			prefeituraPagouEm: '2026-09-20',
			nota: { numero: 'NFS-e 457', emitidaEm: '2026-09-25', valor: '4500.00' },
			pagamento: { pagoEm: '2026-09-28', valor: '4500.00', forma: FormaDePagamento.TRANSFERENCIA },
		})
		expect(fim.encerradoEm).toBeInstanceOf(Date)
		expect(await obter()).toEqual(fim)

		for (const [acao, dados] of [
			['registrar_pagamento_da_prefeitura', { etapa: 'PREFEITURA_PAGOU' }],
			['registrar_nota_emitida', { etapa: 'NOTA_EMITIDA', valor: '4500.00' }],
			['registrar_pagamento', { etapa: 'PAGAMENTO_EFETUADO', valor: '4500.00', forma: 'TRANSFERENCIA' }],
			['encerrar_financeiro', { etapa: 'ENCERRADO' }],
		] as const) {
			expect((await eventosDe(acao))[0]).toMatchObject({
				entidade: 'financeiro',
				entidadeId: fim.id,
				clienteId,
				autorId: ADMIN_ID,
				autorPapel: 'GERENTE',
				dados,
			})
		}
	})

	it('o financeiro registra como o Gerente, e o evento guarda o papel dele', async () => {
		await prefeitura(financeiro)
		await emitirNota(financeiro)

		expect((await obter(financeiro)).etapa).toBe(EtapaFinanceiro.NOTA_EMITIDA)
		expect((await eventosDe('registrar_nota_emitida'))[0]).toMatchObject({
			autorId: financeiro.usuario.id,
			autorPapel: 'FINANCEIRO',
		})
	})

	it('corretor, correspondente e cliente não registram (decisão 10: registra o Gerente)', async () => {
		for (const quem of [corretor, correspondente, como(Papel.CLIENTE)]) {
			expect((await erroDe(prefeitura(quem))).code).toBe('NAO_AUTORIZADO')
		}
		expect((await obter()).etapa).toBe(EtapaFinanceiro.AGUARDANDO_PREFEITURA)
	})

	it('Gerente e financeiro veem qualquer um; corretor e correspondente, só o da negociação deles', async () => {
		for (const quem of [gerente, financeiro, corretor, correspondente]) {
			expect((await obter(quem)).etapa).toBe(EtapaFinanceiro.AGUARDANDO_PREFEITURA)
		}
		for (const quem of [como(Papel.CORRETOR, OUTRO_CORRETOR), como(Papel.CORRESPONDENTE)]) {
			expect((await erroDe(obter(quem))).code).toBe('FINANCEIRO_NAO_ENCONTRADO')
		}
		expect((await erroDe(obter(como(Papel.CLIENTE)))).code).toBe('NAO_AUTORIZADO')
	})

	it('negociação sem financeiro, ou que não existe, responde não encontrado', async () => {
		const { n } = await criarProcessoCompleto({
			correspondenteId: CORRESPONDENTE_ID,
			corretorId: CORRETOR_ID,
		})

		expect((await erroDe(obter(gerente, n.id))).code).toBe('FINANCEIRO_NAO_ENCONTRADO')
		expect((await erroDe(prefeitura(gerente, n.id))).code).toBe('FINANCEIRO_NAO_ENCONTRADO')
		expect((await erroDe(obter(gerente, randomUUID()))).code).toBe('FINANCEIRO_NAO_ENCONTRADO')
	})

	it('etapa fora de ordem é recusada, sem evento', async () => {
		expect((await erroDe(emitirNota())).code).toBe('TRANSICAO_DE_FINANCEIRO_INVALIDA')
		await prefeitura()
		expect((await erroDe(prefeitura())).code).toBe('TRANSICAO_DE_FINANCEIRO_INVALIDA')

		expect(await eventosDe('registrar_nota_emitida')).toHaveLength(0)
		expect(await eventosDe('registrar_pagamento_da_prefeitura')).toHaveLength(1)
	})

	it('valor e data fora da regra voltam como financeiro inválido', async () => {
		await prefeitura()
		const invalida = await erroDe(
			usecase(RegistrarNotaEmitida).execute({ id: negociacaoId, ...nota, valor: '0' }, gerente),
		)
		expect(invalida.code).toBe('FINANCEIRO_INVALIDO')
		expect((await obter()).etapa).toBe(EtapaFinanceiro.PREFEITURA_PAGOU)
	})

	/** O `varchar(60)` conta caracteres: 60 emojis gravam, e o `max` do input não os conta em dobro. */
	it('número da nota com 60 emojis grava; com 61, volta inválido', async () => {
		await prefeitura()
		const longa = await erroDe(
			usecase(RegistrarNotaEmitida).execute({ id: negociacaoId, ...nota, numero: '🧾'.repeat(61) }, gerente),
		)
		expect(longa).toBeInstanceOf(ZodError)
		expect((await obter()).etapa).toBe(EtapaFinanceiro.PREFEITURA_PAGOU)

		const registrado = await usecase(RegistrarNotaEmitida).execute(
			{ id: negociacaoId, ...nota, numero: '🧾'.repeat(60) },
			gerente,
		)
		expect(registrado.nota?.numero).toBe('🧾'.repeat(60))
	})

	it('negociação cancelada depois da conformidade: ainda se lê, mas não anda mais', async () => {
		await db
			.update(negociacao)
			.set({
				etapa: 'CANCELADA',
				encerradaEm: new Date(),
				acessoCorretorAte: new Date(),
				motivoEncerramento: 'Desistiu',
			})
			.where(eq(negociacao.id, negociacaoId))

		expect((await erroDe(prefeitura())).code).toBe('NEGOCIACAO_ENCERRADA')
		expect((await obter()).etapa).toBe(EtapaFinanceiro.AGUARDANDO_PREFEITURA)
	})

	it('negociação com o imóvel já entregue segue no financeiro', async () => {
		await db
			.update(negociacao)
			.set({ etapa: 'IMOVEL_ENTREGUE', encerradaEm: new Date(), acessoCorretorAte: new Date() })
			.where(eq(negociacao.id, negociacaoId))

		expect((await prefeitura()).etapa).toBe(EtapaFinanceiro.PREFEITURA_PAGOU)
	})

	it('dois registros da mesma etapa ao mesmo tempo: um passa, o outro vê a etapa já avançada', async () => {
		const resultados = await Promise.allSettled([prefeitura(), prefeitura(financeiro)])

		expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)
		const [falha] = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
		expect((falha?.reason as { code?: string } | undefined)?.code).toBe('TRANSICAO_DE_FINANCEIRO_INVALIDA')
		expect(await eventosDe('registrar_pagamento_da_prefeitura')).toHaveLength(1)
	})
})
