import { describe, expect, it } from 'bun:test'
import { DADOS_POR_ACAO } from './acoes'

/** O `gravar` confere `dados` com `.strict()` (gravar.ts): o campo que o catálogo não declara é recusado. */
const aceita = (acao: keyof typeof DADOS_POR_ACAO, dados: unknown) =>
	DADOS_POR_ACAO[acao].strict().safeParse(dados).success

const ENVIO = { envioId: 'e1', corretorId: 'c1', corretorNome: 'Ana', expiraEm: '2026-10-27T10:00:00.000Z' }
const ALVO = { empreendimentoId: 'emp1', preferenciaAndar: null, unidadeId: 'u1' }
const DADOS = {
	iniciar_negociacao: ALVO,
	registrar_interesse_do_corretor: { ...ALVO, estado: 'RECEBIDO' },
} as const

describe('catálogo da auditoria · carteira da gerente (task 118)', () => {
	it('enviar_lead aceita aceitoNaHora e deId, e continua aceitando o formato de antes', () => {
		expect(aceita('enviar_lead', ENVIO)).toBe(true)
		expect(aceita('enviar_lead', { ...ENVIO, aceitoNaHora: true, deId: null })).toBe(true)
		expect(aceita('enviar_lead', { ...ENVIO, aceitoNaHora: true, deId: 'g1' })).toBe(true)
	})

	it('aceitoNaHora só vale true', () => {
		expect(aceita('enviar_lead', { ...ENVIO, aceitoNaHora: false })).toBe(false)
	})

	it('iniciar_negociacao e registrar_interesse_do_corretor aceitam clienteAssumido', () => {
		for (const [acao, dados] of Object.entries(DADOS) as [keyof typeof DADOS, object][]) {
			expect(aceita(acao, dados)).toBe(true)
			expect(aceita(acao, { ...dados, clienteAssumido: true })).toBe(true)
			expect(aceita(acao, { ...dados, clienteAssumido: false })).toBe(false)
		}
	})

	it('campo desconhecido continua recusado', () => {
		expect(aceita('enviar_lead', { ...ENVIO, outro: 1 })).toBe(false)
		for (const [acao, dados] of Object.entries(DADOS) as [keyof typeof DADOS, object][]) {
			expect(aceita(acao, { ...dados, outro: 1 })).toBe(false)
		}
	})
})
