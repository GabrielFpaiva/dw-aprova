import { describe, expect, it } from 'bun:test'
import { EventoDoHistorico } from '@documento/enums'
import { ehAcesso, eventoDoHistorico } from './HistoricoDoDocumento'

const linha = (acao: string, situacao: string | null = null, retomada: boolean | null = null) => ({
	acao,
	situacao,
	retomada,
})

describe('eventoDoHistorico — o que cada ação da trilha conta na B09', () => {
	it('o anexo confirmado é o que conta, não o pedido de URL', () => {
		expect(eventoDoHistorico(linha('confirmar_anexo', 'AGUARDANDO_REVISAO'))).toBe(EventoDoHistorico.ANEXADO)
		expect(eventoDoHistorico(linha('iniciar_anexo', 'ENVIANDO', false))).toBeNull()
		expect(eventoDoHistorico(linha('iniciar_anexo', 'ENVIANDO', true))).toBeNull()
	})

	it('o envio do app conta na confirmação, e a retomada não repete', () => {
		expect(eventoDoHistorico(linha('confirmar_documento_do_onboarding', 'AGUARDANDO_REVISAO', false))).toBe(
			EventoDoHistorico.ENVIADO_NO_APP,
		)
		expect(
			eventoDoHistorico(linha('confirmar_documento_do_onboarding', 'AGUARDANDO_REVISAO', true)),
		).toBeNull()
		expect(eventoDoHistorico(linha('enviar_documento_do_onboarding', 'ENVIANDO'))).toBeNull()
	})

	it('a revisão: aprovado e correção solicitada', () => {
		expect(eventoDoHistorico(linha('aprovar_documento', 'APROVADO'))).toBe(EventoDoHistorico.APROVADO)
		expect(eventoDoHistorico(linha('devolver_documento', 'DEVOLVIDO'))).toBe(
			EventoDoHistorico.CORRECAO_SOLICITADA,
		)
	})

	it('abandonado pela rotina ou pelo anexo que tomou a vaga', () => {
		expect(eventoDoHistorico(linha('recolher_anexo_abandonado'))).toBe(EventoDoHistorico.ABANDONADO)
		expect(eventoDoHistorico(linha('iniciar_anexo', 'ABANDONADO', false))).toBe(EventoDoHistorico.ABANDONADO)
	})

	it('abrir (pelas duas portas) e baixar são acessos', () => {
		expect(eventoDoHistorico(linha('obter_documento'))).toBe(EventoDoHistorico.ABERTO)
		expect(eventoDoHistorico(linha('abrir_arquivo_do_documento'))).toBe(EventoDoHistorico.ABERTO)
		expect(eventoDoHistorico(linha('baixar_documento'))).toBe(EventoDoHistorico.BAIXADO)
		expect(ehAcesso(EventoDoHistorico.ABERTO)).toBe(true)
		expect(ehAcesso(EventoDoHistorico.BAIXADO)).toBe(true)
		expect(ehAcesso(EventoDoHistorico.APROVADO)).toBe(false)
	})

	it('ação que não é de documento fica de fora', () => {
		expect(eventoDoHistorico(linha('registrar_contato'))).toBeNull()
	})
})
