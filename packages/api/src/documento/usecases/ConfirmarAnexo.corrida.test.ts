import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { Papel } from '@shared/auth/Papel'
import { SHARED_REGISTRY } from '@shared/registry'
import {
	CORRETOR_ID,
	semearCliente,
	semearEquipeCompleta,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { IniciarAnexo } from './IniciarAnexo'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

const entrada = () => ({
	tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
	nomeArquivo: 'comprovante de residência.pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 1_400_000,
})

/**
 * Mock não arbitra corrida: as duas chamadas leem "sem documento vivo do tipo" antes de
 * qualquer uma gravar. Quem decide é o índice único parcial `documento_tipo_vivo_unico`, e
 * só o Postgres de verdade tem esse índice — daí `TestBed.create('integration', ...)`.
 */
describe('IniciarAnexo · corrida', () => {
	let testBed: TestBed
	let usecase: IniciarAnexo
	let negociacaoId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [DOCUMENTO_REGISTRY, NEGOCIACAO_REGISTRY, CLIENTE_REGISTRY, SHARED_REGISTRY],
			tables: TABELAS,
		})
		usecase = testBed.resolve(IniciarAnexo)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
		await semearCliente()
		await semearUnidade(UNIDADE)
		negociacaoId = await semearNegociacao(UNIDADE)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('dois anexos simultâneos do mesmo tipo: um vence, o outro recebe DOCUMENTO_JA_ANEXADO', async () => {
		const resultados = await Promise.allSettled([
			usecase.execute({ negociacaoId, ...entrada() }, corretor),
			usecase.execute({ negociacaoId, ...entrada() }, corretor),
		])

		const ganhos = resultados.filter(r => r.status === 'fulfilled')
		const perdas = resultados.filter(r => r.status === 'rejected')

		expect(ganhos).toHaveLength(1)
		expect(perdas).toHaveLength(1)
		expect((perdas[0] as PromiseRejectedResult).reason.code).toBe('DOCUMENTO_JA_ANEXADO')
	})
})
