import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCorrespondente,
	criarProcessoCompleto,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import type { InjectionToken } from 'tsyringe-neo'
import { VisaoGeralCorrespondente } from './VisaoGeralCorrespondente'

const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
const admin = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }
/** Banco remoto: semear uma dúzia de linhas passa dos 5 s padrão. */
const LENTO = 60_000
const AGORA = new Date('2026-09-22T15:00:00-03:00')

describe('hub · C01 visão geral do correspondente', () => {
	let bed: TestBed
	const ler = (ctx: object = correspondente) =>
		bed.resolve<VisaoGeralCorrespondente>(VisaoGeralCorrespondente).execute({}, ctx as never)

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
			await processo('Pendência', 'PENDENCIA', 4, { protocolo: '2026-0798' })
			await processo('Simular', 'DOCUMENTOS_RECEBIDOS', 1)
			await processo('Enviar', 'SIMULACAO', 3)
			await processo('Aprovado', 'APROVADO', 20, { protocolo: '2026-0700' })
			await processo('Contrato', 'CONTRATO_EMITIDO', 1, { protocolo: '2026-0701' })
			await processo('Recusado', 'RECUSADO', 30, {
				protocolo: '2026-0600',
				encerradoEm: diasAtras(29, AGORA),
			})
			await processo('De outro', 'DOCUMENTOS_RECEBIDOS', 40, {}, outro.id)
			await processo('Sem dono', 'DOCUMENTOS_RECEBIDOS', 40, {}, null)

			const tela = await ler()

			expect(tela.total).toBe(7)
			expect(tela.processos.map(p => [p.cliente, p.situacao, p.acao])).toEqual([
				['Enviar', 'ENVIAR', 'REGISTRAR_ENVIO'],
				['Simular', 'SIMULAR', 'CADASTRAR_SIMULACAO'],
				['Pendência', 'PENDENCIA', 'ABRIR'],
				['Em análise antigo', 'EM_ANALISE', 'REGISTRAR_RETORNO'],
				['Enviado', 'EM_ANALISE', 'REGISTRAR_RETORNO'],
				['Aprovado', 'APROVADO', 'ABRIR'],
			])
			expect(tela.processos[3]).toMatchObject({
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
			await processo('A', 'DOCUMENTOS_RECEBIDOS', 1)
			await processo('B', 'DOCUMENTOS_RECEBIDOS', 2)
			await processo('C', 'SIMULACAO', 1)
			await processo('D', 'EM_ANALISE', 11, { protocolo: 'P-1' })
			await processo('E', 'DOCUMENTACAO_ENVIADA', 5, { protocolo: 'P-2' })
			await processo('F', 'PENDENCIA', 4, { protocolo: 'P-3' })
			await processo('G', 'PENDENCIA', 1, { protocolo: 'P-4' })

			const { indicadores } = await ler()

			expect(indicadores).toEqual({
				esperamVoce: { simular: 2, enviar: 1 },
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
				indicadores: {
					esperamVoce: { simular: 0, enviar: 0 },
					emAnalise: { total: 0, maisAntigoDesdeEm: null },
					pendencias: { total: 0, paradasHaMaisDe3Dias: 0 },
				},
				total: 0,
				processos: [],
			})
			expect(await erroDe(ler(admin))).toMatchObject({ code: 'NAO_AUTORIZADO' })
		},
		LENTO,
	)
})
