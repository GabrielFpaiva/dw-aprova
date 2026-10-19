import { describe, expect, it } from 'bun:test'
import { BaseError } from '@shared/types/BaseError'
import {
	assinarAviso,
	avisoAssinado,
	DOCUMENTO_DE_TESTE,
	lerAviso,
	MockProvaDeVidaProvider,
	ProvaDeVidaNaoConfigurada,
	type ProvaDeVidaProvider,
	SEGREDO_DO_MOCK,
} from '.'

const agora = new Date('2026-10-19T12:00:00Z')
const segundos = String(Math.floor(agora.getTime() / 1000))
const corpo = JSON.stringify({ session_id: 's-1', event_id: 'e-1', status: 'Approved' })

describe('assinatura do aviso', () => {
	it('aceita o HMAC certo dentro de 5 minutos', () => {
		expect(avisoAssinado(corpo, assinarAviso(corpo, 'k'), segundos, 'k', agora)).toBe(true)
	})

	it('recusa outro segredo, outro corpo, horário velho e cabeçalho faltando', () => {
		const certa = assinarAviso(corpo, 'k')
		expect(avisoAssinado(corpo, assinarAviso(corpo, 'outro'), segundos, 'k', agora)).toBe(false)
		expect(avisoAssinado(`${corpo} `, certa, segundos, 'k', agora)).toBe(false)
		expect(avisoAssinado(corpo, certa, String(Number(segundos) - 301), 'k', agora)).toBe(false)
		expect(avisoAssinado(corpo, null, segundos, 'k', agora)).toBe(false)
		expect(avisoAssinado(corpo, certa, null, 'k', agora)).toBe(false)
		expect(avisoAssinado(corpo, 'zz', segundos, 'k', agora)).toBe(false)
	})

	it('lê a sessão e o evento, e nada além; sem os dois, é aviso de outro tipo (J7)', () => {
		expect(lerAviso(corpo)).toEqual({ tipo: 'SESSAO', sessaoId: 's-1', eventoId: 'e-1' })
		expect(lerAviso('{}')).toEqual({ tipo: 'OUTRO' })
		expect(lerAviso(JSON.stringify({ webhook_type: 'user.status.updated', event_id: 'e-2' }))).toEqual({
			tipo: 'OUTRO',
		})
		expect(lerAviso('null')).toEqual({ tipo: 'OUTRO' })
		expect(lerAviso('não é json')).toEqual({ tipo: 'OUTRO' })
	})
})

describe('MockProvaDeVidaProvider', () => {
	it('reaproveita a sessão inacabada do mesmo cliente, como a Didit', async () => {
		const p = new MockProvaDeVidaProvider()
		const a = await p.abrirSessao({ clienteId: 'c1', cpf: '52998224725' })
		const b = await p.abrirSessao({ clienteId: 'c1', cpf: '52998224725' })
		expect(b.sessaoId).toBe(a.sessaoId)
		await p.decisao(a.sessaoId)
		const c = await p.abrirSessao({ clienteId: 'c1', cpf: '52998224725' })
		expect(c.sessaoId).not.toBe(a.sessaoId)
	})

	it('decide pelo cenário', async () => {
		const p = new MockProvaDeVidaProvider()
		const { sessaoId } = await p.abrirSessao({ clienteId: 'c1', cpf: '52998224725' })
		p.cenario = 'EM_ANDAMENTO'
		expect(await p.decisao(sessaoId)).toEqual({ final: false })
		p.cenario = 'ROSTO_RECUSADO'
		expect(await p.decisao(sessaoId)).toMatchObject({
			final: true,
			status: 'RECUSADA',
			resultado: 'ROSTO_NAO_CONFIRMADO',
		})
		p.cenario = 'APROVADA'
		expect(await p.decisao(sessaoId)).toMatchObject({
			final: true,
			status: 'APROVADA',
			resultado: 'CONFIRMADO',
		})
		expect((await p.baixarDocumento(sessaoId)).frente).toEqual(DOCUMENTO_DE_TESTE)
		expect(p.consultas).toBe(3)
	})

	it('confere o aviso com o próprio segredo', () => {
		const p = new MockProvaDeVidaProvider()
		const cab = { assinatura: assinarAviso(corpo, SEGREDO_DO_MOCK), horario: segundos }
		expect(p.conferirAviso(corpo, cab, agora)).toEqual({ tipo: 'SESSAO', sessaoId: 's-1', eventoId: 'e-1' })
		expect(p.conferirAviso(corpo, { ...cab, assinatura: assinarAviso(corpo, 'x') }, agora)).toBeNull()
	})
})

describe('ProvaDeVidaNaoConfigurada', () => {
	it('não liga nada: configurado falso, toda chamada recusa e nenhum aviso passa', async () => {
		const p: ProvaDeVidaProvider = new ProvaDeVidaNaoConfigurada()
		expect(p.configurado).toBe(false)
		const erro = await p.abrirSessao({ clienteId: 'c1', cpf: '52998224725' }).catch(e => e)
		expect(erro).toBeInstanceOf(BaseError)
		expect((erro as BaseError<string>).code).toBe('PROVA_DE_VIDA_NAO_CONFIGURADA')
		expect(p.conferirAviso(corpo, { assinatura: 'a', horario: segundos }, agora)).toBeNull()
	})
})
