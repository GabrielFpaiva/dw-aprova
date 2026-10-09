import { TipoRenda } from '@cliente/enums'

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
	/**
	 * O documento fora da lista padrão (task 89): o nome e a descrição vêm da vaga que alguém abriu na
	 * negociação (`DocumentoPersonalizado`). Não conta em leva nenhuma.
	 */
	PERSONALIZADO = 'PERSONALIZADO',
}

/** O mesmo número que `DOCUMENTOS_EXIGIDOS` da `Jornada`. */
export const QUANTIDADE_NO_ONBOARDING = 4

/**
 * O onboarding é uma sequência, não um checklist: quatro contracheques para renda formal, quatro
 * extratos para informal — o que os testes da fundação chamam de "a lista de contracheques" e "a
 * lista de extratos". Um tipo só, repetido.
 *
 * Mesmo comportamento de antes da spec `2026-09-28-documentos-em-duas-levas-design.md`: a regra
 * nova do onboarding (dois contracheques, informal sem documento de renda) vai com a task do app.
 */
export function exigidosNoOnboarding(renda: TipoRenda): readonly TipoDocumento[] {
	return renda === TipoRenda.INFORMAL ? [TipoDocumento.EXTRATO_BANCARIO] : [TipoDocumento.CONTRACHEQUE]
}
