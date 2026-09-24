import { Unidade } from '@estoque/entities'
import { INSTANCE_REGISTRY as ESTOQUE } from '@estoque/registry'
import { UnidadeRepository } from '@estoque/repositories'
import { INSTANCE_REGISTRY as FINANCIAMENTO } from '@financiamento/registry'
import { Interesse } from '@interesse/entities'
import { DrizzleInteresseRepository } from '@interesse/repositories'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY as NEGOCIACAO } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { unidade, usuario } from '@shared/db/drizzle/schema'
import { eq } from 'drizzle-orm'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRETOR_ID,
	EMPREENDIMENTO_ID,
	OUTRO_CORRETOR,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
} from './semear'
import { TestBed, type TestMode } from './TestBed'

export const correspondente = {
	usuario: { id: OUTRO_CORRETOR, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
export const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
/** Hub sem admin: o Dono vê, não opera (decisão 11). Fica para as leituras (ObterProcesso/ListarProcessos). */
export const dono = { usuario: { id: ADMIN_ID, email: 'dono@dw.com', papel: Papel.DONO } }
export const valores = {
	valorUnidade: '180000.00',
	rendaConsiderada: '3500.00',
	entrada: '10000.00',
	subsidio: '30000.00',
	fgts: '0.00',
	valorFinanciado: '145000.00',
	prazoMeses: 420,
	parcelaEstimada: '850.00',
}
export async function prepararFinanciamento(mode: TestMode = 'integration') {
	const bed = await TestBed.create(mode, {
		registries: [FINANCIAMENTO, NEGOCIACAO, ESTOQUE],
		tables: TABELAS,
	})
	await bed.reset()
	const ns = bed.resolve<NegociacaoRepository>(NegociacaoRepository)
	const us = bed.resolve<UnidadeRepository>(UnidadeRepository)
	const unidadeId = crypto.randomUUID()
	const i = Interesse.criar({ clienteId: CLIENTE_ID, unidadeId, corretorId: CORRETOR_ID })
	if (mode !== 'mock') {
		await semearCorretores()
		await semearCliente()
		await semearUnidade(unidadeId)
		await db.update(usuario).set({ papel: Papel.CORRESPONDENTE }).where(eq(usuario.id, OUTRO_CORRETOR))
		await db.update(unidade).set({ estado: 'EM_NEGOCIACAO' }).where(eq(unidade.id, unidadeId))
		await new DrizzleInteresseRepository().save(i)
	} else {
		const u = Unidade.restore({
			id: unidadeId,
			empreendimentoId: EMPREENDIMENTO_ID,
			bloco: 'A',
			numero: '101',
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
			estado: 'EM_NEGOCIACAO' as Unidade['estado'],
			motivoBloqueio: null,
		})
		await us.save(u)
	}
	const n = Negociacao.criar({
		clienteId: CLIENTE_ID,
		unidadeId,
		corretorId: CORRETOR_ID,
		correspondenteId: OUTRO_CORRETOR,
		interesseId: i.id.value,
	})
	await ns.save(n)
	return { bed, n, ns, us }
}
