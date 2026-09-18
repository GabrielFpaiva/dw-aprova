export interface EventoDaAgenda {
	titulo: string
	inicioEm: Date
	fimEm: Date
	local: string
	descricao?: string | null
}

/**
 * O título é fixo porque a `Visita` não carrega o rótulo da unidade, e buscá-lo por visita
 * tornaria `ListarVisitas` um N+1 para enfeitar um link. Quando o Hub quiser "Visita —
 * Torre A 302", ele passa o título; o parâmetro já está aqui para isso.
 */
export const TITULO_DO_EVENTO = 'Visita ao imóvel — DW Imóveis'

/** `20261004T140000Z`, que é o formato que o Google aceita no `dates`. */
const carimbo = (data: Date): string => data.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

/**
 * Monta a URL do evento. Não há chamada de API ao Google — o backlog de infra já registrou
 * que é URL montada, e uma integração pediria conta de serviço e consentimento do usuário
 * para escrever num calendário que não é nosso.
 *
 * Mora na API, e não em cada front, porque o formato UTC acima é regra com fuso: reescrita
 * em duas telas, ela diverge numa delas, e o erro aparece como evento uma hora deslocado no
 * celular do cliente, nunca como teste vermelho.
 */
export function linkDoGoogleAgenda(evento: EventoDaAgenda): string {
	const parametros = new URLSearchParams({
		action: 'TEMPLATE',
		text: evento.titulo,
		dates: `${carimbo(evento.inicioEm)}/${carimbo(evento.fimEm)}`,
		location: evento.local,
	})

	if (evento.descricao) parametros.set('details', evento.descricao)

	return `https://calendar.google.com/calendar/render?${parametros.toString()}`
}
