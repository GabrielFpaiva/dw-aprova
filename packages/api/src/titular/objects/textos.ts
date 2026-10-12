import { Banco, NOME_DO_BANCO } from '@financiamento/enums'
import { MotivoRecusa } from '@titular/enums'

/**
 * O lugar do nome do banco na resposta sugerida. O financiamento não é sempre na Caixa, e a LGPD
 * (art. 18, VII) pede dizer com quem os dados foram compartilhados: a sugestão não afirma um banco
 * nem fica no genérico, deixa o lugar à vista, e o envio é recusado enquanto ele estiver no texto
 * (decisão 12 de 29/09).
 */
export const MARCADOR_DO_BANCO = '[nome do banco]'

/**
 * A resposta sugerida de "com quem compartilhamos" (P.O., 2.1). O Gerente edita na A16 antes de enviar
 * e troca o marcador pelo banco do processo daquele titular.
 */
export const RESPOSTA_COMPARTILHAMENTO =
	`Seus dados pessoais e os documentos que você enviou são compartilhados com ${MARCADOR_DO_BANCO}, ` +
	'para a análise de crédito do seu financiamento imobiliário. Não compartilhamos seus dados com ' +
	'mais ninguém.'

/** O artigo de cada banco, para a frase do titular: "com a Caixa…", "com o Banco do Brasil". */
const ARTIGO_DO_BANCO: Record<Banco, 'a' | 'o'> = {
	[Banco.CAIXA]: 'a',
	[Banco.BANCO_DO_BRASIL]: 'o',
	[Banco.BRADESCO]: 'o',
	[Banco.ITAU]: 'o',
	[Banco.SANTANDER]: 'o',
}

/**
 * A sugestão de "com quem compartilhamos" com os bancos dos processos já enviados (task 33): o banco fica
 * gravado no envio, que é quando os documentos saem da DW. Sem banco, a resposta de sempre, com o
 * marcador: a trava do envio da resposta segue valendo. Com dois ou mais, "e" só antes do último.
 */
export function respostaDeCompartilhamento(bancos: readonly Banco[]): string {
	const nomes = [...new Set(bancos)].map(b => `${ARTIGO_DO_BANCO[b]} ${NOME_DO_BANCO[b]}`)
	if (nomes.length === 0) return RESPOSTA_COMPARTILHAMENTO
	const lista = nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`
	return RESPOSTA_COMPARTILHAMENTO.replace(MARCADOR_DO_BANCO, lista as string)
}

/** O texto ainda tem o marcador do banco, em qualquer caixa de letra: não está pronto para sair. */
export function faltaNomearOBanco(texto: string): boolean {
	return texto.toLowerCase().includes(MARCADOR_DO_BANCO)
}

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
