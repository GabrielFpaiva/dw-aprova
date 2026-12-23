import { describe, expect, it } from 'bun:test'
import { SituacaoDoEnvio } from '@lead/enums'
import type { BaseError } from '@shared/types/BaseError'
import { EnvioDoLead, PRAZO_DO_ACEITE_MS } from './EnvioDoLead'

const LEAD_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR_ID = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const GERENTE_ID = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f'
const SAIDA = new Date('2026-09-30T14:00:00.000Z')
const depois = (ms: number) => new Date(SAIDA.getTime() + ms)

const enviado = () =>
	EnvioDoLead.enviar({ leadId: LEAD_ID, corretorId: CORRETOR_ID, enviadoPor: GERENTE_ID, agora: SAIDA })

const codigo = (acao: () => void) => {
	try {
		acao()
	} catch (erro) {
		return (erro as BaseError).code
	}
	return null
}

describe('EnvioDoLead', () => {
	it('o prazo é de 5 minutos', () => {
		expect(PRAZO_DO_ACEITE_MS).toBe(5 * 60 * 1000)
		expect(enviado().expiraEm).toEqual(depois(PRAZO_DO_ACEITE_MS))
		expect(enviado().enviadaEm).toEqual(SAIDA)
	})

	it('aguarda até o último milissegundo antes do prazo e expira no prazo', () => {
		const envio = enviado()
		expect(envio.situacao(SAIDA)).toBe(SituacaoDoEnvio.AGUARDANDO)
		expect(envio.situacao(depois(PRAZO_DO_ACEITE_MS - 1))).toBe(SituacaoDoEnvio.AGUARDANDO)
		expect(envio.situacao(depois(PRAZO_DO_ACEITE_MS))).toBe(SituacaoDoEnvio.EXPIRADO)
		expect(envio.aguardando(depois(PRAZO_DO_ACEITE_MS))).toBe(false)
	})

	it('aceito dentro do prazo fica aceito, mesmo lido depois do prazo', () => {
		const envio = enviado()
		envio.aceitar(depois(60_000))
		expect(envio.aceitaEm).toEqual(depois(60_000))
		expect(envio.situacao(depois(PRAZO_DO_ACEITE_MS * 10))).toBe(SituacaoDoEnvio.ACEITO)
	})

	it('recusado fica recusado', () => {
		const envio = enviado()
		envio.recusar(depois(1_000))
		expect(envio.recusadaEm).toEqual(depois(1_000))
		expect(envio.situacao(depois(2_000))).toBe(SituacaoDoEnvio.RECUSADO)
	})

	it('não aceita nem recusa depois do prazo', () => {
		expect(codigo(() => enviado().aceitar(depois(PRAZO_DO_ACEITE_MS)))).toBe('ENVIO_EXPIRADO')
		expect(codigo(() => enviado().recusar(depois(PRAZO_DO_ACEITE_MS + 1)))).toBe('ENVIO_EXPIRADO')
	})

	it('não responde duas vezes', () => {
		const aceito = enviado()
		aceito.aceitar(depois(1))
		expect(codigo(() => aceito.aceitar(depois(2)))).toBe('ENVIO_JA_RESPONDIDO')
		expect(codigo(() => aceito.recusar(depois(2)))).toBe('ENVIO_JA_RESPONDIDO')

		const recusado = enviado()
		recusado.recusar(depois(1))
		expect(codigo(() => recusado.aceitar(depois(2)))).toBe('ENVIO_JA_RESPONDIDO')
	})

	it('respondido depois do prazo diz que já foi respondido, e não que expirou', () => {
		const aceito = enviado()
		aceito.aceitar(depois(1))
		expect(codigo(() => aceito.recusar(depois(PRAZO_DO_ACEITE_MS * 2)))).toBe('ENVIO_JA_RESPONDIDO')
	})

	it('a gerente que assume o lead: o envio nasce aceito, dela, com o prazo que o banco pede (task 118)', () => {
		const envio = EnvioDoLead.assumir({ leadId: LEAD_ID, gerenteId: GERENTE_ID, agora: SAIDA })
		expect(envio.corretorId.value).toBe(GERENTE_ID)
		expect(envio.enviadoPor?.value).toBe(GERENTE_ID)
		expect(envio.enviadaEm).toEqual(SAIDA)
		expect(envio.aceitaEm).toEqual(SAIDA)
		expect(envio.recusadaEm).toBeNull()
		expect(envio.expiraEm).toEqual(depois(PRAZO_DO_ACEITE_MS))
		expect(envio.situacao(SAIDA)).toBe(SituacaoDoEnvio.ACEITO)
		expect(envio.aguardando(SAIDA)).toBe(false)
		expect(codigo(() => envio.aceitar(depois(1)))).toBe('ENVIO_JA_RESPONDIDO')
		expect(codigo(() => envio.recusar(depois(1)))).toBe('ENVIO_JA_RESPONDIDO')
	})

	it('restaura o que foi gravado', () => {
		const envio = EnvioDoLead.restore({
			id: '7e6d5c4b-3a29-4817-9f6e-5d4c3b2a1908',
			leadId: LEAD_ID,
			corretorId: CORRETOR_ID,
			enviadoPor: GERENTE_ID,
			enviadaEm: SAIDA,
			expiraEm: depois(PRAZO_DO_ACEITE_MS),
			aceitaEm: null,
			recusadaEm: depois(10),
		})
		expect(envio.situacao(depois(20))).toBe(SituacaoDoEnvio.RECUSADO)
		expect(envio.corretorId.value).toBe(CORRETOR_ID)
		expect(envio.enviadoPor?.value).toBe(GERENTE_ID)
		expect(envio.leadId.value).toBe(LEAD_ID)
	})
})
