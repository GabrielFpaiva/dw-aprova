import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarCorrespondente,
	criarEmpreendimento,
	criarNegociacao,
	criarProcessoCompleto,
	criarUnidade,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { ZodError } from 'zod'
import { BuscaGlobal } from './BuscaGlobal'

const corretorA = { usuario: { id: CORRETOR_ID, email: 'a@dw.com', papel: Papel.CORRETOR } }
const corretorB = { usuario: { id: OUTRO_CORRETOR, email: 'b@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'c@dw.com', papel: Papel.CORRESPONDENTE },
}
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

/** Banco remoto: semear uma dúzia de linhas passa dos 5 s padrão. */
const LENTO = 60_000

describe('hub · G01 busca global da navbar', () => {
	let bed: TestBed
	let proximo = 0
	const buscar = (q: string, ctx: ExecutionContext = corretorA) =>
		bed.resolve<BuscaGlobal>(BuscaGlobal).execute({ q }, ctx)
	const nomes = (itens: readonly { nome?: string; cliente?: string }[]) => itens.map(i => i.nome ?? i.cliente)

	/** Cliente com negociação viva numa unidade nova da Reserva do Vale. */
	const comNegociacao = async (nome: string, corretorId: string, cpf?: string) => {
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const cliente = await criarCliente({ corretorId, nome, ...(cpf ? { cpf } : {}) })
		const unidade = await criarUnidade(emp.id, { bloco: 'T2', numero: String(700 + proximo++) })
		const negociacao = await criarNegociacao({ clienteId: cliente.id, unidadeId: unidade.id, corretorId })
		return { cliente, negociacao }
	}

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		proximo = 0
	})

	afterAll(() => bed.destroy())

	describe('o recorte por papel', () => {
		it(
			'o corretor B não acha o cliente nem a negociação do corretor A',
			async () => {
				await comNegociacao('Ana Paula Santos', CORRETOR_ID, '52998224725')

				const deA = await buscar('ana paula', corretorA)
				const deB = await buscar('ana paula', corretorB)
				const peloCpf = await buscar('998224', corretorB)

				expect(nomes(deA.clientes.itens)).toEqual(['Ana Paula Santos'])
				expect(nomes(deA.negociacoes.itens)).toEqual(['Ana Paula Santos'])
				expect(deB.clientes.itens).toEqual([])
				expect(deB.negociacoes.itens).toEqual([])
				expect(peloCpf.clientes.itens).toEqual([])
				expect(peloCpf.negociacoes.itens).toEqual([])
			},
			LENTO,
		)

		it(
			'o corretor não recebe processos: quem conduz o financiamento é o correspondente',
			async () => {
				await criarProcessoCompleto({
					correspondenteId: CORRESPONDENTE_ID,
					corretorId: CORRETOR_ID,
					cliente: 'Ana Paula Santos',
				})

				const { clientes, processos } = await buscar('ana paula', corretorA)

				expect(nomes(clientes.itens)).toEqual(['Ana Paula Santos'])
				expect(processos.itens).toEqual([])
			},
			LENTO,
		)

		it(
			'o correspondente só acha os processos atribuídos a ele, e nenhum cliente ou negociação',
			async () => {
				const outro = await criarCorrespondente()
				const meu = await criarProcessoCompleto({
					correspondenteId: CORRESPONDENTE_ID,
					corretorId: CORRETOR_ID,
					cliente: 'Ana Paula Santos',
				})
				await criarProcessoCompleto({
					correspondenteId: outro.id,
					corretorId: CORRETOR_ID,
					cliente: 'Ana Paula Ribeiro',
				})
				await criarProcessoCompleto({
					correspondenteId: null,
					corretorId: CORRETOR_ID,
					cliente: 'Ana Paula Lima',
				})

				const resultado = await buscar('ana paula', correspondente)

				expect(resultado.processos.itens.map(p => [p.id, p.cliente, p.negociacaoId])).toEqual([
					[meu.p.id, 'Ana Paula Santos', meu.n.id],
				])
				expect(resultado.processos.itens[0]?.etapa).toBe('DOCUMENTOS_RECEBIDOS')
				expect(resultado.processos.itens[0]?.unidade).toMatch(/^Reserva do Vale · T2 · \d+$/)
				expect(resultado.clientes.itens).toEqual([])
				expect(resultado.negociacoes.itens).toEqual([])
			},
			LENTO,
		)

		it(
			'o Gerente acha tudo: os clientes das duas carteiras, as negociações e os processos',
			async () => {
				await comNegociacao('Ana Paula Santos', CORRETOR_ID)
				await comNegociacao('Ana Paula Ribeiro', OUTRO_CORRETOR)
				await criarProcessoCompleto({
					correspondenteId: CORRESPONDENTE_ID,
					corretorId: CORRETOR_ID,
					cliente: 'Ana Paula Lima',
				})
				await criarCliente({ corretorId: null, nome: 'Ana Paula sem corretor' })

				const r = await buscar('ana paula', gerente)

				expect(nomes(r.clientes.itens).sort()).toEqual([
					'Ana Paula Lima',
					'Ana Paula Ribeiro',
					'Ana Paula Santos',
					'Ana Paula sem corretor',
				])
				expect(nomes(r.negociacoes.itens).sort()).toEqual([
					'Ana Paula Lima',
					'Ana Paula Ribeiro',
					'Ana Paula Santos',
				])
				expect(nomes(r.processos.itens)).toEqual(['Ana Paula Lima'])
				expect(r.clientes.itens.find(c => c.nome === 'Ana Paula Ribeiro')?.corretor).toBe('Outro Corretor')
			},
			LENTO,
		)

		it('o cliente do app não busca no Hub', async () => {
			const { error } = await tryCatchAsync(() =>
				buscar('ana', { usuario: { id: ADMIN_ID, email: 'x@dw.com', papel: Papel.CLIENTE } }),
			)
			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		})
	})

	describe('o termo', () => {
		it(
			'acha pelo nome em qualquer trecho, sem diferença de maiúsculas',
			async () => {
				await criarCliente({ corretorId: CORRETOR_ID, nome: 'Thiago Souza' })
				await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana Paula' })

				expect(nomes((await buscar('SOUZA')).clientes.itens)).toEqual(['Thiago Souza'])
			},
			LENTO,
		)

		it(
			'acha pelos dígitos do CPF, com ou sem pontuação, e nunca devolve o CPF inteiro',
			async () => {
				await comNegociacao('Thiago Souza', CORRETOR_ID, '52998224725')
				await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana Paula', cpf: '15350946056' })

				const pontuado = await buscar('529.982.247-25')
				const trecho = await buscar('8224')

				expect(nomes(pontuado.clientes.itens)).toEqual(['Thiago Souza'])
				expect(nomes(trecho.clientes.itens)).toEqual(['Thiago Souza'])
				expect(nomes(trecho.negociacoes.itens)).toEqual(['Thiago Souza'])
				expect(trecho.clientes.itens[0]?.cpf).toBe('•••.982.•••-••')
				expect(trecho.negociacoes.itens[0]?.cpf).toBe('•••.982.•••-••')
				expect(JSON.stringify(trecho)).not.toContain('52998224725')
			},
			LENTO,
		)

		it(
			'com menos de 3 dígitos, não busca pelo CPF',
			async () => {
				await criarCliente({ corretorId: CORRETOR_ID, nome: 'Thiago Souza', cpf: '52998224725' })

				expect((await buscar('52')).clientes.itens).toEqual([])
				expect(nomes((await buscar('529')).clientes.itens)).toEqual(['Thiago Souza'])
			},
			LENTO,
		)

		it(
			'% e _ são letras, não curingas',
			async () => {
				await criarCliente({ corretorId: CORRETOR_ID, nome: 'Thiago Souza' })

				expect((await buscar('%%')).clientes.itens).toEqual([])
				// `_` casaria qualquer letra: "Thiago_Souza" acharia "Thiago Souza".
				expect((await buscar('Thiago_Souza')).clientes.itens).toEqual([])
			},
			LENTO,
		)

		it('termo de uma letra só é recusado: a navbar só busca a partir de duas', async () => {
			const { error } = await tryCatchAsync(() => buscar(' a '))
			// o `Router` responde este `ZodError` como 400 ENTRADA_INVALIDA
			expect(error).toBeInstanceOf(ZodError)
		})
	})

	it(
		'cada grupo traz no máximo 5, os que começam pelo termo primeiro, e diz que há mais',
		async () => {
			for (let i = 0; i < 6; i++) await criarCliente({ corretorId: CORRETOR_ID, nome: `Maria Ana ${i}` })
			await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana Clara' })

			const { clientes } = await buscar('ana')

			expect(clientes.itens).toHaveLength(5)
			expect(clientes.itens[0]?.nome).toBe('Ana Clara')
			expect(clientes.temMais).toBe(true)
			expect((await buscar('ana clara')).clientes.temMais).toBe(false)
		},
		LENTO,
	)
})
