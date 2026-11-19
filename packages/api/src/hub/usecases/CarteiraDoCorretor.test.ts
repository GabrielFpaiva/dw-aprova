import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { EstadoCivil, TipoRenda } from '@cliente/enums'
import { TipoDocumento } from '@documento/enums'
import { exigencias } from '@documento/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { negociacao } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarDocumento,
	criarEmpreendimento,
	criarInteresse,
	criarLead,
	criarNegociacao,
	criarProcesso,
	criarSimulacao,
	criarSolicitacao,
	criarUnidade,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { ZodError } from 'zod'
import { CarteiraDoCorretor } from './CarteiraDoCorretor'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

describe('hub · B04 carteira do corretor', () => {
	let bed: TestBed
	let empreendimentoId: string
	let proximo = 0
	const ler = (input = {}, ctx = corretor) =>
		bed.resolve<CarteiraDoCorretor>(CarteiraDoCorretor).execute(input, ctx)

	/** Uma unidade nova a cada chamada: a negociação segura a unidade dela. */
	const unidade = () => criarUnidade(empreendimentoId, { bloco: 'T2', numero: String(700 + proximo++) })

	/**
	 * Cliente da carteira, de renda formal, com negociação viva e as duas levas completas (spec
	 * 2026-09-28 e task 105). `faltando` deixa de criar uma cópia daquele tipo; `estadoCivil` decide a
	 * certidão da segunda leva; `soAPrimeira` é o cliente que ainda não chegou à segunda (o realista até o aceite).
	 */
	const comNegociacao = async (
		nome: string,
		faltando?: string,
		estadoCivil: EstadoCivil | null = null,
		soAPrimeira = false,
	) => {
		const cliente = await criarCliente({
			corretorId: CORRETOR_ID,
			nome,
			rendaTipo: TipoRenda.FORMAL,
			estadoCivil,
		})
		const negociacao = await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: (await unidade()).id,
			corretorId: CORRETOR_ID,
			correspondenteId: CORRESPONDENTE_ID,
		})
		const perfil = { renda: TipoRenda.FORMAL, estadoCivil }
		const exigidas = [
			...exigencias('PRIMEIRA', perfil),
			...(soAPrimeira ? [] : exigencias('SEGUNDA', perfil)),
		]
		for (const { tipo, quantidade } of exigidas) {
			const copias = tipo === faltando ? quantidade - 1 : quantidade
			for (let i = 0; i < copias; i++) {
				await criarDocumento({
					clienteId: cliente.id,
					negociacaoId: negociacao.id,
					tipo,
					situacao: 'APROVADO',
					tentativa: i + 1,
				})
			}
		}
		return { cliente, negociacao }
	}

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		empreendimentoId = (await criarEmpreendimento({ nome: 'Reserva do Vale' })).id
		proximo = 0
	})

	afterAll(() => bed.destroy())

	/**
	 * Anexo B, item 33: a busca era local, sobre as 50 linhas lidas, e comparava o CPF mascarado
	 * ("•••.982.•••-••"): quem estava fora das 50 ou era buscado pelo CPF não aparecia.
	 */
	describe('a busca, no servidor', () => {
		it('acha pelo nome, sem diferença de maiúsculas, só na carteira dele', async () => {
			await criarCliente({ corretorId: CORRETOR_ID, nome: 'Thiago Souza' })
			await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana Paula' })
			await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'Thiago de Outro' })

			const { clientes } = await ler({ busca: 'thiago' })

			expect(clientes.map(c => c.nome)).toEqual(['Thiago Souza'])
		})

		it('acha pelos dígitos do CPF, com ou sem pontuação', async () => {
			await criarCliente({ corretorId: CORRETOR_ID, nome: 'Thiago Souza', cpf: '52998224725' })
			await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana Paula', cpf: '15350946056' })

			expect((await ler({ busca: '529.982.247-25' })).clientes.map(c => c.nome)).toEqual(['Thiago Souza'])
			expect((await ler({ busca: '5299822' })).clientes.map(c => c.nome)).toEqual(['Thiago Souza'])
		})

		it('% e _ na busca são letras, não curingas', async () => {
			await criarCliente({ corretorId: CORRETOR_ID, nome: 'Thiago Souza' })

			expect((await ler({ busca: '%' })).clientes).toHaveLength(0)
			// `_` casaria qualquer letra: "Thiago_Souza" acharia "Thiago Souza".
			expect((await ler({ busca: 'Thiago_Souza' })).clientes).toHaveLength(0)
		})
	})

	it('só o corretor lê', async () => {
		for (const ctx of [
			gerente,
			{ usuario: { id: CORRESPONDENTE_ID, email: 'c@dw.com', papel: Papel.CORRESPONDENTE } },
		]) {
			const { error } = await tryCatchAsync(() => ler({}, ctx))
			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})

	it('a carteira é só dele, com CPF mascarado e o correspondente da negociação', async () => {
		await comNegociacao('Ana Paula Santos')
		const deOutro = await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'De outro' })
		await criarNegociacao({
			clienteId: deOutro.id,
			unidadeId: (await unidade()).id,
			corretorId: OUTRO_CORRETOR,
		})

		const { clientes } = await ler()

		expect(clientes.map(c => c.nome)).toEqual(['Ana Paula Santos'])
		expect(clientes[0]?.cpf).toMatch(/^•••\.\d{3}\.•••-••$/)
		expect(clientes[0]?.correspondente).not.toBeNull()
	})

	/** Task 41: o entregue tem etapa própria, e fica em "Em negociação", como o contrato assinado. */
	it('o imóvel entregue tem etapa própria, na aba em negociação', async () => {
		const { negociacao: assinada } = await comNegociacao('Contrato')
		const { negociacao: entregue } = await comNegociacao('Entregue')
		await db.update(negociacao).set({ etapa: 'CONTRATO_ASSINADO' }).where(eq(negociacao.id, assinada.id))
		await db.update(negociacao).set({ etapa: 'IMOVEL_ENTREGUE' }).where(eq(negociacao.id, entregue.id))

		const { clientes, contagem } = await ler({ aba: 'EM_NEGOCIACAO' })

		expect(contagem.EM_NEGOCIACAO).toBe(2)
		expect(Object.fromEntries(clientes.map(c => [c.nome, c.etapa]))).toEqual({
			Contrato: 'CONTRATO_ASSINADO',
			Entregue: 'IMOVEL_ENTREGUE',
		})
	})

	it('as três abas repartem a carteira inteira', async () => {
		await comNegociacao('Em negociação')
		const { cliente, negociacao } = await comNegociacao('Faltando documento')
		await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: negociacao.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'ilegível',
		})
		await criarCliente({ corretorId: CORRETOR_ID, nome: 'Sem nada' })

		const { contagem } = await ler()

		expect(contagem.TODOS).toBe(3)
		expect(contagem.EM_NEGOCIACAO).toBe(1)
		expect(contagem.AGUARDANDO_DOCUMENTO).toBe(1)
		expect(contagem.SEM_NEGOCIACAO).toBe(1)
	})

	it('falta um tipo exigido: o cliente também aguarda documento', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Sem nenhum papel' })
		await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: (await unidade()).id,
			corretorId: CORRETOR_ID,
		})

		const { contagem, clientes } = await ler()

		expect(contagem.AGUARDANDO_DOCUMENTO).toBe(1)
		expect(clientes[0]?.etapa).toBe('DOCUMENTOS')
	})

	it('renda formal com um contracheque só: o cliente aguarda documento', async () => {
		await comNegociacao('Um contracheque', 'CONTRACHEQUE')

		const { contagem, clientes } = await ler()

		expect(contagem.AGUARDANDO_DOCUMENTO).toBe(1)
		expect(clientes[0]?.etapa).toBe('DOCUMENTOS')
	})

	/**
	 * Review do Codex na #297: a carteira conta o que chegou como o `oQueFalta` e o próximo passo (`documentacaoQueFalta`).
	 * O envio que não terminou e o abandonado não ocupam a vaga; o documento do onboarding, sem negociação, ocupa.
	 */
	it('o contracheque em envio ou abandonado não ocupa a vaga: o cliente aguarda documento', async () => {
		const { cliente, negociacao } = await comNegociacao('Em envio', 'CONTRACHEQUE', null, true)
		for (const situacao of ['ENVIANDO', 'ABANDONADO'] as const)
			await criarDocumento({
				clienteId: cliente.id,
				negociacaoId: negociacao.id,
				tipo: 'CONTRACHEQUE',
				situacao,
				tentativa: 9,
			})

		const { contagem, clientes } = await ler()

		expect(contagem.AGUARDANDO_DOCUMENTO).toBe(1)
		expect(clientes[0]?.etapa).toBe('DOCUMENTOS')
	})

	it('o documento do onboarding, sem negociação, ocupa a vaga: o cliente não aguarda documento', async () => {
		const { cliente } = await comNegociacao('Identidade no celular', 'RG_CPF', null, true)
		await criarDocumento({ clienteId: cliente.id, negociacaoId: null, tipo: 'RG_CPF', situacao: 'APROVADO' })

		const { contagem, clientes } = await ler()

		expect(contagem.AGUARDANDO_DOCUMENTO).toBe(0)
		expect(clientes[0]?.etapa).not.toBe('DOCUMENTOS')
	})

	/**
	 * Task 105: a certidão da segunda leva sai do estado civil do cliente, também na carteira, que a cobra na
	 * assinatura (review da task 105).
	 */
	it('na assinatura, casado sem a certidão de estado civil aguarda documento; com ela e o resto, não', async () => {
		for (const [nome, faltando] of [
			['Casado sem certidão', TipoDocumento.CERTIDAO_ESTADO_CIVIL],
			['Casado completo', undefined],
		] as const) {
			const { negociacao } = await comNegociacao(nome, faltando, EstadoCivil.CASADO)
			await criarProcesso({
				negociacaoId: negociacao.id,
				etapa: 'AGUARDANDO_ASSINATURA',
				abertoPor: CORRESPONDENTE_ID,
			})
		}

		const { contagem } = await ler()

		expect(contagem.AGUARDANDO_DOCUMENTO).toBe(1)
	})

	describe('simulação pronta (spec da simulação por PDF, §5)', () => {
		// só a primeira leva: a segunda vem depois do aceite (review da task 105)
		const comProcesso = async (etapa: 'SIMULACAO' | 'AGUARDANDO_ASSINATURA' | 'DOCUMENTACAO_ENVIADA') => {
			const { negociacao } = await comNegociacao('Com simulação', undefined, null, true)
			const processo = await criarProcesso({
				negociacaoId: negociacao.id,
				etapa,
				abertoPor: CORRESPONDENTE_ID,
			})
			await criarSimulacao({ processoId: processo.id, registradaPor: CORRESPONDENTE_ID })
		}
		it('o processo em simulação vira "Simulação pronta", na aba em negociação', async () => {
			await comProcesso('SIMULACAO')
			const { contagem, clientes } = await ler()
			expect(clientes.map(c => c.etapa)).toEqual(['SIMULACAO_PRONTA'])
			expect(contagem.EM_NEGOCIACAO).toBe(1)
			expect((await ler({ aba: 'EM_NEGOCIACAO' })).clientes).toHaveLength(1)
		})
		it('enviado à Caixa, some sozinho e volta a ser financiamento', async () => {
			await comProcesso('DOCUMENTACAO_ENVIADA')
			expect((await ler()).clientes.map(c => c.etapa)).toEqual(['FINANCIAMENTO'])
		})

		/**
		 * Review da task 105: a segunda leva só é cobrada no envio ao banco. Contá-la antes punha todo cliente
		 * formal em "Documentos" no lugar de "Simulação pronta"; na assinatura, ela falta de verdade.
		 */
		it('aguardando assinatura sem a segunda leva, o cliente aguarda documento', async () => {
			await comProcesso('AGUARDANDO_ASSINATURA')
			const { contagem, clientes } = await ler()
			expect(contagem.AGUARDANDO_DOCUMENTO).toBe(1)
			expect(clientes.map(c => c.etapa)).toEqual(['DOCUMENTOS'])
		})
	})

	it('a aba filtra a lista e não a contagem', async () => {
		await comNegociacao('Em negociação')
		await criarCliente({ corretorId: CORRETOR_ID, nome: 'Sem nada' })

		const { clientes, contagem } = await ler({ aba: 'SEM_NEGOCIACAO' })

		expect(clientes.map(c => c.nome)).toEqual(['Sem nada'])
		expect(contagem.TODOS).toBe(2)
	})

	/** Task 20: o seletor "Todas as etapas" da B04 recorta pela etapa, junto da aba e da busca. */
	it('a etapa filtra a lista, com a aba e a busca, e não a contagem', async () => {
		await comNegociacao('Thiago Negociando')
		const soOlhando = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Thiago Olhando' })
		await criarInteresse({
			clienteId: soOlhando.id,
			unidadeId: (await unidade()).id,
			corretorId: CORRETOR_ID,
			estado: 'UNIDADE_ESCOLHIDA',
		})
		await criarCliente({ corretorId: CORRETOR_ID, nome: 'Outro Olhando' })

		const escolheram = await ler({ etapa: 'UNIDADE_ESCOLHIDA' })
		expect(escolheram.clientes.map(c => c.nome)).toEqual(['Thiago Olhando'])
		expect(escolheram.contagem.TODOS).toBe(3)
		expect((await ler({ etapa: 'UNIDADE_ESCOLHIDA', aba: 'EM_NEGOCIACAO' })).clientes).toHaveLength(0)
		expect((await ler({ etapa: 'NEGOCIACAO_INICIADA', busca: 'thiago' })).clientes.map(c => c.nome)).toEqual([
			'Thiago Negociando',
		])
	})

	it('etapa fora da lista é recusada', async () => {
		const { error } = await tryCatchAsync(() => ler({ etapa: 'QUALQUER' }))
		expect(error).toBeInstanceOf(ZodError)
	})

	it('a etapa distingue o lead sem contato do cliente que só não tem negociação', async () => {
		const novo = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Nunca ligaram' })
		await criarLead({ clienteId: novo.id, estado: 'CONTATO_PENDENTE' })
		const conversado = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Já conversaram' })
		await criarLead({ clienteId: conversado.id, estado: 'CONTATO_REALIZADO' })

		const { clientes } = await ler()
		const etapa = (nome: string) => clientes.find(c => c.nome === nome)?.etapa

		expect(etapa('Nunca ligaram')).toBe('SEM_CONTATO')
		expect(etapa('Já conversaram')).toBe('SEM_NEGOCIACAO')
	})

	it('uma troca pendente vence a etapa da negociação', async () => {
		const { negociacao } = await comNegociacao('Quer trocar')
		await criarSolicitacao({
			negociacaoId: negociacao.id,
			tipo: 'TROCA_DE_UNIDADE',
			estado: 'PENDENTE',
			solicitanteId: CORRETOR_ID,
		})

		const { clientes } = await ler()

		expect(clientes[0]?.etapa).toBe('TROCA_SOLICITADA')
	})

	it('o interesse aparece na etapa de quem ainda não tem negociação', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Só olhando' })
		await criarInteresse({
			clienteId: cliente.id,
			unidadeId: (await unidade()).id,
			corretorId: CORRETOR_ID,
			estado: 'UNIDADE_ESCOLHIDA',
		})

		const { clientes } = await ler()

		expect(clientes[0]?.etapa).toBe('UNIDADE_ESCOLHIDA')
		expect(clientes[0]?.unidade).toContain('Reserva do Vale')
	})

	it('a linha traz o telefone completo do cliente, para o WhatsApp', async () => {
		await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana Paula Santos', telefone: '83999994821' })
		await criarCliente({ corretorId: CORRETOR_ID, nome: 'Sem Telefone' })

		const { clientes } = await ler()

		expect(clientes.find(c => c.nome === 'Ana Paula Santos')?.telefone).toBe('83999994821')
		expect(clientes.find(c => c.nome === 'Sem Telefone')?.telefone).toBeNull()
	})

	/**
	 * O selo da ETAPA abre a B08. O id é o da negociação que decide a etapa, então o link sempre
	 * bate com o selo; negociação de outro corretor não vem, porque a B08 recusaria.
	 */
	/**
	 * Task 72: a etiqueta do crédito (task 65). O cliente com o crédito não aprovado seguia como
	 * "Financiamento" na B04; a linha diz o crédito, só quando a etapa é o financiamento.
	 */
	it('a linha em financiamento diz o crédito: esperando a análise ou não aprovado', async () => {
		const emFinanciamento = async (
			nome: string,
			etapa: 'DOCUMENTOS_RECEBIDOS' | 'CREDITO_NAO_APROVADO' | 'EM_ANALISE',
		) => {
			const { negociacao: n } = await comNegociacao(nome)
			await db.update(negociacao).set({ etapa: 'FINANCIAMENTO_EM_ANDAMENTO' }).where(eq(negociacao.id, n.id))
			const encerrado = etapa === 'CREDITO_NAO_APROVADO'
			await criarProcesso({
				negociacaoId: n.id,
				abertoPor: CORRESPONDENTE_ID,
				etapa,
				encerradoEm: encerrado ? new Date() : null,
			})
		}
		await emFinanciamento('Esperando análise', 'DOCUMENTOS_RECEBIDOS')
		await emFinanciamento('Recusado', 'CREDITO_NAO_APROVADO')
		await emFinanciamento('Na Caixa', 'EM_ANALISE')
		// o documento faltando fala mais alto que o crédito: a etapa é "Documentos", sem etiqueta
		const { negociacao: faltando } = await comNegociacao('Faltando documento', 'RG_CPF')
		await criarProcesso({ negociacaoId: faltando.id, abertoPor: CORRESPONDENTE_ID })

		const { clientes } = await ler()
		const linha = Object.fromEntries(clientes.map(c => [c.nome, [c.etapa, c.credito]]))

		expect(linha).toEqual({
			'Esperando análise': ['FINANCIAMENTO', 'AGUARDANDO_ANALISE'],
			Recusado: ['FINANCIAMENTO', 'NAO_APROVADO'],
			'Na Caixa': ['FINANCIAMENTO', null],
			'Faltando documento': ['DOCUMENTOS', null],
		})
	})

	it('a linha traz a negociação que decide a etapa, só se for dele', async () => {
		const { negociacao } = await comNegociacao('Com Negociação')
		await criarCliente({ corretorId: CORRETOR_ID, nome: 'Sem Negociação' })
		const deOutro = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Negociação de Outro' })
		await criarNegociacao({
			clienteId: deOutro.id,
			unidadeId: (await unidade()).id,
			corretorId: OUTRO_CORRETOR,
		})

		const { clientes } = await ler()

		const negociacaoDe = (nome: string) => clientes.find(c => c.nome === nome)?.negociacaoId
		expect(negociacaoDe('Com Negociação')).toBe(negociacao.id)
		expect(negociacaoDe('Sem Negociação')).toBeNull()
		expect(negociacaoDe('Negociação de Outro')).toBeNull()
	})
})
