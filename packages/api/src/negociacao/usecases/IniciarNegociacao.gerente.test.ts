import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { PreferenciaAndar } from '@estoque/enums'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { INSTANCE_REGISTRY } from '@negociacao/registry'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { pool } from '@shared/db/drizzle/client'
import { cliente, interesse, negociacao, usuario, visita } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarInteresse,
	criarUnidade,
	criarVisita,
	eventosDe,
	semearContaDeAcesso,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { INSTANCE_REGISTRY as VISITA_REGISTRY } from '@visita/registry'
import { eq } from 'drizzle-orm'
import { AbrirNegociacaoDireta } from './AbrirNegociacaoDireta'
import { IniciarNegociacao } from './IniciarNegociacao'

const OUTRA_GERENTE = '6b3d8e25-1f4a-4c97-8d60-7e2a9b5c1f38'
const gerente: AuthenticatedUser = { id: ADMIN_ID, email: 'admin@dwimoveisjp.com.br', papel: Papel.GERENTE }
const outraGerente: AuthenticatedUser = {
	id: OUTRA_GERENTE,
	email: 'gerente2@dwimoveisjp.com.br',
	papel: Papel.GERENTE,
}
const como = (u: AuthenticatedUser): ExecutionContext => ({ usuario: u })

/** CPF válido a cada chamada: o `criarCliente` monta um que a entidade recusa ao ler (o molde do `AceitarLead.corrida.test`). */
let sequencia = 500_000_000
const cpfValido = () => {
	sequencia += 7919
	const base = String(sequencia).padStart(9, '0').slice(-9).split('').map(Number)
	const digito = (numeros: number[]) => {
		const soma = numeros.reduce((total, n, i) => total + n * (numeros.length + 1 - i), 0)
		const resto = (soma * 10) % 11
		return resto === 10 ? 0 : resto
	}
	const primeiro = digito(base)
	return [...base, primeiro, digito([...base, primeiro])].join('')
}

const corretorDo = async (tabela: typeof cliente | typeof interesse | typeof visita, id: string) =>
	(await db.select({ c: tabela.corretorId }).from(tabela).where(eq(tabela.id, id)))[0]?.c
const dadosDe = (evento: { dados: unknown } | undefined) => evento?.dados as Record<string, unknown>

/**
 * Task 118, D-4 e C-9: a gerente que inicia negociação de cliente sem corretor fica com o cliente, na mesma
 * transação, com os interesses vivos e as visitas agendadas dele sem dono. Integração: o `Mock*` não tem o
 * trigger da carteira nem move interesses.
 */
