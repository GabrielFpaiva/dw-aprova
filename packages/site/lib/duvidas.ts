import { DUVIDAS_FREQUENTES } from '../../api/src/atendimento/objects/duvidasFrequentes'

/** As perguntas da página. A lista é a da API, que a Duda do chat também lê (C-5). */
export type { DuvidaFrequente } from '../../api/src/atendimento/objects/duvidasFrequentes'
export const DUVIDAS = DUVIDAS_FREQUENTES

/** Foto real da área de lazer de um empreendimento da BSN, sob o scrim do cabeçalho. */
export const MIDIA_DUVIDAS = '/empreendimentos/duvidas-piscina-e-espreguicadeiras.jpg'

/** Cabeçalho da página, §4 da spec. */
export const TOPO_DUVIDAS = {
	eyebrow: 'Dúvidas frequentes',
	titulo: 'Comprar seu imóvel pode ser mais simples.',
	apoio:
		'Reunimos as respostas das perguntas que mais recebemos. Se a sua situação for diferente, fale com a nossa equipe — cada caso precisa ser avaliado com cuidado.',
}

/** CTA final, §6 da spec. A mensagem é a aprovada; mudar exige nova aprovação da DW. */
export const CONVITE_DUVIDAS = {
	titulo: 'Ainda ficou com alguma dúvida?',
	texto: 'Conte sua situação para a nossa equipe. A gente explica o próximo passo sem complicação.',
	acao: 'Tirar dúvida no WhatsApp',
	mensagem:
		'Olá! Vim pela página de dúvidas da DW Imóveis JP e gostaria de entender melhor como funciona a compra do meu imóvel.',
}
