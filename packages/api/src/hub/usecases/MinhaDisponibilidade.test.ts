import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
import {
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCorrespondente,
	criarEvento,
	criarProcessoCompleto,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import type { InjectionToken } from 'tsyringe-neo'
import { MinhaDisponibilidade } from './MinhaDisponibilidade'

const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
/** Banco remoto: semear uma dúzia de linhas passa dos 5 s padrão. */
const LENTO = 60_000
const AGORA = new Date('2026-09-22T15:00:00-03:00')

describe('hub · C06 disponibilidade do correspondente', () => {
	let bed: TestBed
	const ler = () => bed.resolve<MinhaDisponibilidade>(MinhaDisponibilidade).execute({}, correspondente)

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

	const abertos = async (correspondenteId: string, quantos: number) => {
		for (let i = 0; i < quantos; i++)
			await criarProcessoCompleto({ correspondenteId, corretorId: CORRETOR_ID })
	}
	const evento = (processoId: string, etapa: string, em: Date) =>
		criarEvento({
			acao: 'avancar_etapa_bancaria',
			entidade: 'processo_caixa',
			entidadeId: processoId,
			dados: { etapa },
			em,
		})

	it(
		'carga dele, se é a maior, e a equipe ativa da mais carregada para a menos',
		async () => {
			const fernanda = await criarCorrespondente({ nome: 'Fernanda Melo' })
			const bruno = await criarCorrespondente({ nome: 'Bruno Lima' })
			const inativo = await criarCorrespondente({ nome: 'Inativo', ativo: false })
			await abertos(CORRESPONDENTE_ID, 3)
			await abertos(fernanda.id, 1)
			await abertos(inativo.id, 5)
			await criarProcessoCompleto({
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
				processo: { etapa: 'RECUSADO', encerradoEm: diasAtras(1, AGORA) },
			})

			const tela = await ler()

			expect(tela).toMatchObject({ disponivel: true, processosAtivos: 3, maiorCarga: true })
			expect(tela.equipe).toEqual([
				{ id: CORRESPONDENTE_ID, nome: 'Correspondente de Teste', processos: 3, voce: true },
				{ id: fernanda.id, nome: 'Fernanda Melo', processos: 1, voce: false },
				{ id: bruno.id, nome: 'Bruno Lima', processos: 0, voce: false },
			])
		},
		LENTO,
	)

	it(
		'indisponível e sem a maior carga',
		async () => {
			await db.update(usuario).set({ disponivel: false }).where(eq(usuario.id, CORRESPONDENTE_ID))
			const fernanda = await criarCorrespondente()
			await abertos(CORRESPONDENTE_ID, 1)
			await abertos(fernanda.id, 2)

			expect(await ler()).toMatchObject({ disponivel: false, processosAtivos: 1, maiorCarga: false })
		},
		LENTO,
	)

	it(
		'concluídos no mês pela trilha, a média da equipe e o tempo médio de análise',
		async () => {
			const fernanda = await criarCorrespondente()
			const meu = async () =>
				(await criarProcessoCompleto({ correspondenteId: CORRESPONDENTE_ID, corretorId: CORRETOR_ID })).p
			const a = await meu()
			const b = await meu()
			const c = await meu()
			const dela = (await criarProcessoCompleto({ correspondenteId: fernanda.id, corretorId: CORRETOR_ID })).p

			// Contrato emitido neste mês: a e b (b duas vezes, conta uma); c no mês passado.
			await evento(a.id, 'CONTRATO_EMITIDO', diasAtras(2, AGORA))
			await evento(b.id, 'CONTRATO_EMITIDO', diasAtras(3, AGORA))
			await evento(b.id, 'CONTRATO_EMITIDO', diasAtras(1, AGORA))
			await evento(c.id, 'CONTRATO_EMITIDO', diasAtras(40, AGORA))
			await evento(dela.id, 'CONTRATO_EMITIDO', diasAtras(5, AGORA))

			// Análise: a ficou 10 dias (chegou, saiu aprovado); b ficou 4 (saiu em pendência); c ainda está.
			await evento(a.id, 'EM_ANALISE', diasAtras(30, AGORA))
			await evento(a.id, 'APROVADO', diasAtras(20, AGORA))
			await evento(b.id, 'EM_ANALISE', diasAtras(25, AGORA))
			await evento(b.id, 'PENDENCIA', diasAtras(21, AGORA))
			await evento(b.id, 'EM_ANALISE', diasAtras(15, AGORA))
			await evento(c.id, 'EM_ANALISE', diasAtras(5, AGORA))
			await evento(dela.id, 'EM_ANALISE', diasAtras(60, AGORA))
			await evento(dela.id, 'APROVADO', diasAtras(10, AGORA))

			expect(await ler()).toMatchObject({
				concluidosNoMes: 2,
				// (2 + 1) / 2 correspondentes ativos, arredondado.
				mediaConcluidosDaEquipe: 2,
				tempoMedioDeAnaliseDias: 7,
			})
		},
		LENTO,
	)

	it(
		'sem processo que tenha saído da análise, o tempo médio é nulo',
		async () => {
			expect(await ler()).toMatchObject({
				processosAtivos: 0,
				maiorCarga: false,
				concluidosNoMes: 0,
				mediaConcluidosDaEquipe: 0,
				tempoMedioDeAnaliseDias: null,
			})
		},
		LENTO,
	)
})
