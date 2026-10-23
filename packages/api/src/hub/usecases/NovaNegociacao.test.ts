import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { jornada, lead } from '@shared/db/drizzle/schema'
import { MockProvaDeVidaProvider, ProvaDeVidaProvider } from '@shared/provaDeVida'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarInteresse,
	criarNegociacao,
	criarUnidade,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { NovaNegociacao } from './NovaNegociacao'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

/**
 * A porta da identidade de mentira, desligada por padrão: estes testes são do Hub de antes da frente 4 da task 29. O
 * caso da pré-aprovação liga a Didit e confere a trava do app.
 */
const PROVA_DE_VIDA = {
	mock: [{ token: ProvaDeVidaProvider, instance: MockProvaDeVidaProvider }],
	integration: [{ token: ProvaDeVidaProvider, instance: MockProvaDeVidaProvider }],
	real: [{ token: ProvaDeVidaProvider, instance: MockProvaDeVidaProvider }],
}

describe('hub · B07 nova negociação', () => {
	let bed: TestBed
	let empreendimentoId: string
	let proximo = 0
	const ler = (clienteId: string, ctx = corretor) =>
		bed.resolve<NovaNegociacao>(NovaNegociacao).execute({ clienteId }, ctx)

	const unidade = (dados: Record<string, unknown> = {}) =>
		criarUnidade(empreendimentoId, {
			bloco: 'T2',
			numero: String(410 + proximo++),
			andar: 4,
			quartos: 3,
			metragem: '76.00',
			valor: '334000.00',
			...dados,
		})

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, PROVA_DE_VIDA],
			tables: TABELAS,
		})
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		bed.resolve<MockProvaDeVidaProvider>(ProvaDeVidaProvider).configurado = false
		empreendimentoId = (await criarEmpreendimento({ nome: 'Reserva do Vale' })).id
		proximo = 0
	})

	afterAll(() => bed.destroy())

	/** #343 (gerente opera como corretor): o Gerente passa da checagem de papel; o correspondente segue de fora. */
	it('o Gerente passa da checagem de papel, e o correspondente é recusado', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Thiago Souza' })

		const doGerente = await tryCatchAsync(() => ler(cliente.id, gerente))
		expect((doGerente.error as BaseError | null)?.code).not.toBe('NAO_AUTORIZADO')

		const doCorrespondente = await tryCatchAsync(() =>
			ler(cliente.id, { usuario: { id: CORRESPONDENTE_ID, email: 'c@dw.com', papel: Papel.CORRESPONDENTE } }),
		)
		expect((doCorrespondente.error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('cliente de outra carteira responde não encontrado, e não "sem permissão"', async () => {
		const deOutro = await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'De outro' })

		const { error } = await tryCatchAsync(() => ler(deOutro.id))

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	it('lista os interesses ativos do cliente, com a unidade descrita', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Thiago Souza' })
		const u = await unidade()
		await criarInteresse({
			clienteId: cliente.id,
			unidadeId: u.id,
			corretorId: CORRETOR_ID,
			estado: 'UNIDADE_ESCOLHIDA',
		})

		const { cliente: nome, opcoes } = await ler(cliente.id)

		expect(nome).toBe('Thiago Souza')
		expect(opcoes).toHaveLength(1)
		expect(opcoes[0]?.unidade).toBe('Reserva do Vale · T2 · 410')
		expect(opcoes[0]?.andar).toBe(4)
		expect(opcoes[0]?.quartos).toBe(3)
		expect(opcoes[0]?.disponivel).toBe(true)
	})

	it('unidade já em negociação de outro cliente sai marcada como indisponível', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Thiago Souza' })
		const disputada = await unidade()
		await criarInteresse({
			clienteId: cliente.id,
			unidadeId: disputada.id,
			corretorId: CORRETOR_ID,
			estado: 'UNIDADE_ESCOLHIDA',
		})
		const outro = await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'Chegou antes' })
		await criarNegociacao({ clienteId: outro.id, unidadeId: disputada.id, corretorId: OUTRO_CORRETOR })

		const { opcoes } = await ler(cliente.id)

		expect(opcoes[0]?.disponivel).toBe(false)
		expect(opcoes[0]?.motivo).toBe('Em negociação com outro cliente')
	})

	it('interesse em que o cliente ainda não escolheu a unidade sai indisponível, com o motivo', async () => {
		// Anexo B, item 2: a B07 pré-marcava um interesse em RECEBIDO e o "Confirmar bloqueio" dava 409.
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Thiago Souza' })
		for (const estado of ['RECEBIDO', 'CONTATO_REALIZADO', 'VISITA_AGENDADA'] as const) {
			await criarInteresse({
				clienteId: cliente.id,
				unidadeId: (await unidade()).id,
				corretorId: CORRETOR_ID,
				estado,
			})
		}

		const { opcoes } = await ler(cliente.id)

		expect(opcoes).toHaveLength(3)
		for (const opcao of opcoes) {
			expect(opcao.disponivel).toBe(false)
			expect(opcao.motivo).toBe('Cliente ainda não escolheu')
		}
	})

	/**
	 * O Gerente tirou de venda o empreendimento depois do interesse: o `IniciarNegociacao` recusa, e a
	 * B07 diz antes (decisões da supertask de 29/09, item 3).
	 */
	it('unidade de empreendimento fora de venda sai indisponível, com o motivo', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Thiago Souza' })
		const oculto = await criarEmpreendimento({ nome: 'Alto da Serra', publicado: false })
		await criarInteresse({
			clienteId: cliente.id,
			unidadeId: (await criarUnidade(oculto.id, { bloco: 'A', numero: '101' })).id,
			corretorId: CORRETOR_ID,
			estado: 'UNIDADE_ESCOLHIDA',
		})

		const { opcoes } = await ler(cliente.id)

		expect(opcoes).toEqual([expect.objectContaining({ disponivel: false, motivo: 'Fora de venda' })])
	})

	/**
	 * Anexo B, item 19: a B07 deixava confirmar, e a API passou a recusar com CREDITO_NAO_LIBERADO. Desde
	 * a task 58 só a jornada bloqueada pelo bureau (antes disso) trava; a parada em `CPF_INFORMADO`, não.
	 */
	it('com a jornada bloqueada, nenhuma unidade é escolhível; parada em CPF_INFORMADO, sim', async () => {
		for (const [estado, motivo] of [
			['BLOQUEADO_CORRETOR', 'Lead não liberado'],
			['CPF_INFORMADO', null],
		] as const) {
			const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: `Cliente ${estado}` })
			await db.insert(jornada).values({ id: randomUUID(), clienteId: cliente.id, estado })
			await criarInteresse({
				clienteId: cliente.id,
				unidadeId: (await unidade()).id,
				corretorId: CORRETOR_ID,
				estado: 'UNIDADE_ESCOLHIDA',
			})

			const { opcoes } = await ler(cliente.id)

			expect(opcoes[0]?.disponivel).toBe(motivo === null)
			expect(opcoes[0]?.motivo).toBe(motivo)
		}
	})

	/** Task 29, frente 4 (decisão 4, plano P5): a B07 diz o mesmo que o `exigirCreditoLiberado`. */
	it('o cliente do app sem a pré-aprovação, com a Didit, não tem unidade escolhível', async () => {
		bed.resolve<MockProvaDeVidaProvider>(ProvaDeVidaProvider).configurado = true
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Do app', origem: 'APP' })
		await db.insert(jornada).values({ id: randomUUID(), clienteId: cliente.id, estado: 'EM_ANALISE' })
		await criarInteresse({
			clienteId: cliente.id,
			unidadeId: (await unidade()).id,
			corretorId: CORRETOR_ID,
			estado: 'UNIDADE_ESCOLHIDA',
		})

		const lida = await ler(cliente.id)

		expect(lida.preAprovacaoPendente).toBe(true)
		expect(lida.opcoes[0]).toMatchObject({ disponivel: false, motivo: 'Pré-aprovação do app pendente' })
	})

	/**
	 * Review do Codex na #299: o cliente do app de antes, parado no bloqueio do bureau, cai primeiro na trava do bureau
	 * (`exigirCreditoLiberado`, sem o motivo da pré-aprovação). A B07 diz o mesmo, e não manda revisar a pré-aprovação.
	 */
	it('o cliente do app bloqueado pelo bureau, com a Didit, diz o lead e não a pré-aprovação', async () => {
		bed.resolve<MockProvaDeVidaProvider>(ProvaDeVidaProvider).configurado = true
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Do app, antigo', origem: 'APP' })
		await db.insert(jornada).values({ id: randomUUID(), clienteId: cliente.id, estado: 'BLOQUEADO_CORRETOR' })
		await criarInteresse({
			clienteId: cliente.id,
			unidadeId: (await unidade()).id,
			corretorId: CORRETOR_ID,
			estado: 'UNIDADE_ESCOLHIDA',
		})

		const lida = await ler(cliente.id)

		expect(lida.preAprovacaoPendente).toBe(false)
		expect(lida.opcoes[0]).toMatchObject({ disponivel: false, motivo: 'Lead não liberado' })
	})

	/**
	 * Task 60: o lead é a porta de entrada de todo cliente e não trava mais a negociação (da task 18 à 60,
	 * o lead vivo esperava a liberação).
	 */
	it('com lead vivo, a unidade escolhida é escolhível', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Lead do Hub', origem: 'HUB' })
		await db.insert(lead).values({ id: randomUUID(), clienteId: cliente.id, estado: 'CONTATO_REALIZADO' })
		await criarInteresse({
			clienteId: cliente.id,
			unidadeId: (await unidade()).id,
			corretorId: CORRETOR_ID,
			estado: 'UNIDADE_ESCOLHIDA',
		})

		const { opcoes } = await ler(cliente.id)

		expect(opcoes[0]).toMatchObject({ disponivel: true, motivo: null })
	})

	/**
	 * Review da #133: o bloqueio permanente da unidade fala antes do crédito. Com o lead não liberado,
	 * a unidade vendida ou em negociação de outro cliente saía com o motivo da liberação, e o
	 * corretor esperaria uma liberação que não a destravaria. Desde a task 60 só a jornada bloqueada
	 * pelo bureau deixa o lead por liberar.
	 */
	it('com o lead não liberado, a unidade vendida ou em outra negociação diz o motivo dela', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Thiago Souza' })
		await db.insert(jornada).values({ id: randomUUID(), clienteId: cliente.id, estado: 'BLOQUEADO_CORRETOR' })
		await db.insert(lead).values({ id: randomUUID(), clienteId: cliente.id, estado: 'NOVO' })
		const vendida = await unidade({ estado: 'VENDIDA' })
		const disputada = await unidade()
		for (const u of [vendida, disputada])
			await criarInteresse({
				clienteId: cliente.id,
				unidadeId: u.id,
				corretorId: CORRETOR_ID,
				estado: 'UNIDADE_ESCOLHIDA',
			})
		const outro = await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'Chegou antes' })
		await criarNegociacao({ clienteId: outro.id, unidadeId: disputada.id, corretorId: OUTRO_CORRETOR })

		const { opcoes } = await ler(cliente.id)
		const motivoDe = (unidadeId: string) => opcoes.find(o => o.unidadeId === unidadeId)?.motivo

		expect(motivoDe(vendida.id)).toBe('Vendida')
		expect(motivoDe(disputada.id)).toBe('Em negociação com outro cliente')
	})

	it('interesse encerrado não é opção', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Thiago Souza' })
		await criarInteresse({
			clienteId: cliente.id,
			unidadeId: (await unidade()).id,
			corretorId: CORRETOR_ID,
			estado: 'NAO_SELECIONADO',
		})

		const { opcoes } = await ler(cliente.id)

		expect(opcoes).toHaveLength(0)
	})

	it('a unidade bloqueada pelo administrador também sai indisponível', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Thiago Souza' })
		const bloqueada = await unidade({ estado: 'BLOQUEADA', motivoBloqueio: 'reforma' })
		await criarInteresse({
			clienteId: cliente.id,
			unidadeId: bloqueada.id,
			corretorId: CORRETOR_ID,
			estado: 'UNIDADE_ESCOLHIDA',
		})

		const { opcoes } = await ler(cliente.id)

		expect(opcoes[0]?.disponivel).toBe(false)
		expect(opcoes[0]?.motivo).toBe('Bloqueada')
	})
})
