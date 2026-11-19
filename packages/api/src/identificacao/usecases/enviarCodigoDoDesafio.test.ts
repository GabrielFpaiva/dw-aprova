import { describe, expect, it, spyOn } from 'bun:test'
import { DesafioDeIdentificacao } from '@identificacao/entities'
import { CanalDoCodigo } from '@identificacao/enums'
import type { EnvioDeCodigo } from '@identificacao/envio'
import { TERMOS_VIGENTES } from '@identificacao/objects'
import type { DesafioRepository } from '@identificacao/repositories'
import type { Transaction } from '@shared/types/UnitOfWork'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { entregarCodigo, prepararEnvioDoCodigo } from './enviarCodigoDoDesafio'

const entrega = { canal: CanalDoCodigo.EMAIL, destino: 'maria@gmail.com', codigo: '012345' }

describe('entregarCodigo', () => {
	it('o provedor que não responde no prazo vira ENVIO_INDISPONIVEL, sem o destino nem o código no log', async () => {
		const parado = { enviar: () => new Promise<void>(() => {}) } as unknown as EnvioDeCodigo
		const log = spyOn(console, 'error').mockImplementation(() => {})
		try {
			const { error } = await tryCatchAsync(() => entregarCodigo(parado, entrega, 20))
			expect((error as { code?: string } | null)?.code).toBe('ENVIO_INDISPONIVEL')
			const escrito = log.mock.calls.flat().join(' ')
			expect(escrito).not.toContain('maria@gmail.com')
			expect(escrito).not.toContain('012345')
		} finally {
			log.mockRestore()
		}
	})

	it('entregue no prazo, segue', async () => {
		const enviados: string[] = []
		const ok = { enviar: async (_c: string, d: string) => void enviados.push(d) } as unknown as EnvioDeCodigo
		await entregarCodigo(ok, entrega, 1_000)
		expect(enviados).toEqual(['maria@gmail.com'])
	})
})

describe('prepararEnvioDoCodigo e o código fixo da revisão', () => {
	const repo = {
		travarEnviosDoCpf: async () => {},
		enviosDesde: async () => 0,
		save: async () => {},
		registrarEnvio: async () => {},
	} as unknown as DesafioRepository
	const tx = {} as Transaction
	const novo = (cpf: string) =>
		DesafioDeIdentificacao.abrir({
			cpf,
			clienteId: null,
			destino: 'maria@gmail.com',
			agora: new Date(),
			termosVersao: TERMOS_VIGENTES,
		})
	const com = async (f: () => Promise<void>) => {
		process.env.REVISAO_CPF = '11144477735'
		process.env.REVISAO_CODIGO = '654321'
		try {
			await f()
		} finally {
			delete process.env.REVISAO_CPF
			delete process.env.REVISAO_CODIGO
		}
	}

	it('o CPF da revisão recebe o código fixo; os outros, um código sorteado', async () => {
		await com(async () => {
			const revisao = await prepararEnvioDoCodigo(novo('11144477735'), repo, new Date(), tx)
			expect(revisao.entrega.codigo).toBe('654321')
			const outro = await prepararEnvioDoCodigo(novo('52998224725'), repo, new Date(), tx)
			expect(outro.entrega.codigo).toMatch(/^\d{6}$/)
		})
	})
})
