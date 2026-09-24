import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { eventoPedidoTitular, pedidoTitular } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarLead,
	criarNegociacao,
	criarPedidoTitular,
	criarProcesso,
	criarUnidade,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { RESPOSTA_COMPARTILHAMENTO } from '@titular/objects'
import { eq } from 'drizzle-orm'
import type { InjectionToken } from 'tsyringe-neo'
import { DetalheDoPedidoDoTitular, FilaDePedidosDoTitular, TitularesParaPedido } from './PedidosDoTitular'

const admin = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: QUEM_ATENDE_O_TITULAR[0] } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const AGORA = new Date('2026-09-23T15:00:00-03:00')
const DIA = 24 * 60 * 60 * 1000
const CONFIRMADO = { meioConfirmacao: 'CONTATO_CADASTRADO' as const, registradoPor: ADMIN_ID }

describe('hub · A15/A16 pedidos do titular', () => {
	let bed: TestBed

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		bed.container.register(Relogio as unknown as InjectionToken<Relogio>, {
			useValue: { agora: () => AGORA },
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	const fila = (input: object = {}, ctx: object = admin) =>
		bed.resolve<FilaDePedidosDoTitular>(FilaDePedidosDoTitular).execute(input, ctx)

	/** Um de cada: vencido, urgente, com folga, pausado, dois encerrados no mês e um no mês passado. */
	const semearFila = async () => {
		const ana = await criarCliente({ nome: 'Ana Paula Santos', cpf: '52998224725' })
		const marcos = await criarCliente({ nome: 'Marcos Vieira' })
		await criarLead({ clienteId: marcos.id })
		const c = ana.id

		const vencido = await criarPedidoTitular({
			clienteId: c,
			registradoPor: ADMIN_ID,
			recebidoEm: diasAtras(16, AGORA),
		})
		const urgente = await criarPedidoTitular({
			clienteId: marcos.id,
			...CONFIRMADO,
			tipo: 'ELIMINACAO',
			estado: 'EM_ANALISE',
			recebidoEm: diasAtras(13, AGORA),
		})
		const folga = await criarPedidoTitular({
			clienteId: c,
			...CONFIRMADO,
			tipo: 'CORRECAO',
			estado: 'IDENTIDADE_CONFIRMADA',
			recebidoEm: diasAtras(5, AGORA),
		})
		const pausado = await criarPedidoTitular({
			clienteId: c,
			estado: 'AGUARDANDO_TITULAR',
			estadoAntesDaPausa: 'RECEBIDO',
			pausadoEm: diasAtras(1, AGORA),
			registradoPor: ADMIN_ID,
			recebidoEm: diasAtras(3, AGORA),
		})
		const encerrado = (estado: 'RESPONDIDO' | 'RECUSADO', encerradoEm: Date) =>
			criarPedidoTitular({
				clienteId: c,
				...CONFIRMADO,
				estado,
				encerradoEm,
				respostaEmail: 'ENVIADO',
				motivoRecusa: estado === 'RECUSADO' ? 'OBRIGACAO_LEGAL' : null,
				recebidoEm: diasAtras(20, AGORA),
			})
		const respondido = await encerrado('RESPONDIDO', diasAtras(2, AGORA))
		const recusado = await encerrado('RECUSADO', diasAtras(5, AGORA))
		const doMesPassado = await encerrado('RESPONDIDO', new Date('2026-08-20T12:00:00-03:00'))
		return { vencido, urgente, folga, pausado, respondido, recusado, doMesPassado }
	}

	it('ordena pelo prazo: correndo, depois pausados, depois encerrados do mais recente', async () => {
		const p = await semearFila()
		const { pedidos } = await fila()

		expect(pedidos.map(x => x.id)).toEqual([
			p.vencido.id,
			p.urgente.id,
			p.folga.id,
			p.pausado.id,
			p.respondido.id,
			p.recusado.id,
			p.doMesPassado.id,
		])
		expect(pedidos.map(x => x.diasRestantes)).toEqual([-1, 2, 10, null, null, null, null])
		expect(pedidos[3]?.pausado).toBe(true)
		expect(pedidos[1]).toMatchObject({ titular: 'Marcos Vieira', ehLead: true, tipo: 'ELIMINACAO' })
		expect(pedidos[0]?.ehLead).toBe(false)
	})

	it('indicadores e abas contam o conjunto inteiro, mesmo filtrado', async () => {
		const p = await semearFila()
		const tela = await fila({ aba: 'RECUSADOS' })

		expect(tela.pedidos.map(x => x.id)).toEqual([p.recusado.id])
		expect(tela.indicadores).toEqual({
			abertos: 4,
			aguardandoTitular: 1,
			vencemEmAte3Dias: 2,
			proximoVencimento: p.vencido.venceEm,
			respondidosNoMes: 2,
			recusadosNoMes: 1,
		})
		expect(tela.abas).toEqual({ TODOS: 7, ABERTOS: 4, AGUARDANDO_TITULAR: 1, RESPONDIDOS: 2, RECUSADOS: 1 })
	})

	it('filtra por tipo e busca por nome ou CPF inteiro', async () => {
		const p = await semearFila()

		expect((await fila({ tipo: 'CORRECAO' })).pedidos.map(x => x.id)).toEqual([p.folga.id])
		expect((await fila({ busca: 'marcos' })).pedidos.map(x => x.id)).toEqual([p.urgente.id])
		expect((await fila({ busca: '529.982.247-25' })).pedidos).toHaveLength(6)
		expect((await fila({ busca: '529982' })).pedidos).toEqual([])
	})

	it('só o administrador geral lê', async () => {
		const { error } = await tryCatchAsync(() => fila({}, corretor))
		expect((error as BaseError<string>).code).toBe('NAO_AUTORIZADO')
	})

	it('a busca de titulares acha cliente e lead, com CPF mascarado', async () => {
		await criarCliente({ nome: 'Ana Paula Santos', cpf: '52998224725' })
		const lead = await criarCliente({ nome: 'Ana Lead', cpf: '15350946056' })
		await criarLead({ clienteId: lead.id })

		const ler = (busca: string) =>
			bed.resolve<TitularesParaPedido>(TitularesParaPedido).execute({ busca }, admin)

		const { titulares } = await ler('ana')
		expect(titulares.map(t => [t.nome, t.ehLead])).toEqual([
			['Ana Lead', true],
			['Ana Paula Santos', false],
		])
		expect(titulares[1]?.cpf).toBe('•••.982.•••-••')
		expect((await ler('153.509.460-56')).titulares.map(t => t.nome)).toEqual(['Ana Lead'])
	})

	it('o detalhe traz o histórico com o autor, o processo ativo e a resposta sugerida', async () => {
		const ana = await criarCliente({ nome: 'Ana Paula Santos', cpf: '52998224725', email: 'ana@dw.com' })
		const negociacao = await criarNegociacao({
			clienteId: ana.id,
			unidadeId: (await criarUnidade((await criarEmpreendimento()).id)).id,
			corretorId: CORRETOR_ID,
			correspondenteId: CORRESPONDENTE_ID,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		})
		const processo = await criarProcesso({
			negociacaoId: negociacao.id,
			abertoPor: CORRESPONDENTE_ID,
			etapa: 'EM_ANALISE',
			protocolo: '2026-0841',
		})
		const pedido = await criarPedidoTitular({
			clienteId: ana.id,
			...CONFIRMADO,
			tipo: 'COMPARTILHAMENTO',
			estado: 'EM_ANALISE',
			recebidoEm: new Date(AGORA.getTime() - 13 * DIA),
		})
		const em = new Date(AGORA.getTime() - DIA)
		await db.insert(eventoPedidoTitular).values([
			{ id: randomUUID(), pedidoId: pedido.id, tipo: 'RECEBIDO', autorId: ADMIN_ID, em },
			{
				id: randomUUID(),
				pedidoId: pedido.id,
				tipo: 'COMENTARIO',
				autorId: ADMIN_ID,
				em,
				texto: 'ligar amanhã',
			},
		])

		const detalhe = await bed
			.resolve<DetalheDoPedidoDoTitular>(DetalheDoPedidoDoTitular)
			.execute({ id: pedido.id }, admin)

		expect(detalhe.pedido).toMatchObject({
			tipo: 'COMPARTILHAMENTO',
			diasRestantes: 2,
			registradoPor: 'Admin Geral de Teste',
		})
		expect(detalhe.titular).toMatchObject({
			nome: 'Ana Paula Santos',
			cpf: '•••.982.•••-••',
			negociacaoAtiva: true,
			situacao: {
				negociacao: { id: negociacao.id, etapa: 'FINANCIAMENTO_EM_ANDAMENTO' },
				processo: { id: processo.id, etapa: 'EM_ANALISE', protocolo: '2026-0841' },
				contratoAssinado: false,
				corretor: 'Corretor de Teste',
				correspondente: 'Correspondente de Teste',
			},
		})
		expect(detalhe.respostaSugerida).toBe(RESPOSTA_COMPARTILHAMENTO)
		expect(detalhe.historico.map(h => [h.tipo, h.autor, h.texto])).toEqual([
			['RECEBIDO', 'Admin Geral de Teste', null],
			['COMENTARIO', 'Admin Geral de Teste', 'ligar amanhã'],
		])
	})

	it('sem negociação ativa, a situação traz só o corretor da carteira', async () => {
		const bruna = await criarCliente({ nome: 'Bruna Ferraz', corretorId: CORRETOR_ID })
		const pedido = await criarPedidoTitular({ clienteId: bruna.id, registradoPor: ADMIN_ID })

		const detalhe = await bed
			.resolve<DetalheDoPedidoDoTitular>(DetalheDoPedidoDoTitular)
			.execute({ id: pedido.id }, admin)

		expect(detalhe.titular.situacao).toEqual({
			negociacao: null,
			processo: null,
			contratoAssinado: false,
			corretor: 'Corretor de Teste',
			correspondente: null,
		})
	})

	it('pedido de cópia mostra a cópia pelas contagens, e a apagada pela rotina como expirada', async () => {
		const ana = await criarCliente({ nome: 'Ana' })
		const geradaEm = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
		const expiraEm = new Date(geradaEm.getTime() + 7 * 24 * 60 * 60 * 1000)
		const pedido = await criarPedidoTitular({
			clienteId: ana.id,
			registradoPor: ADMIN_ID,
			tipo: 'COPIA',
			estado: 'EM_ANALISE',
			meioConfirmacao: 'CONTATO_CADASTRADO',
			copiaChavePdf: 'copia/p/g.pdf',
			copiaChaveZip: 'copia/p/g.zip',
			copiaGeradaEm: geradaEm,
			copiaExpiraEm: expiraEm,
		})
		await db.insert(eventoPedidoTitular).values({
			id: randomUUID(),
			pedidoId: pedido.id,
			tipo: 'COPIA_GERADA',
			autorId: ADMIN_ID,
			em: geradaEm,
			dados: { secoes: 5, arquivos: 3, bytes: 4096 },
		})
		const detalhe = () =>
			bed.resolve<DetalheDoPedidoDoTitular>(DetalheDoPedidoDoTitular).execute({ id: pedido.id }, admin)

		expect((await detalhe()).copia).toEqual({
			geradaEm,
			expiraEm,
			expirada: false,
			secoes: 5,
			arquivos: 3,
			bytes: 4096,
		})

		await db
			.update(pedidoTitular)
			.set({ copiaChavePdf: null, copiaChaveZip: null, copiaGeradaEm: null, copiaExpiraEm: null })
			.where(eq(pedidoTitular.id, pedido.id))
		expect((await detalhe()).copia?.expirada).toBe(true)
	})

	it('pedido que não existe', async () => {
		const { error } = await tryCatchAsync(() =>
			bed.resolve<DetalheDoPedidoDoTitular>(DetalheDoPedidoDoTitular).execute({ id: randomUUID() }, admin),
		)
		expect((error as BaseError<string>).code).toBe('PEDIDO_NAO_ENCONTRADO')
	})
})
