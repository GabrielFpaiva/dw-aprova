import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY as PRE_ANALISE_REGISTRY } from '@pre-analise/registry'
import { db } from '@shared/db/drizzle'
import { cliente, jornada, preAnalise } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import {
	CLIENTE_ID,
	CORRESPONDENTE_ID,
	criarCorrespondente,
	criarDocumento,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { EnviarParaAnalise } from './EnviarParaAnalise'

const CTX = { clienteId: CLIENTE_ID }

/**
 * Dois envios ao mesmo tempo (toque duplo, duas abas): a trava do cliente serializa, o segundo vê `EM_ANALISE` e não
 * reavalia, e o cliente fica com **uma** pré-análise, com um correspondente só (task 106.5, C-E3).
 */
describe('dois envios para a análise ao mesmo tempo (task 106.5)', () => {
	let bed: TestBed
	let enviar: EnviarParaAnalise
	let segundo: string

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				CLIENTE_REGISTRY,
				DOCUMENTO_REGISTRY,
				INSTANCE_REGISTRY,
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				FINANCIAMENTO_REGISTRY,
				PRE_ANALISE_REGISTRY,
			],
			tables: TABELAS,
		})
		enviar = bed.resolve(EnviarParaAnalise)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		// dois correspondentes empatados: se os dois envios escolhessem, cada um podia sortear um
		segundo = (await criarCorrespondente()).id
		await db
			.insert(cliente)
			.values({ id: CLIENTE_ID, cpf: '52998224725', origem: 'APP', rendaTipo: 'FORMAL' })
		await db.insert(jornada).values({
			id: crypto.randomUUID(),
			clienteId: CLIENTE_ID,
			estado: EstadoJornada.DOCUMENTOS_PENDENTES,
			documentosEnviados: 2,
		})
		for (const tipo of ['CONTRACHEQUE', 'CONTRACHEQUE', 'COMPROVANTE_RESIDENCIA'] as const)
			await criarDocumento({ clienteId: CLIENTE_ID, tipo, situacao: 'AGUARDANDO_REVISAO' })
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('uma pré-análise, e só o envio que transicionou leva a troca na auditoria', async () => {
		const r = await Promise.all([enviar.execute({}, CTX), enviar.execute({}, CTX)])
		expect(r.map(x => x.estado)).toEqual([EstadoJornada.EM_ANALISE, EstadoJornada.EM_ANALISE])

		const linhas = await db.select().from(preAnalise).where(eq(preAnalise.clienteId, CLIENTE_ID))
		expect(linhas).toHaveLength(1)
		const dono = linhas[0]?.correspondenteId
		expect(dono).not.toBeNull()

		const dados = (await eventosDe('enviar_para_analise')).map(e => e.dados as Record<string, unknown>)
		const [primeiro, repetido] = [dados.find(d => !d.repetida), dados.find(d => d.repetida)]
		expect(primeiro).toEqual({
			repetida: false,
			preAnalise: { correspondenteAntes: null, correspondenteDepois: dono },
		})
		expect(repetido).toEqual({ repetida: true })
		expect(dono === CORRESPONDENTE_ID || dono === segundo).toBe(true)
	})
})
