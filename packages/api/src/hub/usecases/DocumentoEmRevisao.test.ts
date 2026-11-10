import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { DrizzleClienteRepository } from '@cliente/repositories'
import { DrizzleAcessoDocumentoRepository, DrizzleDocumentoRepository } from '@documento/repositories'
import { carregarNoAlcance } from '@documento/usecases/carregarNoAlcance'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { DrizzleNegociacaoRepository } from '@negociacao/repositories'
import { DrizzlePreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { negociacao, preAnalise } from '@shared/db/drizzle/schema'
import {
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarCorrespondente,
	criarDocumento,
	criarEmpreendimento,
	criarNegociacao,
	criarProcesso,
	criarProcessoCompleto,
	criarUnidade,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq } from 'drizzle-orm'
import type { InjectionToken } from 'tsyringe-neo'
import { DocumentoEmRevisao } from './DocumentoEmRevisao'

const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
/** Banco remoto: semear uma dúzia de linhas passa dos 5 s padrão. */
const LENTO = 60_000
const AGORA = new Date('2026-09-22T15:00:00-03:00')

describe('hub · C03/C07 documento em revisão', () => {
	let bed: TestBed
	const ler = (id: string) =>
		bed.resolve<DocumentoEmRevisao>(DocumentoEmRevisao).execute({ id }, correspondente)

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

	it(
		'a 2ª tentativa traz a data em que a anterior foi devolvida, e o processo dele para voltar',
		async () => {
			const { c, n, p } = await criarProcessoCompleto({
				cliente: 'Ana Paula Santos',
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
			})
			await criarDocumento({
				clienteId: c.id,
				negociacaoId: n.id,
				tipo: 'COMPROVANTE_RENDA',
				situacao: 'DEVOLVIDO',
				enviadoEm: diasAtras(10, AGORA),
				revisadoEm: diasAtras(8, AGORA),
				revisadoPor: CORRESPONDENTE_ID,
				motivoDevolucao: 'ilegível',
			})
			const segunda = await criarDocumento({
				clienteId: c.id,
				negociacaoId: n.id,
				tipo: 'COMPROVANTE_RENDA',
				situacao: 'AGUARDANDO_REVISAO',
				origem: 'WHATSAPP',
				anexadoPor: CORRETOR_ID,
				tentativa: 2,
				nomeArquivo: 'holerite agosto.pdf',
				tamanhoBytes: 482_000,
				enviadoEm: diasAtras(1, AGORA),
			})

			expect(await ler(segunda.id)).toEqual({
				id: segunda.id,
				tipo: 'COMPROVANTE_RENDA',
				situacao: 'AGUARDANDO_REVISAO',
				cliente: 'Ana Paula Santos',
				anexadoPor: 'Corretor de Teste',
				origem: 'WHATSAPP',
				enviadoEm: diasAtras(1, AGORA),
				tamanhoBytes: 482_000,
				nomeArquivo: 'holerite agosto.pdf',
				tentativa: 2,
				anteriorDevolvidaEm: diasAtras(8, AGORA),
				processoId: p.id,
				nome: null,
				descricao: null,
			})
		},
		LENTO,
	)

	it(
		'a 1ª tentativa, enviada pelo app, não tem anterior nem quem anexou',
		async () => {
			const { c } = await criarProcessoCompleto({
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
			})
			const doc = await criarDocumento({ clienteId: c.id, tipo: 'RG_CPF', situacao: 'APROVADO' })

			expect(await ler(doc.id)).toMatchObject({
				tentativa: 1,
				anteriorDevolvidaEm: null,
				anexadoPor: null,
				origem: 'APP',
			})
		},
		LENTO,
	)

	it(
		'documento de cliente de outro correspondente, ou inexistente, é 404',
		async () => {
			const outro = await criarCorrespondente()
			const { c } = await criarProcessoCompleto({ correspondenteId: outro.id, corretorId: CORRETOR_ID })
			const doc = await criarDocumento({ clienteId: c.id, tipo: 'RG_CPF', situacao: 'AGUARDANDO_REVISAO' })

			// `await expect(...).rejects` dentro do laço estourou o timeout no bun 1.3.4 (a leitura em si
			// responde em ms); o código de cada tentativa vai para a lista e a asserção é uma só.
			const codigos: string[] = []
			for (const id of [doc.id, randomUUID()])
				codigos.push(
					await ler(id).then(
						() => 'ENCONTRADO',
						(e: { code: string }) => e.code,
					),
				)
			expect(codigos).toEqual(['DOCUMENTO_NAO_ENCONTRADO', 'DOCUMENTO_NAO_ENCONTRADO'])
		},
		LENTO,
	)

	it(
		'documento de uma negociação antiga do cliente, de outro correspondente, não abre',
		async () => {
			const outro = await criarCorrespondente()
			const { c } = await criarProcessoCompleto({
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
			})
			const antiga = await criarNegociacao({
				clienteId: c.id,
				unidadeId: (await criarUnidade((await criarEmpreendimento()).id)).id,
				corretorId: CORRETOR_ID,
				correspondenteId: outro.id,
				etapa: 'CANCELADA',
				encerradaEm: diasAtras(30, AGORA),
				motivoEncerramento: 'cliente desistiu',
			})
			const daAntiga = await criarDocumento({
				clienteId: c.id,
				negociacaoId: antiga.id,
				tipo: 'RG_CPF',
				situacao: 'APROVADO',
			})

			expect(await erroDe(ler(daAntiga.id))).toMatchObject({ code: 'DOCUMENTO_NAO_ENCONTRADO' })
		},
		LENTO,
	)

	it(
		'documento do onboarding abre com a negociação dele ativa, e não depois de encerrada',
		async () => {
			const { c, n } = await criarProcessoCompleto({
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
			})
			const doOnboarding = await criarDocumento({
				clienteId: c.id,
				tipo: 'RG_CPF',
				situacao: 'AGUARDANDO_REVISAO',
			})

			expect((await ler(doOnboarding.id)).id).toBe(doOnboarding.id)

			await db
				.update(negociacao)
				.set({
					etapa: 'CANCELADA',
					encerradaEm: AGORA,
					acessoCorretorAte: AGORA,
					motivoEncerramento: 'desistiu',
				})
				.where(eq(negociacao.id, n.id))

			expect(await erroDe(ler(doOnboarding.id))).toMatchObject({ code: 'DOCUMENTO_NAO_ENCONTRADO' })
		},
		LENTO,
	)

	it(
		'o reenvio da correção do onboarding é a 2ª tentativa, com a data da devolução',
		async () => {
			const { c, n } = await criarProcessoCompleto({
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
			})
			await criarDocumento({
				clienteId: c.id,
				tipo: 'RG_CPF',
				situacao: 'DEVOLVIDO',
				revisadoEm: diasAtras(3, AGORA),
				revisadoPor: CORRESPONDENTE_ID,
				motivoDevolucao: 'foto cortada',
			})
			const reenvio = await criarDocumento({
				clienteId: c.id,
				negociacaoId: n.id,
				tipo: 'RG_CPF',
				situacao: 'AGUARDANDO_REVISAO',
				anexadoPor: CORRETOR_ID,
				origem: 'WHATSAPP',
			})

			const lido = await ler(reenvio.id)

			expect(lido.tentativa).toBe(2)
			expect(lido.anteriorDevolvidaEm).toEqual(diasAtras(3, AGORA))
		},
		LENTO,
	)

	/**
	 * Task 106.5 (C-E6, lista §2): a regra de alcance mora em TS (`AcessoAoDocumento`, pelo `carregarNoAlcance` que os
	 * usecases de documento chamam) e em SQL (esta leitura). Os mesmos casos passam pelos dois e as respostas têm de ser
	 * iguais: a C03 que abre um documento que o `GET /documentos/:id` recusa (ou o contrário) é a divergência que este
	 * teste pega.
	 */
	it(
		'a pré-análise aberta abre o documento do onboarding sem processo, o processo é só o da negociação ativa dele, e TS e SQL dizem o mesmo',
		async () => {
			const outro = await criarCorrespondente()
			const unidade = (await criarUnidade((await criarEmpreendimento()).id)).id
			// o lado TS restaura o cliente pelo repositório, que confere o CPF: o `criarCliente` padrão não tem dígito válido
			let base = 100_000_000
			const cpfValido = () => {
				const nove = String(base++).padStart(9, '0').split('').map(Number)
				const digito = (ds: number[]) => {
					const resto = (ds.reduce((s, d, i) => s + d * (ds.length + 1 - i), 0) * 10) % 11
					return resto === 10 ? 0 : resto
				}
				const dez = [...nove, digito(nove)]
				return [...dez, digito(dez)].join('')
			}
			const clienteNovo = async () => (await criarCliente({ corretorId: CORRETOR_ID, cpf: cpfValido() })).id
			const comPreAnalise = async (correspondenteId: string | null, encerradaEm: Date | null = null) => {
				const c = await clienteNovo()
				await db
					.insert(preAnalise)
					.values({ clienteId: c, correspondenteId, abertaEm: diasAtras(10, AGORA), encerradaEm })
				return c
			}
			const doOnboarding = (
				clienteId: string,
				situacao: 'AGUARDANDO_REVISAO' | 'APROVADO' = 'AGUARDANDO_REVISAO',
			) =>
				criarDocumento({
					clienteId,
					tipo: 'RG_CPF',
					situacao,
					...(situacao === 'APROVADO' ? { revisadoPor: CORRESPONDENTE_ID, revisadoEm: AGORA } : {}),
				})

			const dele = await comPreAnalise(CORRESPONDENTE_ID)
			const comNegociacao = await comPreAnalise(CORRESPONDENTE_ID)
			const negociacaoSemCorrespondente = await criarNegociacao({
				clienteId: comNegociacao,
				unidadeId: unidade,
				corretorId: CORRETOR_ID,
			})
			const casos = {
				'aberta com ele': (await doOnboarding(dele)).id,
				'aberta com ele, já aprovado': (await doOnboarding(dele, 'APROVADO')).id,
				'aberta com outro correspondente': (await doOnboarding(await comPreAnalise(outro.id))).id,
				'encerrada com ele': (await doOnboarding(await comPreAnalise(CORRESPONDENTE_ID, AGORA))).id,
				órfã: (await doOnboarding(await comPreAnalise(null))).id,
				'documento com negociação': (
					await criarDocumento({
						clienteId: comNegociacao,
						negociacaoId: negociacaoSemCorrespondente.id,
						tipo: 'RG_CPF',
						situacao: 'AGUARDANDO_REVISAO',
						origem: 'WHATSAPP',
						anexadoPor: CORRETOR_ID,
					})
				).id,
				'outro cliente, sem pré-análise': (await doOnboarding(await clienteNovo())).id,
			}

			/**
			 * O processo para onde a C03 volta segue o mesmo recorte do alcance: o da negociação ativa dele, e nenhum pela
			 * pré-análise. O processo de uma negociação dele que já foi cancelada (`CancelarNegociacao` o encerra como
			 * `CANCELADO`, e a pré-análise pode reabrir depois disso, E-4) não é para onde voltar.
			 */
			const empreendimento = (await criarEmpreendimento()).id
			const negociacaoDele = async (clienteId: string, cancelada: boolean) =>
				criarNegociacao({
					clienteId,
					unidadeId: (await criarUnidade(empreendimento)).id,
					corretorId: CORRETOR_ID,
					correspondenteId: CORRESPONDENTE_ID,
					...(cancelada
						? {
								etapa: 'CANCELADA' as const,
								encerradaEm: diasAtras(5, AGORA),
								motivoEncerramento: 'desistiu',
							}
						: { etapa: 'FINANCIAMENTO_EM_ANDAMENTO' as const }),
				})
			const processoNa = (negociacaoId: string, cancelado: boolean) =>
				criarProcesso({
					negociacaoId,
					abertoPor: CORRESPONDENTE_ID,
					...(cancelado ? { etapa: 'CANCELADO' as const, encerradoEm: diasAtras(5, AGORA) } : {}),
				})

			const reaberta = await comPreAnalise(CORRESPONDENTE_ID)
			await processoNa((await negociacaoDele(reaberta, true)).id, true)
			const ativaSemProcesso = await clienteNovo()
			await processoNa((await negociacaoDele(ativaSemProcesso, true)).id, true)
			await negociacaoDele(ativaSemProcesso, false)
			const ativaComProcesso = await clienteNovo()
			const ativa = await negociacaoDele(ativaComProcesso, false)
			await processoNa(ativa.id, false)
			const comProcesso = {
				'pré-análise reaberta, processo antigo de negociação cancelada': (await doOnboarding(reaberta)).id,
				'negociação ativa dele sem processo, processo antigo de outra cancelada': (
					await doOnboarding(ativaSemProcesso)
				).id,
				'negociação ativa dele com processo': (await doOnboarding(ativaComProcesso)).id,
				'documento da negociação ativa dele com processo': (
					await criarDocumento({
						clienteId: ativaComProcesso,
						negociacaoId: ativa.id,
						tipo: 'COMPROVANTE_RENDA',
						situacao: 'AGUARDANDO_REVISAO',
						origem: 'WHATSAPP',
						anexadoPor: CORRETOR_ID,
					})
				).id,
			}

			const emTs = async (id: string) =>
				carregarNoAlcance(
					new DrizzleDocumentoRepository(),
					new DrizzleNegociacaoRepository(),
					new DrizzleClienteRepository(),
					new DrizzleAcessoDocumentoRepository(),
					new DrizzlePreAnaliseRepository(),
					id,
					correspondente.usuario,
				).then(
					({ motivo }) => (motivo.alcanca ? motivo.porque : 'FORA'),
					(e: { code: string }) => (e.code === 'DOCUMENTO_NAO_ENCONTRADO' ? 'FORA' : e.code),
				)
			const emSql = async (id: string) =>
				ler(id).then(
					d => (d.processoId === null ? 'ABRE_SEM_PROCESSO' : 'ABRE_COM_PROCESSO'),
					(e: { code: string }) => (e.code === 'DOCUMENTO_NAO_ENCONTRADO' ? 'FORA' : e.code),
				)

			const respostas: Record<string, [string, string]> = {}
			for (const [caso, id] of Object.entries({ ...casos, ...comProcesso }))
				respostas[caso] = [await emTs(id), await emSql(id)]

			expect(respostas).toEqual({
				'pré-análise reaberta, processo antigo de negociação cancelada': ['PRE_ANALISE', 'ABRE_SEM_PROCESSO'],
				'negociação ativa dele sem processo, processo antigo de outra cancelada': [
					'ATRIBUIDO',
					'ABRE_SEM_PROCESSO',
				],
				'negociação ativa dele com processo': ['ATRIBUIDO', 'ABRE_COM_PROCESSO'],
				'documento da negociação ativa dele com processo': ['ATRIBUIDO', 'ABRE_COM_PROCESSO'],
				'aberta com ele': ['PRE_ANALISE', 'ABRE_SEM_PROCESSO'],
				'aberta com ele, já aprovado': ['PRE_ANALISE', 'ABRE_SEM_PROCESSO'],
				'aberta com outro correspondente': ['FORA', 'FORA'],
				'encerrada com ele': ['FORA', 'FORA'],
				órfã: ['FORA', 'FORA'],
				'documento com negociação': ['FORA', 'FORA'],
				'outro cliente, sem pré-análise': ['FORA', 'FORA'],
			})
		},
		LENTO,
	)
})
