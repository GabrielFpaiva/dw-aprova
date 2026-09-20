export enum TipoDocumento {
	RG_CPF = 'RG_CPF',
	COMPROVANTE_RENDA = 'COMPROVANTE_RENDA',
	COMPROVANTE_RESIDENCIA = 'COMPROVANTE_RESIDENCIA',
	CERTIDAO_ESTADO_CIVIL = 'CERTIDAO_ESTADO_CIVIL',
	CERTIDAO_NASCIMENTO = 'CERTIDAO_NASCIMENTO',
	EXTRATO_BANCARIO = 'EXTRATO_BANCARIO',
	CONTRACHEQUE = 'CONTRACHEQUE',
	CARTEIRA_TRABALHO = 'CARTEIRA_TRABALHO',
	IMPOSTO_RENDA = 'IMPOSTO_RENDA',
	FGTS = 'FGTS',
}

/**
 * Os nove tipos que o processo exige — o denominador do "7 de 9 aprovados" da tela B09.
 *
 * ⚠️ Seis saem das telas, que os nomeiam: RG e CPF, comprovante de renda, comprovante de
 * residência, certidão de estado civil, extrato bancário e certidão de nascimento. Os três
 * últimos são **suposição** do que o financiamento MCMV costuma pedir, e precisam ser
 * confirmados com a DW. Confirmar muda só esta lista: o checklist é calculado na leitura,
 * então nenhuma migration depende dele.
 */
export const EXIGIDOS_NO_PROCESSO: readonly TipoDocumento[] = [
	TipoDocumento.RG_CPF,
	TipoDocumento.COMPROVANTE_RENDA,
	TipoDocumento.COMPROVANTE_RESIDENCIA,
	TipoDocumento.CERTIDAO_ESTADO_CIVIL,
	TipoDocumento.CERTIDAO_NASCIMENTO,
	TipoDocumento.EXTRATO_BANCARIO,
	TipoDocumento.CARTEIRA_TRABALHO,
	TipoDocumento.IMPOSTO_RENDA,
	TipoDocumento.FGTS,
]

/** O mesmo número que `DOCUMENTOS_EXIGIDOS` da `Jornada`. */
export const QUANTIDADE_NO_ONBOARDING = 4

/**
 * O onboarding é uma sequência, não um checklist: quatro contracheques para CLT, quatro
 * extratos para autônomo — o que os testes da fundação chamam de "a lista de contracheques"
 * e "a lista de extratos". Um tipo só, repetido.
 */
export function exigidosNoOnboarding(tipoRenda: 'CLT' | 'AUTONOMO'): readonly TipoDocumento[] {
	return tipoRenda === 'CLT' ? [TipoDocumento.CONTRACHEQUE] : [TipoDocumento.EXTRATO_BANCARIO]
}
