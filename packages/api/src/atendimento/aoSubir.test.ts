import { describe, expect, it } from 'bun:test'
import type { Atendente } from './Atendente'
import type { AvisoAoResponsavel } from './AvisoAoResponsavel'
import { aoSubir } from './aoSubir'

describe('aoSubir', () => {
	const falsos = () => {
		const chamadas: string[] = []
		const atendente = { retomar: async () => chamadas.push('retomar') } as unknown as Atendente
		const aviso = {
			reenviarPendentes: async () => chamadas.push('reenviar'),
		} as unknown as AvisoAoResponsavel
		return { chamadas, atendente, aviso }
	}

	it('com a Duda ligada, retoma as conversas e reenvia os avisos', async () => {
		const { chamadas, atendente, aviso } = falsos()
		await aoSubir({ atendente, aviso, ligado: true })
		expect(chamadas.sort()).toEqual(['reenviar', 'retomar'])
	})

	it('desligada, não retoma, mas o aviso ao Gabriel que ficou para trás sai (Codex na #417)', async () => {
		const { chamadas, atendente, aviso } = falsos()
		await aoSubir({ atendente, aviso, ligado: false })
		expect(chamadas).toEqual(['reenviar'])
	})

	it('a falha de um não impede o outro, e nenhum lança', async () => {
		const chamadas: string[] = []
		const atendente = {
			retomar: async () => {
				throw new Error('banco fora')
			},
		} as unknown as Atendente
		const aviso = {
			reenviarPendentes: async () => chamadas.push('reenviar'),
		} as unknown as AvisoAoResponsavel
		const log = console.error
		console.error = () => {}
		try {
			await aoSubir({ atendente, aviso, ligado: true })
		} finally {
			console.error = log
		}
		expect(chamadas).toEqual(['reenviar'])
	})
})
