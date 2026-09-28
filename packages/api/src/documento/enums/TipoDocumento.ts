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

/**
 * O que a sinalização "documentação anexada" confere antes de atribuir o correspondente e abrir o
 * processo (fase 1D da spec `2026-09-23-hub-sem-admin-design.md`, decisão 6).
 *
 * **Provisória até a task `86e3cunh8`** (documentos em duas levas), que troca esta lista por uma
 * função da leva e do tipo de renda. Mínimo decidido em 24/09 (PR #70).
 *
 * É a parte da primeira leva que vale para todo cliente: identidade e comprovante de residência.
 * Os contracheques dependem do tipo de renda, que só a `jornada` do app guarda; cobrá-los aqui
 * travaria o informal e o cliente cadastrado pelo Hub.
 */
export const EXIGIDOS_NA_SINALIZACAO: readonly TipoDocumento[] = [
	TipoDocumento.RG_CPF,
	TipoDocumento.COMPROVANTE_RESIDENCIA,
]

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
