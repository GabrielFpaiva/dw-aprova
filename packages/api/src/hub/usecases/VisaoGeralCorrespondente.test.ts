import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { preAnalise } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarCorrespondente,
	criarDocumento,
	criarEmpreendimento,
	criarNegociacao,
	criarProcessoCompleto,
	criarUnidade,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import type { InjectionToken } from 'tsyringe-neo'
import { ZodError } from 'zod'
import { VisaoGeralCorrespondente } from './VisaoGeralCorrespondente'

const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
/** Banco remoto: semear uma dúzia de linhas passa dos 5 s padrão. */
const LENTO = 60_000
const AGORA = new Date('2026-09-22T15:00:00-03:00')

describe('hub · C01 visão geral do correspondente', () => {
	let bed: TestBed
	const ler = (ctx: object = correspondente, input = {}) =>
		bed.resolve<VisaoGeralCorrespondente>(VisaoGeralCorrespondente).execute(input, ctx as never)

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

	const processo = (
		cliente: string,
		etapa: string,
		parado: number,
		extra: Record<string, unknown> = {},
		correspondenteId: string | null = CORRESPONDENTE_ID,
	) =>
		criarProcessoCompleto({
			cliente,
			correspondenteId,
			corretorId: CORRETOR_ID,
			processo: { etapa: etapa as never, atualizadoEm: diasAtras(parado, AGORA), ...extra },
		})

	it(
		'só os processos abertos dele, com situação e ação, o que espera ele primeiro',
		async () => {
			const outro = await criarCorrespondente({ nome: 'Fernanda Melo' })
			await processo('Em análise antigo', 'EM_ANALISE', 11, { protocolo: '2026-0841' })
			await processo('Enviado', 'DOCUMENTACAO_ENVIADA', 2, { protocolo: '2026-0850' })
			await processo('Inconforme', 'INCONFORME', 4, { protocolo: '2026-0798' })
			await processo('Simular', 'ANALISE_CREDITO', 1)
			await processo('Analisar', 'DOCUMENTOS_RECEBIDOS', 2)
			await processo('Enviar', 'AGUARDANDO_ASSINATURA', 3)
			await processo('Aguardando aceite', 'SIMULACAO', 20)
			await processo('Conforme', 'CONFORME', 30, {
				protocolo: '2026-0600',
				encerradoEm: diasAtras(29, AGORA),
			})
			await processo('De outro', 'DOCUMENTOS_RECEBIDOS', 40, {}, outro.id)
			await processo('Sem dono', 'DOCUMENTOS_RECEBIDOS', 40, {}, null)

			const tela = await ler()

			// A C01 mostra as seis primeiras de sete: o "Aguardando aceite" fica atrás do "Ver todos".
			expect(tela.total).toBe(7)
			expect(tela.processos.map(p => [p.cliente, p.situacao, p.acao])).toEqual([
				['Enviar', 'ENVIAR', 'REGISTRAR_ENVIO'],
				['Analisar', 'ANALISAR_CREDITO', 'ABRIR'],
				['Simular', 'SIMULAR', 'CADASTRAR_SIMULACAO'],
				['Inconforme', 'INCONFORME', 'ABRIR'],
				['Em análise antigo', 'EM_ANALISE', 'REGISTRAR_CONFORMIDADE'],
				['Enviado', 'EM_ANALISE', 'REGISTRAR_CONFORMIDADE'],
			])
			expect(tela.processos[4]).toMatchObject({
				unidade: expect.stringMatching(/^Reserva do Vale · T2 · /),
				protocolo: '2026-0841',
				etapa: 'EM_ANALISE',
				paradoDesdeEm: diasAtras(11, AGORA),
			})
		},
		LENTO,
	)

	it(
		'indicadores: esperam você, em análise com o mais antigo, pendências paradas há mais de 3 dias',
		async () => {
			await processo('A', 'ANALISE_CREDITO', 1)
			await processo('B', 'ANALISE_CREDITO', 2)
			await processo('C', 'AGUARDANDO_ASSINATURA', 1)
			await processo('H', 'DOCUMENTOS_RECEBIDOS', 1)
			await processo('D', 'EM_ANALISE', 11, { protocolo: 'P-1' })
			await processo('E', 'DOCUMENTACAO_ENVIADA', 5, { protocolo: 'P-2' })
			await processo('F', 'INCONFORME', 4, { protocolo: 'P-3' })
			await processo('G', 'INCONFORME', 1, { protocolo: 'P-4' })

			const { indicadores } = await ler()

			expect(indicadores).toEqual({
				esperamVoce: { analisar: 1, simular: 2, enviar: 1 },
				emAnalise: { total: 2, maisAntigoDesdeEm: diasAtras(11, AGORA) },
				pendencias: { total: 2, paradasHaMaisDe3Dias: 1 },
			})
		},
		LENTO,
	)

	it(
		'sem processo, a tela vem zerada; o administrador não entra',
		async () => {
			const tela = await ler()

			expect(tela).toEqual({
				empreendimentos: [],
				indicadores: {
					esperamVoce: { analisar: 0, simular: 0, enviar: 0 },
					emAnalise: { total: 0, maisAntigoDesdeEm: null },
					pendencias: { total: 0, paradasHaMaisDe3Dias: 0 },
				},
				total: 0,
				processos: [],
				preAnalises: [],
			})
			expect(await erroDe(ler(gerente))).toMatchObject({ code: 'NAO_AUTORIZADO' })
		},
		LENTO,
	)

	/** Task 106.5 (C-E17): o painel "Pré-análises" da C01 traz só as abertas com ele, com os documentos aguardando. */
	describe('pré-análises (task 106.5)', () => {
		const comPreAnalise = async (
			nome: string,
			correspondenteId: string | null,
			abertaEm: Date,
			encerradaEm: Date | null = null,
		) => {
			const c = await criarCliente({ nome, corretorId: CORRETOR_ID })
			await db.insert(preAnalise).values({ clienteId: c.id, correspondenteId, abertaEm, encerradaEm })
			return c
		}

		it(
			'só as abertas com ele: outro correspondente, encerrada e órfã não entram; a mais antiga primeiro',
			async () => {
				const outro = await criarCorrespondente({ nome: 'Fernanda Melo' })
				const nova = await comPreAnalise('Nova', CORRESPONDENTE_ID, diasAtras(1, AGORA))
				const antiga = await comPreAnalise('Antiga', CORRESPONDENTE_ID, diasAtras(4, AGORA))
				const docNova = await criarDocumento({
					clienteId: nova.id,
					tipo: 'RG_CPF',
					situacao: 'AGUARDANDO_REVISAO',
				})
				const docAntiga = await criarDocumento({
					clienteId: antiga.id,
					tipo: 'COMPROVANTE_RESIDENCIA',
					situacao: 'AGUARDANDO_REVISAO',
				})
				for (const [nome, dono, encerrada] of [
					['De outro', outro.id, null],
					['Encerrada', CORRESPONDENTE_ID, diasAtras(1, AGORA)],
					['Órfã', null, null],
				] as const) {
					const c = await comPreAnalise(nome, dono, diasAtras(5, AGORA), encerrada)
					await criarDocumento({ clienteId: c.id, tipo: 'RG_CPF', situacao: 'AGUARDANDO_REVISAO' })
				}

				const { preAnalises } = await ler()

				expect(preAnalises).toEqual([
					{
						clienteId: antiga.id,
						cliente: 'Antiga',
						abertaEm: diasAtras(4, AGORA),
						aguardando: 1,
						documentos: [
							{ id: docAntiga.id, tipo: 'COMPROVANTE_RESIDENCIA', situacao: 'AGUARDANDO_REVISAO' },
						],
					},
					{
						clienteId: nova.id,
						cliente: 'Nova',
						abertaEm: diasAtras(1, AGORA),
						aguardando: 1,
						documentos: [{ id: docNova.id, tipo: 'RG_CPF', situacao: 'AGUARDANDO_REVISAO' }],
					},
				])
			},
			LENTO,
		)

		it(
			'só os documentos do onboarding aguardando entram: aprovado, devolvido, de negociação e do WhatsApp ficam de fora',
			async () => {
				const c = await comPreAnalise('Ana', CORRESPONDENTE_ID, diasAtras(2, AGORA))
				const negociacaoDela = await criarNegociacao({
					clienteId: c.id,
					unidadeId: (await criarUnidade((await criarEmpreendimento()).id)).id,
					corretorId: CORRETOR_ID,
				})
				const residencia = await criarDocumento({
					clienteId: c.id,
					tipo: 'COMPROVANTE_RESIDENCIA',
					situacao: 'AGUARDANDO_REVISAO',
				})
				const contracheque = await criarDocumento({
					clienteId: c.id,
					tipo: 'CONTRACHEQUE',
					situacao: 'AGUARDANDO_REVISAO',
				})
				await criarDocumento({ clienteId: c.id, tipo: 'RG_CPF', situacao: 'APROVADO' })
				await criarDocumento({ clienteId: c.id, tipo: 'EXTRATO_BANCARIO', situacao: 'DEVOLVIDO' })
				await criarDocumento({
					clienteId: c.id,
					negociacaoId: negociacaoDela.id,
					tipo: 'COMPROVANTE_RENDA',
					situacao: 'AGUARDANDO_REVISAO',
				})
				await criarDocumento({
					clienteId: c.id,
					tipo: 'COMPROVANTE_RENDA',
					situacao: 'AGUARDANDO_REVISAO',
					origem: 'WHATSAPP',
				})

				const { preAnalises } = await ler()

				expect(preAnalises).toHaveLength(1)
				expect(preAnalises[0]?.aguardando).toBe(2)
				expect(preAnalises[0]?.documentos.map(d => d.id).sort()).toEqual(
					[residencia.id, contracheque.id].sort(),
				)
			},
			LENTO,
		)

		it(
			'sem pré-análise com ele, a lista vem vazia; o gerente não lê',
			async () => {
				await processo('Com processo', 'EM_ANALISE', 3, { protocolo: 'P-1' })

				expect((await ler()).preAnalises).toEqual([])
				expect(await erroDe(ler(gerente))).toMatchObject({ code: 'NAO_AUTORIZADO' })
			},
			LENTO,
		)
	})

	/** Task 20: o seletor "Todos os empreendimentos" da C01 recorta a tela inteira no servidor. */
	it(
		'o empreendimento recorta indicadores e lista; as opções são os dos processos abertos dele',
		async () => {
			const vale = await criarProcessoCompleto({
				cliente: 'No Vale',
				empreendimento: 'Reserva do Vale',
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
				processo: { etapa: 'DOCUMENTOS_RECEBIDOS', atualizadoEm: diasAtras(1, AGORA) },
			})
			const serra = await criarProcessoCompleto({
				cliente: 'Na Serra',
				empreendimento: 'Alto da Serra',
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
				processo: { etapa: 'INCONFORME', atualizadoEm: diasAtras(5, AGORA) },
			})
			const outro = await criarCorrespondente({ nome: 'Fernanda Melo' })
			await criarProcessoCompleto({
				cliente: 'De outro',
				empreendimento: 'Mar Azul',
				correspondenteId: outro.id,
				corretorId: CORRETOR_ID,
			})

			const tudo = await ler()
			expect(tudo.empreendimentos).toEqual([
				{ id: serra.u.empreendimentoId, nome: 'Alto da Serra' },
				{ id: vale.u.empreendimentoId, nome: 'Reserva do Vale' },
			])

			const soSerra = await ler(correspondente, { empreendimentoId: serra.u.empreendimentoId })
			expect(soSerra.total).toBe(1)
			expect(soSerra.processos.map(p => p.cliente)).toEqual(['Na Serra'])
			expect(soSerra.indicadores.esperamVoce.simular).toBe(0)
			expect(soSerra.indicadores.pendencias.total).toBe(1)
			expect(soSerra.empreendimentos).toHaveLength(2)
			expect(await erroDe(ler(correspondente, { empreendimentoId: 'serra' }))).toBeInstanceOf(ZodError)
		},
		LENTO,
	)
})
