import { MotivoRecusa } from '@titular/enums'

/** A resposta fixa de "com quem compartilhamos" (P.O., 2.1). O administrador pode editar antes de enviar. */
export const RESPOSTA_COMPARTILHAMENTO =
	'Seus dados pessoais e os documentos que você enviou são compartilhados com a Caixa Econômica ' +
	'Federal, para a análise de crédito do financiamento imobiliário. Não compartilhamos seus dados ' +
	'com mais ninguém.'

/** O motivo da recusa como o titular lê — ele vai na resposta (P.O., 6.2). */
export const MOTIVO_POR_EXTENSO: Record<MotivoRecusa, string> = {
	[MotivoRecusa.NEGOCIACAO_EM_ANDAMENTO]: 'Há uma negociação em andamento que depende destes dados',
	[MotivoRecusa.PROCESSO_NA_CAIXA]: 'Há um processo em análise na Caixa que depende destes dados',
	[MotivoRecusa.CONTRATO_COM_GUARDA]: 'O contrato assinado exige a guarda destes documentos',
	[MotivoRecusa.OBRIGACAO_LEGAL]: 'Uma obrigação legal ou regulatória exige manter estes dados',
	[MotivoRecusa.IDENTIDADE_NAO_CONFIRMADA]: 'Não foi possível confirmar a sua identidade',
}

export const ASSUNTO_DA_RESPOSTA = 'Resposta ao seu pedido sobre dados pessoais — DW Imóveis'
