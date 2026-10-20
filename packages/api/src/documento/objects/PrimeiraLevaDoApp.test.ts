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
const { RG_CPF, CONTRACHEQUE, COMPROVANTE_RESIDENCIA, EXTRATO_BANCARIO } = TipoDocumento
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
		expect(l.aguardandoConferencia).toBe(true)
		expect(l.todosConferidos).toBe(false)
		expect(l.comprovanteEnviado).toBe(true)
	})

	it('o informal não precisa de contracheque, e sim do extrato (task 105)', () => {
		const sem = primeiraLevaDoApp(
			[doc(RG_CPF, APROVADO), doc(COMPROVANTE_RESIDENCIA, APROVADO)],
			TipoRenda.INFORMAL,
		)
		expect(sem.completa).toBe(false)
		expect(sem.faltamDaRenda).toEqual([{ tipo: EXTRATO_BANCARIO, faltam: 1 }])
		const com = primeiraLevaDoApp(
			[doc(RG_CPF, APROVADO), doc(COMPROVANTE_RESIDENCIA, APROVADO), doc(EXTRATO_BANCARIO, APROVADO)],
			TipoRenda.INFORMAL,
		)
		expect(com.completa).toBe(true)
		expect(com.todosConferidos).toBe(true)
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
		expect(l.rendaDevolvida).toBe(1)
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

	/** A primeira leva depois da #297: o extrato do informal entra na leva (e na entrada do app). */
	const LEVA_COM_EXTRATO = [
		{ tipo: RG_CPF, quantidade: 1 },
		{ tipo: COMPROVANTE_RESIDENCIA, quantidade: 1 },
		{ tipo: CONTRACHEQUE, quantidade: 2 },
		{ tipo: EXTRATO_BANCARIO, quantidade: 1 },
	]

	it('o que falta da renda, por tipo: o app escolhe a 05C ou a 05D por isto', () => {
		const l = primeiraLevaDoApp(
			[doc(RG_CPF, AGUARDANDO), doc(CONTRACHEQUE, AGUARDANDO), doc(CONTRACHEQUE, AGUARDANDO)],
			TipoRenda.FORMAL_E_INFORMAL,
			LEVA_COM_EXTRATO,
		)
		expect(l.faltamDaRenda).toEqual([{ tipo: EXTRATO_BANCARIO, faltam: 1 }])
		expect(l.rendaCompleta).toBe(false)
		const completa = primeiraLevaDoApp(
			[doc(CONTRACHEQUE, AGUARDANDO), doc(CONTRACHEQUE, AGUARDANDO), doc(EXTRATO_BANCARIO, AGUARDANDO)],
			TipoRenda.FORMAL_E_INFORMAL,
			LEVA_COM_EXTRATO,
		)
		expect(completa.faltamDaRenda).toEqual([])
		expect(completa.rendaCompleta).toBe(true)
	})

	it('o contracheque a mais não completa o extrato que falta', () => {
		const l = primeiraLevaDoApp(
			[doc(CONTRACHEQUE, AGUARDANDO), doc(CONTRACHEQUE, AGUARDANDO), doc(CONTRACHEQUE, AGUARDANDO)],
			TipoRenda.FORMAL_E_INFORMAL,
			LEVA_COM_EXTRATO,
		)
		expect(l.rendaCompleta).toBe(false)
	})

	it('o extrato devolvido desconta da renda como o contracheque; o comprovante não', () => {
		const l = primeiraLevaDoApp(
			[
				doc(EXTRATO_BANCARIO, DEVOLVIDO, { motivo: 'Sem o nome' }),
				doc(COMPROVANTE_RESIDENCIA, DEVOLVIDO, { motivo: 'Vencido' }),
			],
			TipoRenda.INFORMAL,
			LEVA_COM_EXTRATO,
		)
		expect(l.rendaDevolvida).toBe(1)
		expect(l.devolvidos.map(d => d.tipo).sort()).toEqual([COMPROVANTE_RESIDENCIA, EXTRATO_BANCARIO].sort())
	})

	it('sem a leva dada, a régua é a de hoje (`exigencias`)', () => {
		const l = primeiraLevaDoApp([doc(CONTRACHEQUE, AGUARDANDO)], TipoRenda.FORMAL)
		expect(l.faltamDaRenda).toEqual([{ tipo: CONTRACHEQUE, faltam: 1 }])
	})

	/**
	 * O "Aprovar" do corretor só confere (o Gabriel, sobre a #297): a pré-aprovação sai com tudo conferido pelo corretor
	 * (ou já aprovado pelo correspondente), e os documentos seguem aguardando o correspondente.
	 */
	it('a pré-aprovação conta a conferência do corretor, não a aprovação', () => {
		const conferido = (tipo: TipoDocumento) => {
			const d = doc(tipo, AGUARDANDO)
			d.conferirPeloCorretor(new Date())
			return d
		}
		const l = primeiraLevaDoApp(
			[
				conferido(RG_CPF),
				conferido(CONTRACHEQUE),
				doc(CONTRACHEQUE, APROVADO),
				conferido(COMPROVANTE_RESIDENCIA),
			],
			TipoRenda.FORMAL,
		)
		expect(l.aguardandoConferencia).toBe(false)
		expect(l.todosConferidos).toBe(true)
		expect(l.vigentes.filter(d => d.situacao === AGUARDANDO)).toHaveLength(3)
		const faltaUm = primeiraLevaDoApp(
			[
				conferido(RG_CPF),
				conferido(CONTRACHEQUE),
				doc(CONTRACHEQUE, AGUARDANDO),
				conferido(COMPROVANTE_RESIDENCIA),
			],
			TipoRenda.FORMAL,
		)
		expect(faltaUm.aguardandoConferencia).toBe(true)
		expect(faltaUm.todosConferidos).toBe(false)
	})
})
