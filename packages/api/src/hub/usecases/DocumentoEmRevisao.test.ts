import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import {
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCorrespondente,
	criarDocumento,
	criarProcessoCompleto,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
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
})
