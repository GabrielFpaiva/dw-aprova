import { describe, expect, it } from 'bun:test'
import { EventoDoHistorico, SituacaoDocumento } from '@documento/enums'
import { devolucoesEmAberto } from './devolucoesEmAberto'
import {
	ACOES_DO_HISTORICO,
	type DocumentoNaVaga,
	ehAcesso,
	eventoDoHistorico,
	vagasDoHistorico,
} from './HistoricoDoDocumento'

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

	it('o envio da leva pelo app (task 31): a confirmação conta; o abandono do preso do app também', () => {
		expect(eventoDoHistorico(linha('confirmar_documento_da_leva', 'AGUARDANDO_REVISAO', false))).toBe(
			EventoDoHistorico.ENVIADO_NO_APP,
		)
		expect(eventoDoHistorico(linha('confirmar_documento_da_leva', 'AGUARDANDO_REVISAO', true))).toBeNull()
		expect(eventoDoHistorico(linha('iniciar_envio_da_leva', 'ABANDONADO', false))).toBe(
			EventoDoHistorico.ABANDONADO,
		)
		expect(eventoDoHistorico(linha('iniciar_envio_da_leva', 'ENVIANDO', false))).toBeNull()
		expect(ACOES_DO_HISTORICO).toContain('confirmar_documento_da_leva')
		expect(ACOES_DO_HISTORICO).toContain('iniciar_envio_da_leva')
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

/** Um documento criado no minuto `criadoEm`; o devolvido, devolvido no minuto `devolvidoEm`. */
const doc = (
	id: string,
	criadoEm: number,
	situacao: SituacaoDocumento,
	extra: Partial<DocumentoNaVaga> = {},
): DocumentoNaVaga => ({
	id,
	tipo: 'CONTRACHEQUE',
	comNegociacao: true,
	situacao,
	criadoEm,
	devolvidoEm: null,
	abandonadoEm: null,
	...extra,
})

describe('vagasDoHistorico — de que vaga é cada documento (review da #150)', () => {
	it('dois contracheques são duas vagas; o reenvio do devolvido segue na vaga dele', () => {
		const vagas = vagasDoHistorico([
			doc('c1', 1, SituacaoDocumento.DEVOLVIDO, { devolvidoEm: 3 }),
			doc('c2', 2, SituacaoDocumento.APROVADO),
			doc('c3', 4, SituacaoDocumento.AGUARDANDO_REVISAO),
		])

		expect(Object.fromEntries(vagas)).toEqual({ c1: 'c1', c2: 'c2', c3: 'c1' })
	})

	it('o anexado antes da devolução não é o reenvio dela: foi anexado sem saber', () => {
		const vagas = vagasDoHistorico([
			doc('c1', 1, SituacaoDocumento.DEVOLVIDO, { devolvidoEm: 5 }),
			doc('c2', 2, SituacaoDocumento.AGUARDANDO_REVISAO),
			doc('c3', 6, SituacaoDocumento.AGUARDANDO_REVISAO),
		])

		expect(Object.fromEntries(vagas)).toEqual({ c1: 'c1', c2: 'c2', c3: 'c1' })
	})

	it('um reenvio fecha uma devolução só, a mais antiga', () => {
		const vagas = vagasDoHistorico([
			doc('c1', 1, SituacaoDocumento.DEVOLVIDO, { devolvidoEm: 3 }),
			doc('c2', 2, SituacaoDocumento.DEVOLVIDO, { devolvidoEm: 4 }),
			doc('c3', 5, SituacaoDocumento.AGUARDANDO_REVISAO),
			doc('c4', 6, SituacaoDocumento.AGUARDANDO_REVISAO),
		])

		expect(Object.fromEntries(vagas)).toEqual({ c1: 'c1', c2: 'c2', c3: 'c1', c4: 'c2' })
	})

	it('o envio não concluído deixa a vaga para o próximo', () => {
		const vagas = vagasDoHistorico([
			doc('c1', 1, SituacaoDocumento.APROVADO),
			doc('c2', 2, SituacaoDocumento.ABANDONADO, { abandonadoEm: 2 }),
			doc('c3', 3, SituacaoDocumento.AGUARDANDO_REVISAO),
		])

		expect(Object.fromEntries(vagas)).toEqual({ c1: 'c1', c2: 'c2', c3: 'c2' })
	})

	it('o abandono depois de o outro nascer não faz dele um reenvio: eram dois envios em paralelo (segundo review da #150)', () => {
		const vagas = vagasDoHistorico([
			doc('c1', 1, SituacaoDocumento.ABANDONADO, { abandonadoEm: 5 }),
			doc('c2', 2, SituacaoDocumento.AGUARDANDO_REVISAO),
			doc('c3', 6, SituacaoDocumento.AGUARDANDO_REVISAO),
		])

		expect(Object.fromEntries(vagas)).toEqual({ c1: 'c1', c2: 'c2', c3: 'c1' })
	})

	it('o do onboarding não é reenvio de devolução: a correção volta anexada na negociação', () => {
		const vagas = vagasDoHistorico([
			doc('c1', 1, SituacaoDocumento.DEVOLVIDO, { comNegociacao: false, devolvidoEm: 2 }),
			doc('c2', 3, SituacaoDocumento.AGUARDANDO_REVISAO, { comNegociacao: false }),
			doc('c3', 4, SituacaoDocumento.AGUARDANDO_REVISAO),
		])

		expect(Object.fromEntries(vagas)).toEqual({ c1: 'c1', c2: 'c2', c3: 'c1' })
	})

	/**
	 * Revisor da #299 (P16): o envio do app depois da devolução de um documento sem negociação é o reenvio dela, na
	 * mesma régua do `devolucoesEmAberto`; a devolução de documento da negociação segue fechando só com o anexo.
	 */
	it('o envio do app continua a vaga do devolvido sem negociação, e não a do devolvido da negociação', () => {
		expect(
			Object.fromEntries(
				vagasDoHistorico([
					doc('c1', 1, SituacaoDocumento.DEVOLVIDO, { comNegociacao: false, devolvidoEm: 2 }),
					doc('c2', 3, SituacaoDocumento.AGUARDANDO_REVISAO, { comNegociacao: false, doApp: true }),
				]),
			),
		).toEqual({ c1: 'c1', c2: 'c1' })
		expect(
			Object.fromEntries(
				vagasDoHistorico([
					doc('c1', 1, SituacaoDocumento.DEVOLVIDO, { devolvidoEm: 2 }),
					doc('c2', 3, SituacaoDocumento.AGUARDANDO_REVISAO, { comNegociacao: false, doApp: true }),
				]),
			),
		).toEqual({ c1: 'c1', c2: 'c2' })
	})

	it('a fila de correções e o histórico dizem o mesmo do reenvio pelo app', () => {
		const documentos = [
			doc('c1', 1, SituacaoDocumento.DEVOLVIDO, { comNegociacao: false, devolvidoEm: 2 }),
			doc('c2', 3, SituacaoDocumento.AGUARDANDO_REVISAO, { comNegociacao: false, doApp: true }),
		]
		const vagas = vagasDoHistorico(documentos)
		const abertas = devolucoesEmAberto(documentos.map(d => ({ ...d, clienteId: 'cliente' })))
		// fechada na fila de correções, e o reenvio na mesma linha do tempo do devolvido
		expect([...abertas]).toEqual([])
		expect(vagas.get('c2')).toBe(vagas.get('c1'))
	})

	it('cada tipo tem as suas vagas', () => {
		const vagas = vagasDoHistorico([
			doc('rg', 1, SituacaoDocumento.DEVOLVIDO, { tipo: 'RG_CPF', devolvidoEm: 2 }),
			doc('c1', 3, SituacaoDocumento.AGUARDANDO_REVISAO),
			doc('rg2', 4, SituacaoDocumento.AGUARDANDO_REVISAO, { tipo: 'RG_CPF' }),
		])

		expect(Object.fromEntries(vagas)).toEqual({ rg: 'rg', c1: 'c1', rg2: 'rg' })
	})
})
