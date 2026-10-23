import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarEvento,
	criarUnidade,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import type { InjectionToken } from 'tsyringe-neo'
import { ZodError } from 'zod'
import { TrilhaDeAuditoria } from './TrilhaDeAuditoria'

/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const AGORA = new Date('2026-09-21T15:00:00-03:00')

describe('hub · A12 auditoria', () => {
	let bed: TestBed
	const ler = (input: object = {}) =>
		bed.resolve<TrilhaDeAuditoria>(TrilhaDeAuditoria).execute(input, gerente)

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

	it('o período padrão é a última semana, do mais recente para o mais antigo', async () => {
		await criarEvento({ acao: 'baixar_documento', em: diasAtras(1, AGORA) })
		await criarEvento({ acao: 'aprovar_solicitacao', em: diasAtras(0.2, AGORA) })
		await criarEvento({ acao: 'iniciar_negociacao', em: diasAtras(30, AGORA) })

		const tela = await ler()

		expect(tela.eventos.map(e => e.acao)).toEqual(['aprovar_solicitacao', 'baixar_documento'])
		expect(tela.total).toBe(2)
	})

	it('o evento leva o autor e o papel que a própria linha guardou, mais o cliente quando há', async () => {
		const ana = await criarCliente({ nome: 'Ana Paula Santos' })
		await criarEvento({
			acao: 'baixar_documento',
			autorTipo: 'USUARIO',
			autorId: CORRETOR_ID,
			autorNome: 'Rodrigo Caldas',
			autorPapel: 'CORRESPONDENTE',
			clienteId: ana.id,
			entidade: 'documento',
			dados: { tipo: 'COMPROVANTE_RESIDENCIA', finalidade: 'ENVIAR_CAIXA', descricao: null },
			em: diasAtras(0.1, AGORA),
		})

		const { eventos } = await ler()

		expect(eventos[0]).toMatchObject({
			acao: 'baixar_documento',
			autor: 'Rodrigo Caldas',
			papel: 'CORRESPONDENTE',
			cliente: 'Ana Paula Santos',
			entidade: 'documento',
			dados: { tipo: 'COMPROVANTE_RESIDENCIA', finalidade: 'ENVIAR_CAIXA', descricao: null },
		})
		expect(eventos[0]?.em).toEqual(diasAtras(0.1, AGORA))
	})

	it('evento do sistema não tem autor: a tela mostra "Sistema"', async () => {
		await criarEvento({ acao: 'escolher_correspondente', autorTipo: 'SISTEMA', em: diasAtras(0.1, AGORA) })

		expect((await ler()).eventos[0]).toMatchObject({ autor: null, papel: null })
	})

	it('filtra por período, por pessoa e por papel', async () => {
		await criarEvento({
			acao: 'aprovar_documento',
			autorTipo: 'USUARIO',
			autorId: CORRETOR_ID,
			autorPapel: 'CORRETOR',
			em: diasAtras(10, AGORA),
		})
		await criarEvento({
			acao: 'aprovar_documento',
			autorTipo: 'USUARIO',
			autorId: ADMIN_ID,
			autorPapel: 'GERENTE',
			em: diasAtras(10, AGORA),
		})

		const periodo = { de: diasAtras(15, AGORA).toISOString(), ate: AGORA.toISOString() }

		expect((await ler(periodo)).eventos).toHaveLength(2)
		expect((await ler({ ...periodo, autorId: CORRETOR_ID })).eventos).toHaveLength(1)
		expect((await ler({ ...periodo, papel: 'GERENTE' })).eventos).toHaveLength(1)
	})

	/** A 0036 não toca `evento_auditoria`: o evento de antes da fase 2 guarda o papel da época. */
	it('filtra também pelo papel de admin que os eventos antigos guardaram', async () => {
		await criarEvento({
			acao: 'aprovar_documento',
			autorTipo: 'USUARIO',
			autorId: ADMIN_ID,
			autorPapel: 'ADMIN_GERAL',
			em: diasAtras(10, AGORA),
		})
		const periodo = { de: diasAtras(15, AGORA).toISOString(), ate: AGORA.toISOString() }

		expect((await ler({ ...periodo, papel: 'ADMIN_GERAL' })).eventos).toHaveLength(1)
		expect((await ler({ ...periodo, papel: 'ADMIN_IMOVEIS' })).eventos).toHaveLength(0)
	})

	/**
	 * O seletor da A12 só oferece "Gerente": a atividade de quem era administrador antes da fase 2 guarda
	 * `ADMIN_GERAL`/`ADMIN_IMOVEIS`, e sumia do filtro (review da #153).
	 */
	it('papel GERENTE inclui os papéis de admin que os eventos antigos guardaram', async () => {
		for (const autorPapel of ['GERENTE', 'DONO', 'ADMIN_GERAL', 'ADMIN_IMOVEIS', 'CORRETOR'])
			await criarEvento({
				acao: autorPapel,
				autorTipo: 'USUARIO',
				autorId: ADMIN_ID,
				autorPapel,
				em: diasAtras(1, AGORA),
			})

		const acoes = (await ler({ papel: 'GERENTE' })).eventos.map(e => e.acao).sort()
		expect(acoes).toEqual(['ADMIN_GERAL', 'ADMIN_IMOVEIS', 'DONO', 'GERENTE'])
	})

	/**
	 * Task 59: a 0048 não toca `evento_auditoria`, e o site de antes do deploy ainda pede `papel=DONO`
	 * na janela em que a Vercel e o Render sobem em momentos diferentes. Vale o mesmo que `GERENTE`.
	 */
	it('papel DONO, do site de antes da 0048, é o filtro do Gerente', async () => {
		for (const autorPapel of ['GERENTE', 'DONO', 'CORRETOR'])
			await criarEvento({
				acao: autorPapel,
				autorTipo: 'USUARIO',
				autorId: ADMIN_ID,
				autorPapel,
				em: diasAtras(1, AGORA),
			})

		const acoes = (await ler({ papel: 'DONO' })).eventos.map(e => e.acao).sort()
		expect(acoes).toEqual(['DONO', 'GERENTE'])
	})

	/** Task 68: o financeiro entra na auditoria já, como perfil do filtro e como categoria. */
	it('filtra pelo perfil financeiro e pela categoria do módulo financeiro', async () => {
		await criarEvento({
			acao: 'registrar_pagamento_da_prefeitura',
			entidade: 'financeiro',
			autorTipo: 'USUARIO',
			autorId: ADMIN_ID,
			autorPapel: 'FINANCEIRO',
			em: diasAtras(1, AGORA),
		})
		await criarEvento({
			acao: 'registrar_retorno',
			entidade: 'processo_caixa',
			autorTipo: 'USUARIO',
			autorId: ADMIN_ID,
			autorPapel: 'CORRESPONDENTE',
			em: diasAtras(1, AGORA),
		})

		expect((await ler({ papel: 'FINANCEIRO' })).eventos.map(e => e.acao)).toEqual([
			'registrar_pagamento_da_prefeitura',
		])
		expect((await ler({ categoria: 'FINANCEIRO' })).eventos.map(e => e.acao)).toEqual([
			'registrar_pagamento_da_prefeitura',
		])
		expect((await ler({ categoria: 'FINANCIAMENTO' })).eventos.map(e => e.acao)).toEqual([
			'registrar_retorno',
		])
	})

	/** Task 20: os cinco filtros da A12 voltam, todos no servidor. */
	describe('os filtros da barra', () => {
		it('o período escolhido troca a janela a partir de agora', async () => {
			await criarEvento({ acao: 'a', em: diasAtras(0.5, AGORA) })
			await criarEvento({ acao: 'b', em: diasAtras(20, AGORA) })
			await criarEvento({ acao: 'c', em: diasAtras(60, AGORA) })

			expect((await ler({ dias: '1' })).total).toBe(1)
			expect((await ler({ dias: '30' })).total).toBe(2)
			expect((await ler({ dias: '90' })).total).toBe(3)
			expect(await erroDe(ler({ dias: '15' }))).toBeInstanceOf(ZodError)
		})

		it('a categoria junta as entidades de um assunto', async () => {
			await criarEvento({ acao: 'aprovar_documento', entidade: 'documento', em: diasAtras(1, AGORA) })
			await criarEvento({ acao: 'registrar_simulacao', entidade: 'simulacao', em: diasAtras(1, AGORA) })
			await criarEvento({ acao: 'registrar_retorno', entidade: 'processo_caixa', em: diasAtras(1, AGORA) })

			expect((await ler({ categoria: 'DOCUMENTOS' })).eventos.map(e => e.acao)).toEqual(['aprovar_documento'])
			expect((await ler({ categoria: 'FINANCIAMENTO' })).total).toBe(2)
			expect(await erroDe(ler({ categoria: 'TUDO' }))).toBeInstanceOf(ZodError)
		})

		/** Review da #226: pedido e cancelamento usam documento_personalizado, e sumiam deste filtro. */
		it('Documentos inclui pedido e cancelamento do personalizado na lista e no total', async () => {
			await criarEvento({ acao: 'aprovar_documento', entidade: 'documento', em: diasAtras(3, AGORA) })
			await criarEvento({
				acao: 'pedir_documento_personalizado',
				entidade: 'documento_personalizado',
				em: diasAtras(2, AGORA),
			})
			await criarEvento({
				acao: 'cancelar_pedido_de_documento',
				entidade: 'documento_personalizado',
				em: diasAtras(1, AGORA),
			})
			await criarEvento({ acao: 'registrar_simulacao', entidade: 'simulacao', em: diasAtras(1, AGORA) })
			await criarEvento({ acao: 'abrir_lead', entidade: 'lead', em: diasAtras(1, AGORA) })

			const tela = await ler({ categoria: 'DOCUMENTOS' })
			expect(tela.eventos.map(e => e.acao)).toEqual([
				'cancelar_pedido_de_documento',
				'pedir_documento_personalizado',
				'aprovar_documento',
			])
			expect(tela.total).toBe(3)
		})

		/** Task 106.5, E-3b: a atribuição da pré-análise dá acesso aos documentos do onboarding, e entra em Documentos. */
		it('Documentos inclui a atribuição da pré-análise', async () => {
			await criarEvento({ acao: 'atribuir_pre_analise', entidade: 'pre_analise', em: diasAtras(1, AGORA) })
			await criarEvento({ acao: 'abrir_lead', entidade: 'lead', em: diasAtras(1, AGORA) })

			expect((await ler({ categoria: 'DOCUMENTOS' })).eventos.map(e => e.acao)).toEqual([
				'atribuir_pre_analise',
			])
		})

		it('a busca acha pelo cliente (nome ou CPF) ou pela unidade', async () => {
			const ana = await criarCliente({ nome: 'Ana Paula Santos', cpf: '52998224725' })
			const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
			const u = await criarUnidade(emp.id, { bloco: 'T2', numero: '704' })
			await criarEvento({ acao: 'aprovar_documento', clienteId: ana.id, em: diasAtras(1, AGORA) })
			await criarEvento({
				acao: 'bloquear_unidade',
				entidade: 'unidade',
				entidadeId: u.id,
				em: diasAtras(1, AGORA),
			})
			await criarEvento({ acao: 'outra_coisa', em: diasAtras(1, AGORA) })

			expect((await ler({ busca: 'ana paula' })).eventos.map(e => e.acao)).toEqual(['aprovar_documento'])
			expect((await ler({ busca: '529.982' })).eventos.map(e => e.acao)).toEqual(['aprovar_documento'])
			expect((await ler({ busca: 'T2 · 704' })).eventos.map(e => e.acao)).toEqual(['bloquear_unidade'])
			expect((await ler({ busca: 'vale' })).eventos.map(e => e.acao)).toEqual(['bloquear_unidade'])
			expect((await ler({ busca: '%' })).total).toBe(0)
		})

		/**
		 * Revisar-pr da #153: os dígitos de "T2 · 704" (2704) eram comparados com o CPF, e o cliente
		 * cujo CPF tem 2704 aparecia na busca pela unidade. O CPF só entra quando o texto é de CPF.
		 */
		it('buscar a unidade não traz o cliente cujo CPF tem os dígitos dela', async () => {
			const alheio = await criarCliente({ nome: 'Bruno Reis', cpf: '11127040011' })
			const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
			const u = await criarUnidade(emp.id, { bloco: 'T2', numero: '704' })
			await criarEvento({ acao: 'do_cliente', clienteId: alheio.id, em: diasAtras(1, AGORA) })
			await criarEvento({
				acao: 'da_unidade',
				entidade: 'unidade',
				entidadeId: u.id,
				em: diasAtras(1, AGORA),
			})

			expect((await ler({ busca: 'T2 · 704' })).eventos.map(e => e.acao)).toEqual(['da_unidade'])
			expect((await ler({ busca: '111.270' })).eventos.map(e => e.acao)).toEqual(['do_cliente'])
		})

		it('as opções de pessoa são quem agiu no período, sem o recorte de pessoa', async () => {
			const autor = (autorId: string, autorNome: string, dias: number) =>
				criarEvento({ acao: 'x', autorTipo: 'USUARIO', autorId, autorNome, em: diasAtras(dias, AGORA) })
			await autor(CORRETOR_ID, 'Marina Souza', 1)
			await autor(CORRESPONDENTE_ID, 'Rodrigo Caldas', 2)
			await autor(ADMIN_ID, 'Fora do período', 40)
			await criarEvento({ acao: 'sistema', autorTipo: 'SISTEMA', em: diasAtras(1, AGORA) })

			const tela = await ler({ autorId: CORRETOR_ID })
			expect(tela.total).toBe(1)
			expect(tela.autores).toEqual([
				{ id: CORRETOR_ID, nome: 'Marina Souza' },
				{ id: CORRESPONDENTE_ID, nome: 'Rodrigo Caldas' },
			])
		})
	})
})
