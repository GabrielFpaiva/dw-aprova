import { MotivoRecusa } from '@titular/enums'

/**
 * A resposta fixa de "com quem compartilhamos" (P.O., 2.1). O Dono pode editar antes de enviar — e
 * deve, para nomear o banco do processo daquele titular: o financiamento não é sempre na Caixa, e a
 * sugestão não pode afirmar um banco que não é o dele.
 */
export const RESPOSTA_COMPARTILHAMENTO =
	'Seus dados pessoais e os documentos que você enviou são compartilhados com o banco que analisa ' +
	'o crédito do seu financiamento imobiliário. Não compartilhamos seus dados com mais ninguém.'

/** O motivo da recusa como o titular lê — ele vai na resposta (P.O., 6.2). */
export const MOTIVO_POR_EXTENSO: Record<MotivoRecusa, string> = {
	[MotivoRecusa.NEGOCIACAO_EM_ANDAMENTO]: 'Há uma negociação em andamento que depende destes dados',
	[MotivoRecusa.PROCESSO_NA_CAIXA]: 'Há um processo de financiamento em análise que depende destes dados',
	[MotivoRecusa.CONTRATO_COM_GUARDA]: 'O contrato assinado exige a guarda destes documentos',
	[MotivoRecusa.OBRIGACAO_LEGAL]: 'Uma obrigação legal ou regulatória exige manter estes dados',
	[MotivoRecusa.IDENTIDADE_NAO_CONFIRMADA]: 'Não foi possível confirmar a sua identidade',
}

export const ASSUNTO_DA_RESPOSTA = 'Resposta ao seu pedido sobre dados pessoais — DW Imóveis'

export const ROTULO_DO_LINK_PDF = 'Baixar seus dados (PDF)'
export const ROTULO_DO_LINK_ZIP = 'Baixar seus documentos (.zip)'

/** Abaixo dos links da cópia. Depois da validade, basta pedir à DW que mande de novo. */
export const avisoDaValidade = (validoAte: string) =>
	`Os links valem até ${validoAte}. Depois disso, fale com a DW Imóveis e enviaremos novos links.`

/** O texto do "Reenviar link": curto, porque a resposta completa já chegou antes. */
export const TEXTO_DO_REENVIO_DO_LINK =
	'Conforme pedido, enviamos novamente os links para a cópia dos seus dados pessoais e dos documentos que você nos enviou.'
