import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY as IDENTIDADE_REGISTRY } from '@identidade/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY as PRE_ANALISE_REGISTRY } from '@pre-analise/registry'
import { INSTANCE_REGISTRY } from '@rotina/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import {
	cliente,
	eventoAuditoria,
	interesse,
	negociacao,
	notificacao,
	processoCaixa,
	regraOperacional,
} from '@shared/db/drizzle/schema'
import { EmailProvider, type MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import type { InstanceRegistry } from '@shared/types/Registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	eventosDe,
	NEGOCIACAO_ID,
	semearCliente,
	semearEquipeCompleta,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { INSTANCE_REGISTRY as TITULAR_REGISTRY } from '@titular/registry'
import { eq } from 'drizzle-orm'
import { RodarReenvio } from './RodarReenvio'
import { RodarRotinaDiaria } from './RodarRotinaDiaria'
import { SinalizarProcessoParado } from './SinalizarProcessoParado'

const DIA = 24 * 60 * 60 * 1000
/**
 * O "agora" da rotina fica 20 dias à frente do relógio real: tudo que o teste semeia agora já está
 * parado há 20 dias para ela, e um movimento "recente" é um evento gravado com data explícita.
 */
const AGORA = new Date(Date.now() + 20 * DIA)
const diasAntes = (dias: number) => new Date(AGORA.getTime() - dias * DIA)

class RelogioFixo extends Relogio {
	agora(): Date {
		return AGORA
	}
}

const RELOGIO_FIXO: InstanceRegistry = {
	mock: [{ token: Relogio, instance: RelogioFixo }],
	integration: [{ token: Relogio, instance: RelogioFixo }],
	real: [{ token: Relogio, instance: RelogioFixo }],
}

const sistema = { sistema: true as const }

let processoId: string

async function semearProcesso(): Promise<string> {
	const id = randomUUID()
	await db.insert(processoCaixa).values({
		id,
		negociacaoId: NEGOCIACAO_ID,
		etapa: 'EM_ANALISE',
		abertoPor: CORRESPONDENTE_ID,
		criadoEm: diasAntes(20),
		atualizadoEm: diasAntes(20),
	})
	return id
}

/** Um movimento da equipe em data escolhida — o que zera o relógio da parada. */
async function movimento(
	em: Date,
	{ entidade, entidadeId, clienteId }: { entidade: string; entidadeId: string; clienteId: string },
) {
	await db.insert(eventoAuditoria).values({
		id: randomUUID(),
		acao: 'registrar_simulacao',
		autorTipo: 'USUARIO',
		autorId: CORRESPONDENTE_ID,
		entidade,
		entidadeId,
		clienteId,
		dados: { etapa: 'EM_ANALISE' },
		em,
	})
}

function notificacoesDo(tipo: 'PROCESSO_PARADO' | 'CLIENTE_SEM_CONTATO') {
	return db.select().from(notificacao).where(eq(notificacao.tipo, tipo))
}

describe('rotinas periódicas', () => {
	let bed: TestBed
	let diaria: RodarRotinaDiaria
	let email: MockEmailProvider

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				TITULAR_REGISTRY,
				CLIENTE_REGISTRY,
				JORNADA_REGISTRY,
				DOCUMENTO_REGISTRY,
				IDENTIDADE_REGISTRY,
				INSTANCE_REGISTRY,
				RELOGIO_FIXO,
				// a decisão da identidade reavalia a pré-análise (task 106.5): os repositórios da escolha e dos fatos
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				FINANCIAMENTO_REGISTRY,
				PRE_ANALISE_REGISTRY,
			],
			tables: TABELAS,
		})
		diaria = bed.resolve(RodarRotinaDiaria)
		email = bed.resolve<MockEmailProvider>(EmailProvider)
	})

	beforeEach(async () => {
		await bed.reset()
		email.enviados.length = 0
		await semearEquipeCompleta()
		await semearCliente()
		await db
			.update(cliente)
			.set({ nome: 'Ana Paula Santos', corretorId: CORRETOR_ID, createdAt: diasAntes(20) })
			.where(eq(cliente.id, CLIENTE_ID))
		await semearNegociacao(await semearUnidade(randomUUID()))
		await db.update(negociacao).set({ correspondenteId: CORRESPONDENTE_ID })
		processoId = await semearProcesso()
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	describe('processo parado', () => {
		it('avisa o correspondente, com o texto do G02', async () => {
			const saida = await diaria.execute({}, sistema)

			expect(saida.processosParados).toBe(1)
			const [aviso] = await notificacoesDo('PROCESSO_PARADO')
			expect(aviso?.destinatarioId).toBe(CORRESPONDENTE_ID)
			expect(aviso?.titulo).toBe('Processo parado há 20 dias')
			expect(aviso?.descricao).toMatch(/^Ana Paula Santos · em análise desde \d{2}\/\d{2}$/)
			const [sinal] = await eventosDe('sinalizar_processo_parado')
			expect(sinal?.autorTipo).toBe('SISTEMA')
		})

		it('movimento dentro do prazo não avisa', async () => {
			await movimento(diasAntes(3), {
				entidade: 'processo_caixa',
				entidadeId: processoId,
				clienteId: CLIENTE_ID,
			})

			const saida = await diaria.execute({}, sistema)

			expect(saida.processosParados).toBe(0)
			expect(await notificacoesDo('PROCESSO_PARADO')).toEqual([])
		})

		it('processo encerrado não avisa', async () => {
			await db
				.update(processoCaixa)
				.set({ etapa: 'CONFORME', encerradoEm: new Date() })
				.where(eq(processoCaixa.id, processoId))

			expect((await diaria.execute({}, sistema)).processosParados).toBe(0)
		})

		it('o prazo vem de regra_operacional', async () => {
			await db.insert(regraOperacional).values({ processoParadoDias: 30 })

			expect((await diaria.execute({}, sistema)).processosParados).toBe(0)
		})
	})

	describe('cliente sem contato', () => {
		it('avisa o corretor quando a equipe não registra nada há mais do que o prazo', async () => {
			const saida = await diaria.execute({}, sistema)

			expect(saida.clientesSemContato).toBe(1)
			const [aviso] = await notificacoesDo('CLIENTE_SEM_CONTATO')
			expect(aviso?.destinatarioId).toBe(CORRETOR_ID)
			expect(aviso?.titulo).toBe('Cliente sem contato há 20 dias')
			expect(aviso?.descricao).toMatch(/^Ana Paula Santos · último registro em \d{2}\/\d{2}$/)
		})

		it('registro recente de alguém da equipe conta como contato', async () => {
			await movimento(diasAntes(2), {
				entidade: 'processo_caixa',
				entidadeId: processoId,
				clienteId: CLIENTE_ID,
			})

			expect((await diaria.execute({}, sistema)).clientesSemContato).toBe(0)
		})

		it('cliente sem funil vivo não avisa', async () => {
			await db.update(negociacao).set({ etapa: 'CANCELADA' })
			await db.update(interesse).set({ estado: 'NAO_SELECIONADO' })

			expect((await diaria.execute({}, sistema)).clientesSemContato).toBe(0)
		})
	})

	describe('uma vez por parada', () => {
		it('rodar duas vezes no mesmo dia gera um aviso só', async () => {
			await diaria.execute({}, sistema)
			const segunda = await diaria.execute({}, sistema)

			expect(segunda.processosParados).toBe(0)
			expect(segunda.clientesSemContato).toBe(0)
			expect(await notificacoesDo('PROCESSO_PARADO')).toHaveLength(1)
			expect(await notificacoesDo('CLIENTE_SEM_CONTATO')).toHaveLength(1)
		})

		it('o próprio sinal não conta como movimento', async () => {
			await diaria.execute({}, sistema)
			await diaria.execute({}, sistema)

			expect(await eventosDe('sinalizar_processo_parado')).toHaveLength(1)
		})

		it('movimento depois do sinal e nova parada geram outro aviso', async () => {
			await diaria.execute({}, sistema)
			await movimento(diasAntes(15), {
				entidade: 'processo_caixa',
				entidadeId: processoId,
				clienteId: CLIENTE_ID,
			})

			const depois = await diaria.execute({}, sistema)

			expect(depois.processosParados).toBe(1)
			expect(await notificacoesDo('PROCESSO_PARADO')).toHaveLength(2)
		})

		it('o mesmo sinal pedido duas vezes vira JA_SINALIZADO', async () => {
			const usecase = bed.resolve<SinalizarProcessoParado>(SinalizarProcessoParado)
			const pedido = { processoId, clienteId: CLIENTE_ID, desde: diasAntes(20), dias: 20 }

			await usecase.execute(pedido, sistema)
			const { error } = await tryCatchAsync(() => usecase.execute(pedido, sistema))

			expect((error as BaseError).code).toBe('JA_SINALIZADO')
			expect(await notificacoesDo('PROCESSO_PARADO')).toHaveLength(1)
		})
	})

	it('a rotina diária manda o resumo depois da detecção', async () => {
		const { preferenciaNotificacao } = await import('@shared/db/drizzle/schema')
		await db
			.insert(preferenciaNotificacao)
			.values({ usuarioId: CORRESPONDENTE_ID, frequencia: 'RESUMO_DIARIO' })

		const saida = await diaria.execute({}, sistema)

		expect(saida.resumos).toBe(1)
		const resumo = email.enviados.find(e => e.assunto === 'DW Hub · Resumo do dia')
		expect(resumo?.para).toBe('correspondente@dwimoveisjp.com.br')
		expect(resumo?.html).toContain('Processo parado há 20 dias')
	})

	it('sem e-mail configurado, a detecção roda mesmo assim e o resumo fica para depois', async () => {
		const { definirDespacho, DespachoDeNotificacoes } = await import('@shared/notificacao/despacho')
		definirDespacho(() => {
			throw new Error('Defina RESEND_API_KEY e RESEND_FROM_EMAIL para enviar e-mail')
		})
		try {
			const saida = await diaria.execute({}, sistema)

			expect(saida.processosParados).toBe(1)
			expect(saida.resumos).toBe(0)
			expect((await bed.resolve<RodarReenvio>(RodarReenvio).execute({}, sistema)).reenviados).toBe(0)
		} finally {
			definirDespacho(() => bed.resolve(DespachoDeNotificacoes))
		}
	})

	it('rotina não roda pela sessão de um usuário', async () => {
		const admin = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: Papel.GERENTE } }
		const { error } = await tryCatchAsync(() => diaria.execute({}, admin))
		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})

	it('o reenvio devolve quantos e-mails saíram', async () => {
		const saida = await bed.resolve<RodarReenvio>(RodarReenvio).execute({}, sistema)
		expect(saida).toEqual({ reenviados: 0 })
	})
})
