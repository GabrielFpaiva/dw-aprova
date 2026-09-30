import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { visitaHistorico } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarEvento,
	criarInteresse,
	criarUnidade,
	criarVisita,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { DetalheDoCliente } from './DetalheDoCliente'
import { HistoricoDoCliente } from './HistoricoDoCliente'
import { InteressesDoCliente } from './InteressesDoCliente'
import { VisitasDoCliente } from './VisitasDoCliente'

/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'corresp@dw.com', papel: Papel.CORRESPONDENTE },
}
const em = (dia: string, hora = '10:00') => new Date(`2026-08-${dia}T${hora}:00-03:00`)

type Quem = typeof gerente | typeof corretor | typeof correspondente

describe('hub · abas do cliente (D05 e B16): interesses, visitas e histórico', () => {
	let bed: TestBed
	const interesses = (id: string, quem: Quem = gerente) =>
		bed.resolve<InteressesDoCliente>(InteressesDoCliente).execute({ id }, quem)
	const visitas = (id: string, quem: Quem = gerente) =>
		bed.resolve<VisitasDoCliente>(VisitasDoCliente).execute({ id }, quem)
	const historico = (id: string, quem: Quem = gerente) =>
		bed.resolve<HistoricoDoCliente>(HistoricoDoCliente).execute({ id }, quem)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	/** A Ana: um interesse que virou negociação, um encerrado e um vivo; duas visitas. */
	async function semearAna() {
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const t2 = await criarUnidade(emp.id, {
			bloco: 'T2',
			numero: '704',
			metragem: '78.00',
			valor: '342000.00',
		})
		const t1 = await criarUnidade(emp.id, {
			bloco: 'T1',
			numero: '301',
			metragem: '61.00',
			valor: '281000.00',
		})
		const t3 = await criarUnidade(emp.id, {
			bloco: 'T3',
			numero: '102',
			metragem: '55.00',
			valor: '250000.00',
		})
		const ana = await criarCliente({ nome: 'Ana Paula Santos', corretorId: CORRETOR_ID })
		const convertido = await criarInteresse({
			clienteId: ana.id,
			unidadeId: t2.id,
			corretorId: CORRETOR_ID,
			estado: 'CONVERTIDO',
			createdAt: em('12'),
			updatedAt: em('18'),
		})
		await criarInteresse({
			clienteId: ana.id,
			unidadeId: t1.id,
			corretorId: OUTRO_CORRETOR,
			estado: 'NAO_SELECIONADO',
			createdAt: em('10'),
			updatedAt: em('18'),
		})
		const vivo = await criarInteresse({
			clienteId: ana.id,
			unidadeId: t3.id,
			corretorId: CORRETOR_ID,
			estado: 'RECEBIDO',
			createdAt: em('20'),
			updatedAt: em('20'),
		})
		const realizada = await criarVisita({
			interesseId: convertido.id,
			clienteId: ana.id,
			unidadeId: t2.id,
			corretorId: CORRETOR_ID,
			inicioEm: em('16', '15:00'),
			local: 'Stand de vendas',
			estado: 'REALIZADA',
			createdAt: em('14'),
		})
		const cancelada = await criarVisita({
			interesseId: vivo.id,
			clienteId: ana.id,
			unidadeId: t3.id,
			corretorId: CORRETOR_ID,
			inicioEm: em('22', '09:00'),
			local: 'No imóvel',
			estado: 'CANCELADA',
			motivoEncerramento: 'Cliente viajou',
			encerradaEm: em('21'),
			createdAt: em('20'),
		})
		return { ana, t2, t3, convertido, vivo, realizada, cancelada }
	}

	describe('interesses', () => {
		it('todos os interesses do cliente, vivos e encerrados, do mais recente ao mais antigo', async () => {
			const { ana } = await semearAna()

			const tela = await interesses(ana.id)

			expect(tela.interesses.map(i => [i.unidade, i.estado])).toEqual([
				['Reserva do Vale · T3 · 102', 'RECEBIDO'],
				['Reserva do Vale · T2 · 704', 'CONVERTIDO'],
				['Reserva do Vale · T1 · 301', 'NAO_SELECIONADO'],
			])
			expect(tela.interesses[1]).toMatchObject({
				metragem: '78.00',
				valor: '342000.00',
				desdeEm: em('12'),
				atualizadoEm: em('18'),
				corretor: 'Corretor de Teste',
			})
			// quem atendeu na época, não o dono de hoje da carteira
			expect(tela.interesses[2]?.corretor).toBe('Outro Corretor')
		})

		it('bate com a contagem da aba no detalhe', async () => {
			const { ana } = await semearAna()
			const detalhe = await bed.resolve<DetalheDoCliente>(DetalheDoCliente).execute({ id: ana.id }, gerente)
			expect((await interesses(ana.id)).interesses).toHaveLength(detalhe.contagem.interesses)
		})
	})

	describe('visitas', () => {
		it('as visitas do cliente, da mais nova para a mais antiga, com o motivo do encerramento', async () => {
			const { ana, realizada } = await semearAna()
			await db.insert(visitaHistorico).values({
				visitaId: realizada.id,
				inicioAnterior: em('15', '15:00'),
				fimAnterior: em('15', '16:00'),
				inicioNovo: em('16', '15:00'),
				fimNovo: em('16', '16:00'),
			})

			const tela = await visitas(ana.id)

			expect(tela.visitas.map(v => [v.unidade, v.estado])).toEqual([
				['Reserva do Vale · T3 · 102', 'CANCELADA'],
				['Reserva do Vale · T2 · 704', 'REALIZADA'],
			])
			expect(tela.visitas[0]).toMatchObject({
				inicioEm: em('22', '09:00'),
				fimEm: em('22', '10:00'),
				local: 'No imóvel',
				motivo: 'Cliente viajou',
				remarcacoes: 0,
				corretor: 'Corretor de Teste',
			})
			expect(tela.visitas[1]).toMatchObject({ motivo: null, remarcacoes: 1 })
		})

		it('cliente sem visita: lista vazia', async () => {
			const c = await criarCliente({ corretorId: CORRETOR_ID })
			expect((await visitas(c.id)).visitas).toEqual([])
		})
	})

	describe('histórico', () => {
		it('os eventos da auditoria deste cliente, do mais recente, com quem fez', async () => {
			const { ana, t2 } = await semearAna()
			const outro = await criarCliente({ corretorId: CORRETOR_ID })
			await criarEvento({
				acao: 'avancar_interesse',
				clienteId: ana.id,
				autorTipo: 'USUARIO',
				autorNome: 'Corretor de Teste',
				autorPapel: 'CORRETOR',
				entidade: 'interesse',
				dados: { unidadeId: t2.id, estado: 'CONTATO_REALIZADO' },
				em: em('13'),
			})
			await criarEvento({ acao: 'sinalizar_cliente_sem_contato', clienteId: ana.id, em: em('25') })
			await criarEvento({ acao: 'avancar_interesse', clienteId: outro.id, em: em('14') })

			const tela = await historico(ana.id)

			expect(tela.total).toBe(2)
			expect(tela.eventos.map(e => e.acao)).toEqual(['sinalizar_cliente_sem_contato', 'avancar_interesse'])
			expect(tela.eventos[1]).toMatchObject({
				em: em('13'),
				entidade: 'interesse',
				autorTipo: 'USUARIO',
				autor: 'Corretor de Teste',
				papel: 'CORRETOR',
				dados: { estado: 'CONTATO_REALIZADO' },
			})
			expect(tela.eventos[0]).toMatchObject({ autorTipo: 'SISTEMA', autor: null, papel: null })
		})

		it('bate com a contagem da aba no detalhe', async () => {
			const { ana } = await semearAna()
			await criarEvento({ acao: 'registrar_interesse', clienteId: ana.id })
			const detalhe = await bed.resolve<DetalheDoCliente>(DetalheDoCliente).execute({ id: ana.id }, gerente)
			expect((await historico(ana.id)).total).toBe(detalhe.contagem.historico)
		})
		/** Pedido do titular (LGPD) é do Gerente, e o evento carrega o e-mail da resposta. */
		it('o corretor não vê os pedidos do titular; a contagem da aba desconta o mesmo', async () => {
			const { ana } = await semearAna()
			await criarEvento({ acao: 'registrar_interesse', clienteId: ana.id, entidade: 'interesse' })
			await criarEvento({ acao: 'responder_pedido_titular', clienteId: ana.id, entidade: 'pedido_titular' })

			expect((await historico(ana.id, gerente)).total).toBe(2)
			const doCorretor = await historico(ana.id, corretor)
			expect(doCorretor.eventos.map(e => e.acao)).toEqual(['registrar_interesse'])
			const detalhe = await bed.resolve<DetalheDoCliente>(DetalheDoCliente).execute({ id: ana.id }, corretor)
			expect(detalhe.contagem.historico).toBe(1)
		})
	})

	describe('quem lê', () => {
		it('o corretor lê as três abas do cliente da carteira dele', async () => {
			const { ana } = await semearAna()
			expect((await interesses(ana.id, corretor)).interesses).toHaveLength(3)
			expect((await visitas(ana.id, corretor)).visitas).toHaveLength(2)
			expect((await historico(ana.id, corretor)).total).toBe(0)
		})

		/** Igual ao detalhe: distinguir "não existe" de "é de outro" contaria que o CPF é cliente. */
		it('cliente de outra carteira responde como se não existisse, nas três', async () => {
			const { ana } = await semearAna()
			for (const ler of [interesses, visitas, historico])
				expect(await erroDe(ler(ana.id, outroCorretor))).toMatchObject({ code: 'CLIENTE_NAO_ENCONTRADO' })
		})

		it('cliente que não existe é 404 com nome', async () => {
			for (const ler of [interesses, visitas, historico])
				expect(await erroDe(ler(randomUUID()))).toMatchObject({ code: 'CLIENTE_NAO_ENCONTRADO' })
		})

		it('o correspondente não lê estas abas', async () => {
			const { ana } = await semearAna()
			for (const ler of [interesses, visitas, historico])
				expect(await erroDe(ler(ana.id, correspondente))).toMatchObject({ code: 'NAO_AUTORIZADO' })
		})
	})
})
