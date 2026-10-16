import { describe, expect, it, spyOn } from 'bun:test'
import { CanalDoCodigo } from '@identificacao/enums'
import type { EnvioDeCodigo } from '@identificacao/envio'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { entregarCodigo } from './enviarCodigoDoDesafio'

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
