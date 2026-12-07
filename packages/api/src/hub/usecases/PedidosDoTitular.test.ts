import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { conversa, eventoPedidoTitular, pedidoTitular, preAnalise } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarLead,
	criarLeadDaCaptura,
	criarNegociacao,
	criarPedidoTitular,
	criarProcesso,
	criarUnidade,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { MARCADOR_DO_BANCO, RESPOSTA_COMPARTILHAMENTO } from '@titular/objects'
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

	describe('o lead da página de captura como titular (task 75)', () => {
		/** Pela rota, como a query string manda: `?comLeads=true`. */
		const ler = (busca: string, comLeads?: boolean) =>
			bed
				.resolve<TitularesParaPedido>(TitularesParaPedido)
				.execute({ busca, ...(comLeads === undefined ? {} : { comLeads: String(comLeads) }) }, admin)

		it('a busca acha o lead sem cliente pelo nome e pelo WhatsApp, sem CPF', async () => {
			const capturado = await criarLeadDaCaptura({ nome: 'Ana da Captura', telefone: '83998765432' })
			await criarCliente({ nome: 'Ana Paula Santos', cpf: '52998224725' })

			const { titulares } = await ler('ana', true)
			// a ordem é pelo nome, na collation do banco: o teste não depende dela
			expect(titulares).toHaveLength(2)
			expect(titulares).toEqual(
				expect.arrayContaining([
					{
						clienteId: null,
						leadId: capturado.id,
						nome: 'Ana da Captura',
						cpf: null,
						telefone: '83998765432',
						ehLead: true,
					},
					expect.objectContaining({ nome: 'Ana Paula Santos', leadId: null, cpf: '•••.982.•••-••' }),
				]),
			)
			expect((await ler('(83) 99876-5432', true)).titulares.map(t => t.leadId)).toEqual([capturado.id])
			expect((await ler('9876-54', true)).titulares).toEqual([])
		})

		it('o site de antes (sem `comLeads`) recebe só clientes, no formato de antes', async () => {
			await criarLeadDaCaptura({ nome: 'Ana da Captura' })
			const cliente = await criarCliente({ nome: 'Ana Paula Santos', cpf: '52998224725' })

			expect((await ler('ana')).titulares).toEqual([
				{
					clienteId: cliente.id,
					leadId: null,
					nome: 'Ana Paula Santos',
					cpf: '•••.982.•••-••',
					telefone: null,
					ehLead: false,
				},
			])
		})

		it('o lead que já tem cliente não aparece como lead: ele é o cliente', async () => {
			const c = await criarCliente({ nome: 'Bia Cliente' })
			await criarLead({ clienteId: c.id, nome: 'Bia da Captura', telefone: '83911112222' })

			expect((await ler('bia da captura', true)).titulares).toEqual([])
		})

		it('a fila e o detalhe mostram o lead: nome, WhatsApp, sem CPF, e o responsável como corretor', async () => {
			const capturado = await criarLeadDaCaptura({
				nome: 'Ana da Captura',
				telefone: '83998765432',
				responsavelId: CORRETOR_ID,
			})
			const pedido = await criarPedidoTitular({
				leadId: capturado.id,
				clienteId: null,
				registradoPor: ADMIN_ID,
				recebidoEm: diasAtras(1, AGORA),
			})

			const { pedidos } = await fila()
			expect(pedidos).toEqual([
				expect.objectContaining({ id: pedido.id, titular: 'Ana da Captura', ehLead: true }),
			])
			expect((await fila({ busca: 'ana da' })).pedidos).toHaveLength(1)
			expect((await fila({ busca: '83998765432' })).pedidos).toHaveLength(1)

			const detalhe = await bed
				.resolve<DetalheDoPedidoDoTitular>(DetalheDoPedidoDoTitular)
				.execute({ id: pedido.id }, admin)
			expect(detalhe.titular).toEqual({
				clienteId: null,
				leadId: capturado.id,
				nome: 'Ana da Captura',
				cpf: null,
				email: null,
				telefone: '83998765432',
				endereco: null,
				ehLead: true,
				apagado: false,
				negociacaoAtiva: false,
				situacao: {
					negociacao: null,
					processo: null,
					contratoAssinado: false,
					corretor: 'Corretor de Teste',
					correspondente: null,
				},
			})
		})
	})

	/**
	 * Task 33: o banco fica gravado no envio. A sugestão nomeia os bancos dos processos já enviados do
	 * titular, de qualquer negociação, viva ou encerrada (os dados já foram compartilhados), sem repetir.
	 */
	it('a resposta sugerida nomeia os bancos dos processos enviados, inclusive o da negociação cancelada', async () => {
		const ana = await criarCliente({ nome: 'Ana Paula Santos', cpf: '52998224725' })
		const emp = await criarEmpreendimento()
		const negociacao = (etapa: 'CANCELADA' | 'FINANCIAMENTO_EM_ANDAMENTO') =>
			criarNegociacao({
				clienteId: ana.id,
				unidadeId: null,
				empreendimentoId: emp.id,
				preferenciaAndar: 'TERREO',
				corretorId: CORRETOR_ID,
				correspondenteId: CORRESPONDENTE_ID,
				etapa,
			})
		const cancelada = await negociacao('CANCELADA')
		await criarProcesso({
			negociacaoId: cancelada.id,
			abertoPor: CORRESPONDENTE_ID,
			etapa: 'CANCELADO',
			encerradoEm: diasAtras(20, AGORA),
			protocolo: 'BB-1',
			enviadoEm: diasAtras(30, AGORA),
			banco: 'BANCO_DO_BRASIL',
		})
		const viva = await negociacao('FINANCIAMENTO_EM_ANDAMENTO')
		await criarProcesso({
			negociacaoId: viva.id,
			abertoPor: CORRESPONDENTE_ID,
			etapa: 'EM_ANALISE',
			protocolo: 'CX-1',
			enviadoEm: diasAtras(10, AGORA),
			banco: 'CAIXA',
		})
		const ler = async (tipo: 'COMPARTILHAMENTO' | 'COPIA') => {
			const pedido = await criarPedidoTitular({
				clienteId: ana.id,
				...CONFIRMADO,
				tipo,
				estado: 'EM_ANALISE',
			})
			return bed.resolve<DetalheDoPedidoDoTitular>(DetalheDoPedidoDoTitular).execute({ id: pedido.id }, admin)
		}

		const detalhe = await ler('COMPARTILHAMENTO')
		expect(detalhe.respostaSugerida).toContain('com o Banco do Brasil e a Caixa Econômica Federal, para')
		expect(detalhe.respostaSugerida).not.toContain(MARCADOR_DO_BANCO)
		expect((await ler('COPIA')).respostaSugerida).toBeNull()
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

	describe('as conversas da Duda no pedido de eliminação (review da #419)', () => {
		const WHATSAPP = '83998765432'
		const conversaCom = (dados: { leadId?: string; telefone?: string }) =>
			db.insert(conversa).values({
				id: randomUUID(),
				canal: 'INSTAGRAM',
				contato: randomUUID(),
				estado: 'COM_PESSOA',
				...dados,
			})
		const ler = async (titular: { clienteId: string | null; leadId?: string }) => {
			const pedido = await criarPedidoTitular({ ...titular, tipo: 'ELIMINACAO', registradoPor: ADMIN_ID })
			return bed.resolve<DetalheDoPedidoDoTitular>(DetalheDoPedidoDoTitular).execute({ id: pedido.id }, admin)
		}

		it('do cliente: as do lead dele, e as do mesmo WhatsApp que ninguém ligou a ele', async () => {
			// o telefone do cadastro pode ter DDI e máscara; o da conversa é só dígitos
			const ana = await criarCliente({ nome: 'Ana', telefone: '+55 83 99876-5432' })
			await conversaCom({ leadId: (await criarLead({ clienteId: ana.id })).id, telefone: WHATSAPP })
			await conversaCom({ leadId: (await criarLeadDaCaptura({ telefone: WHATSAPP })).id, telefone: WHATSAPP })
			await conversaCom({ telefone: WHATSAPP })
			await conversaCom({ telefone: '83911112222' })
			// a de outro cliente com o mesmo número já tem dono
			const outro = await criarLead({ clienteId: (await criarCliente({ nome: 'Bia' })).id })
			await conversaCom({ leadId: outro.id, telefone: WHATSAPP })

			expect((await ler({ clienteId: ana.id })).conversasDaDuda).toEqual({ ligadas: 1, soltas: 2 })
		})

		it('do lead da captura, e de quem não tem telefone', async () => {
			const lead = await criarLeadDaCaptura({ telefone: WHATSAPP })
			await conversaCom({ leadId: lead.id, telefone: WHATSAPP })
			await conversaCom({})
			expect((await ler({ clienteId: null, leadId: lead.id })).conversasDaDuda).toEqual({
				ligadas: 1,
				soltas: 0,
			})

			const semTelefone = await criarCliente({ nome: 'Caio', telefone: null })
			expect((await ler({ clienteId: semTelefone.id })).conversasDaDuda).toEqual({ ligadas: 0, soltas: 0 })
		})

		it('na cópia também conta (D-33): a solta não entra no PDF, e quem atende precisa saber', async () => {
			const ana = await criarCliente({ nome: 'Ana', telefone: WHATSAPP })
			await conversaCom({ leadId: (await criarLead({ clienteId: ana.id })).id, telefone: WHATSAPP })
			await conversaCom({ telefone: WHATSAPP })
			const pedido = await criarPedidoTitular({ clienteId: ana.id, tipo: 'COPIA', registradoPor: ADMIN_ID })
			const detalhe = await bed
				.resolve<DetalheDoPedidoDoTitular>(DetalheDoPedidoDoTitular)
				.execute({ id: pedido.id }, admin)
			expect(detalhe.conversasDaDuda).toEqual({ ligadas: 1, soltas: 1 })
		})

		it.each(['CORRECAO', 'COMPARTILHAMENTO'] as const)('em %s não conta nada', async tipo => {
			const ana = await criarCliente({ nome: 'Ana' })
			const pedido = await criarPedidoTitular({ clienteId: ana.id, tipo, registradoPor: ADMIN_ID })
			const detalhe = await bed
				.resolve<DetalheDoPedidoDoTitular>(DetalheDoPedidoDoTitular)
				.execute({ id: pedido.id }, admin)
			expect(detalhe.conversasDaDuda).toBeNull()
		})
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

	/** Task 106.5, E-12: sem correspondente na negociação, quem analisa os documentos é o da pré-análise aberta. */
	it('sem negociação ativa, a situação traz o correspondente da pré-análise aberta', async () => {
		const bruna = await criarCliente({ nome: 'Bruna Ferraz', corretorId: CORRETOR_ID })
		await db.insert(preAnalise).values({
			id: randomUUID(),
			clienteId: bruna.id,
			correspondenteId: CORRESPONDENTE_ID,
			abertaEm: new Date(),
		})
		const pedido = await criarPedidoTitular({ clienteId: bruna.id, registradoPor: ADMIN_ID })

		const detalhe = await bed
			.resolve<DetalheDoPedidoDoTitular>(DetalheDoPedidoDoTitular)
			.execute({ id: pedido.id }, admin)

		expect(detalhe.titular.situacao).toMatchObject({
			negociacao: null,
			corretor: 'Corretor de Teste',
			correspondente: 'Correspondente de Teste',
		})

		// encerrada, o acesso dela acabou: ninguém analisa os documentos por ela
		await db.update(preAnalise).set({ encerradaEm: new Date() }).where(eq(preAnalise.clienteId, bruna.id))
		const depois = await bed
			.resolve<DetalheDoPedidoDoTitular>(DetalheDoPedidoDoTitular)
			.execute({ id: pedido.id }, admin)
		expect(depois.titular.situacao?.correspondente).toBeNull()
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

	it('o pedido cujo titular foi apagado (D-35) segue na fila e no detalhe, sem nome e com o titular apagado', async () => {
		const { id } = await criarPedidoTitular({
			...CONFIRMADO,
			clienteId: null,
			tipo: 'ELIMINACAO',
			estado: 'RESPONDIDO',
			encerradoEm: diasAtras(2, AGORA),
			respostaEmail: 'SEM_EMAIL',
			respostaCanal: 'WHATSAPP',
			titularApagadoEm: diasAtras(2, AGORA),
		})

		expect((await fila({ aba: 'RESPONDIDOS' })).pedidos.map(p => p.id)).toContain(id)
		const detalhe = await bed
			.resolve<DetalheDoPedidoDoTitular>(DetalheDoPedidoDoTitular)
			.execute({ id }, admin)
		expect(detalhe.titular).toMatchObject({ clienteId: null, leadId: null, nome: null, apagado: true })
		expect(detalhe.pedido.estado as string).toBe('RESPONDIDO')
	})

	it('pedido que não existe', async () => {
		const { error } = await tryCatchAsync(() =>
			bed.resolve<DetalheDoPedidoDoTitular>(DetalheDoPedidoDoTitular).execute({ id: randomUUID() }, admin),
		)
		expect((error as BaseError<string>).code).toBe('PEDIDO_NAO_ENCONTRADO')
	})
})
