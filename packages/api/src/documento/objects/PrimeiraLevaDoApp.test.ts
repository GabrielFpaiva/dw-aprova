import { describe, expect, it } from 'bun:test'
import { TipoRenda } from '@cliente/enums'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { primeiraLevaDoApp } from './PrimeiraLevaDoApp'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const REVISOR = '5b1c2d3e-4f50-4a61-9b72-8c9d0e1f2a3b'
const revisado = (s: SituacaoDocumento) =>
	s === SituacaoDocumento.APROVADO || s === SituacaoDocumento.DEVOLVIDO
let n = 0
const doc = (
	tipo: TipoDocumento,
	situacao: SituacaoDocumento,
	extra: { minutos?: number; motivo?: string; origem?: OrigemDocumento; negociacaoId?: string } = {},
) =>
	Documento.restore({
		id: crypto.randomUUID(),
		clienteId: CLIENTE,
		negociacaoId: extra.negociacaoId ?? null,
		tipo,
		origem: extra.origem ?? OrigemDocumento.APP,
		situacao,
		nomeArquivo: 'a.pdf',
		contentType: 'application/pdf',
		tamanhoBytes: 10,
		tentativa: ++n,
		anexadoPor: null,
		// o `restore` exige revisor e data no revisado, e motivo só no devolvido
		revisadoPor: revisado(situacao) ? REVISOR : null,
		revisadoEm: revisado(situacao) ? new Date(Date.UTC(2026, 9, 19, 13)) : null,
		motivoDevolucao: situacao === SituacaoDocumento.DEVOLVIDO ? (extra.motivo ?? 'Ilegível') : null,
		enviadoEm: new Date(Date.UTC(2026, 9, 19, 12, extra.minutos ?? n)),
	})
const { RG_CPF, CONTRACHEQUE, COMPROVANTE_RESIDENCIA } = TipoDocumento
const { AGUARDANDO_REVISAO: AGUARDANDO, APROVADO, DEVOLVIDO, ENVIANDO } = SituacaoDocumento

describe('a primeira leva do app (task 29, frente 4)', () => {
	it('formal completo: identidade, dois contracheques e o comprovante', () => {
		const l = primeiraLevaDoApp(
			[
				doc(RG_CPF, AGUARDANDO),
				doc(CONTRACHEQUE, AGUARDANDO),
				doc(CONTRACHEQUE, AGUARDANDO),
				doc(COMPROVANTE_RESIDENCIA, AGUARDANDO),
			],
			TipoRenda.FORMAL,
		)
		expect(l.completa).toBe(true)
		expect(l.aguardandoRevisao).toBe(true)
		expect(l.todosAprovados).toBe(false)
		expect(l.comprovanteEnviado).toBe(true)
	})

	it('o informal não precisa de contracheque', () => {
		const l = primeiraLevaDoApp(
			[doc(RG_CPF, APROVADO), doc(COMPROVANTE_RESIDENCIA, APROVADO)],
			TipoRenda.INFORMAL,
		)
		expect(l.completa).toBe(true)
		expect(l.todosAprovados).toBe(true)
	})

	it('sem comprovante não está completa', () => {
		const l = primeiraLevaDoApp([doc(RG_CPF, APROVADO)], TipoRenda.INFORMAL)
		expect(l.completa).toBe(false)
		expect(l.comprovanteEnviado).toBe(false)
		expect(l.devolvidos).toEqual([])
	})

	it('o contracheque devolvido aparece com o motivo e conta para o desconto', () => {
		const l = primeiraLevaDoApp(
			[
				doc(RG_CPF, APROVADO),
				doc(CONTRACHEQUE, APROVADO),
				doc(CONTRACHEQUE, DEVOLVIDO, { motivo: 'Embaçado' }),
				doc(COMPROVANTE_RESIDENCIA, APROVADO),
			],
			TipoRenda.FORMAL,
		)
		expect(l.completa).toBe(false)
		expect(l.devolvidos).toEqual([{ tipo: CONTRACHEQUE, motivo: 'Embaçado' }])
		expect(l.contrachequesDevolvidos).toBe(1)
		expect(l.identidadeDevolvida).toBe(false)
	})

	it('o contracheque reenviado entra no lugar do devolvido, e o aprovado continua contando', () => {
		const l = primeiraLevaDoApp(
			[
				doc(RG_CPF, APROVADO, { minutos: 1 }),
				doc(CONTRACHEQUE, APROVADO, { minutos: 2 }),
				doc(CONTRACHEQUE, DEVOLVIDO, { minutos: 3, motivo: 'Embaçado' }),
				doc(COMPROVANTE_RESIDENCIA, APROVADO, { minutos: 4 }),
				doc(CONTRACHEQUE, AGUARDANDO, { minutos: 5 }),
			],
			TipoRenda.FORMAL,
		)
		expect(l.completa).toBe(true)
		expect(l.devolvidos).toEqual([])
		expect(
			l.vigentes
				.filter(d => d.tipo === CONTRACHEQUE)
				.map(d => d.situacao)
				.sort(),
		).toEqual([AGUARDANDO, APROVADO])
	})

	it('a identidade devolvida aparece', () => {
		const l = primeiraLevaDoApp(
			[doc(RG_CPF, DEVOLVIDO, { motivo: 'Ilegível' }), doc(COMPROVANTE_RESIDENCIA, APROVADO)],
			TipoRenda.INFORMAL,
		)
		expect(l.identidadeDevolvida).toBe(true)
	})

	it('não conta envio inacabado, documento do Hub nem documento de negociação', () => {
		const l = primeiraLevaDoApp(
			[
				doc(RG_CPF, APROVADO),
				doc(COMPROVANTE_RESIDENCIA, ENVIANDO),
				doc(COMPROVANTE_RESIDENCIA, AGUARDANDO, { origem: OrigemDocumento.WHATSAPP }),
				doc(COMPROVANTE_RESIDENCIA, AGUARDANDO, { negociacaoId: '8d4f2a61-3c7e-4b95-8a02-1e6d9f3c5b84' }),
			],
			TipoRenda.INFORMAL,
		)
		expect(l.comprovanteEnviado).toBe(false)
	})
})