describe('IniciarNegociacao · gerente (task 118)', () => {
	let testBed: TestBed
	let iniciar: IniciarNegociacao
	let abrirDireta: AbrirNegociacaoDireta

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				INTERESSE_REGISTRY,
				ESTOQUE_REGISTRY,
				CLIENTE_REGISTRY,
				EQUIPE_REGISTRY,
				JORNADA_REGISTRY,
				LEAD_REGISTRY,
				CREDITO_REGISTRY,
				VISITA_REGISTRY,
			],
			tables: TABELAS,
		})
		iniciar = testBed.resolve(IniciarNegociacao)
		abrirDireta = testBed.resolve(AbrirNegociacaoDireta)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** O cliente, um interesse pronto numa unidade e, noutro prédio, um vivo com visita agendada; todos do `corretorId`. */
	const cenario = async (corretorId: string | null, unidadeId?: string) => {
		const c = await criarCliente({ cpf: cpfValido(), corretorId })
		const alvo = unidadeId ?? (await criarUnidade((await criarEmpreendimento()).id)).id
		const pronto = await criarInteresse({
			clienteId: c.id,
			unidadeId: alvo,
			corretorId,
			estado: 'UNIDADE_ESCOLHIDA',
		})
		const outroPredio = (await criarEmpreendimento()).id
		const outro = await criarInteresse({
			clienteId: c.id,
			unidadeId: null,
			empreendimentoId: outroPredio,
			preferenciaAndar: PreferenciaAndar.TERREO,
			corretorId,
		})
		const agendada = await criarVisita({
			interesseId: outro.id,
			clienteId: c.id,
			empreendimentoId: outroPredio,
			unidadeId: null,
			corretorId,
			inicioEm: new Date('2030-10-29T13:00:00.000Z'),
		})
		return { clienteId: c.id, prontoId: pronto.id, outroId: outro.id, visitaId: agendada.id }
	}

	it('cliente sem corretor: a negociação, o cliente, o interesse de origem e a visita agendada ficam com ela', async () => {
		const { clienteId, prontoId, outroId, visitaId } = await cenario(null)

		const { id } = await iniciar.execute({ interesseId: prontoId }, como(gerente))

		expect((await db.select().from(negociacao).where(eq(negociacao.id, id)))[0]?.corretorId).toBe(ADMIN_ID)
		expect(await corretorDo(cliente, clienteId)).toBe(ADMIN_ID)
		const [origem] = await db.select().from(interesse).where(eq(interesse.id, prontoId))
		expect(origem?.estado).toBe('CONVERTIDO')
		expect(origem?.corretorId).toBe(ADMIN_ID)
		// o outro vivo foi levado antes de o início encerrá-lo (o cliente escolheu esta unidade)
		const [outro] = await db.select().from(interesse).where(eq(interesse.id, outroId))
		expect(outro?.estado).toBe('NAO_SELECIONADO')
		expect(outro?.corretorId).toBe(ADMIN_ID)
		expect(await corretorDo(visita, visitaId)).toBe(ADMIN_ID)
		const [evento] = await eventosDe('iniciar_negociacao')
		expect(dadosDe(evento).clienteAssumido).toBe(true)
	})

	it('cliente com corretor: a negociação vai em nome dele, e o cliente não muda (#343)', async () => {
		const { clienteId, prontoId } = await cenario(CORRETOR_ID)

		const { id } = await iniciar.execute({ interesseId: prontoId }, como(gerente))

		expect((await db.select().from(negociacao).where(eq(negociacao.id, id)))[0]?.corretorId).toBe(CORRETOR_ID)
		expect(await corretorDo(cliente, clienteId)).toBe(CORRETOR_ID)
		const [evento] = await eventosDe('iniciar_negociacao')
		expect(dadosDe(evento)).not.toHaveProperty('clienteAssumido')
	})

	/**
	 * Pelo `AbrirNegociacaoDireta`, quem assume depende do caminho: com interesse novo, o `RegistrarInteresseDoCorretor`
	 * que ele compõe (e o início já acha o cliente com ela); com o vivo reaproveitado, o próprio início.
	 */
	describe('AbrirNegociacaoDireta', () => {
		it('com interesse novo: o registro assume o cliente, e a negociação nasce com ela', async () => {
			const c = await criarCliente({ cpf: cpfValido(), corretorId: null })
			const predio = (await criarEmpreendimento()).id

			const { id } = await abrirDireta.execute(
				{ clienteId: c.id, empreendimentoId: predio, preferenciaAndar: PreferenciaAndar.ULTIMO },
				como(gerente),
			)

			expect((await db.select().from(negociacao).where(eq(negociacao.id, id)))[0]?.corretorId).toBe(ADMIN_ID)
			expect(await corretorDo(cliente, c.id)).toBe(ADMIN_ID)
			expect(dadosDe((await eventosDe('registrar_interesse_do_corretor'))[0]).clienteAssumido).toBe(true)
			expect(dadosDe((await eventosDe('iniciar_negociacao'))[0])).not.toHaveProperty('clienteAssumido')
		})

		it('com o vivo reaproveitado: o início assume o cliente e o interesse', async () => {
			const c = await criarCliente({ cpf: cpfValido(), corretorId: null })
			const unidadeId = (await criarUnidade((await criarEmpreendimento()).id)).id
			const vivo = await criarInteresse({
				clienteId: c.id,
				unidadeId,
				corretorId: null,
				estado: 'CONTATO_REALIZADO',
			})

			const { id } = await abrirDireta.execute({ clienteId: c.id, unidadeId }, como(gerente))

			expect((await db.select().from(negociacao).where(eq(negociacao.id, id)))[0]?.corretorId).toBe(ADMIN_ID)
			expect(await corretorDo(cliente, c.id)).toBe(ADMIN_ID)
			expect(await corretorDo(interesse, vivo.id)).toBe(ADMIN_ID)
			expect(dadosDe((await eventosDe('iniciar_negociacao'))[0]).clienteAssumido).toBe(true)
		})
	})

	/**
	 * C-9b (#133): duas gerentes, dois clientes sem corretor, a mesma unidade. A trava de cada cliente não entra no
	 * círculo da unidade (são linhas diferentes), e o `atribuirCorretorSeVazio` só corre depois de a negociação ser
	 * desta transação: um vence, o outro recebe erro de negócio, e nenhum dos dois cai em deadlock (40P01).
	 */
	it('duas gerentes na mesma unidade, dois clientes sem corretor: uma vence, a outra recebe erro de negócio', async () => {
		await semearContaDeAcesso(OUTRA_GERENTE)
		await db
			.insert(usuario)
			.values({ id: OUTRA_GERENTE, nome: 'Outra Gerente', email: outraGerente.email, papel: Papel.GERENTE })
		const unidadeId = (await criarUnidade((await criarEmpreendimento()).id)).id
		const primeiro = await cenario(null, unidadeId)
		const segundo = await cenario(null, unidadeId)

		// o pool aquecido logo antes da corrida, como no `IniciarNegociacao.corrida.test` (task 104)
		const conexoes = await Promise.all([pool.connect(), pool.connect()])
		for (const conexao of conexoes) conexao.release()

		const resultados = await Promise.allSettled([
			iniciar.execute({ interesseId: primeiro.prontoId }, como(gerente)),
			iniciar.execute({ interesseId: segundo.prontoId }, como(outraGerente)),
		])

		const ganhou = resultados.findIndex(r => r.status === 'fulfilled')
		const perdeu = resultados.findIndex(r => r.status === 'rejected')
		expect(ganhou).not.toBe(-1)
		expect(perdeu).not.toBe(-1)
		const codigo = ((resultados[perdeu] as PromiseRejectedResult).reason as BaseError).code
		expect(['UNIDADE_JA_EM_NEGOCIACAO', 'UNIDADE_INDISPONIVEL']).toContain(codigo)

		const [vencedor, perdedor] = ganhou === 0 ? [primeiro, segundo] : [segundo, primeiro]
		const quemVenceu = ganhou === 0 ? ADMIN_ID : OUTRA_GERENTE
		expect(await corretorDo(cliente, vencedor.clienteId)).toBe(quemVenceu)
		// a perdedora desfez tudo, inclusive o cliente que teria assumido
		expect(await corretorDo(cliente, perdedor.clienteId)).toBeNull()
		expect(await db.select().from(negociacao)).toHaveLength(1)
	})
})
