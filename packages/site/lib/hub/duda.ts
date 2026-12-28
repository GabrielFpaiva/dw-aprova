import { mesDoInstante } from './desempenho'
import { comFiltros } from './filtrosNaUrl'

/** A aba Duda (task 130.5): o que a tela deriva de `GET /hub/gerente/duda`. */

const DESFECHOS = [
	{ id: 'VIROU_LEAD', rotulo: 'Virou lead' },
	{ id: 'SO_OLHANDO', rotulo: 'Só estava olhando' },
	{ id: 'SEM_INTERESSE', rotulo: 'Sem interesse' },
	{ id: 'COM_A_EQUIPE', rotulo: 'Passou para a equipe' },
	{ id: 'CONVERSANDO', rotulo: 'Ainda conversando' },
	{ id: 'PAROU_DE_RESPONDER', rotulo: 'Parou de responder' },
] as const

/** `DudaDoGerenteOutputSchema`, na API. As datas ficam em texto: `reviverDatas` não pega `agora` nem `desde`. */
export interface DudaLida {
	agora: string
	mes: string
	ligada: boolean
	ligadaNoServidor: boolean
	conversas: number
	primeiraRespostaSegundos: number | null
	foraDoHorario: number
	viraramLead: number
	porHora: number[]
	desfechos: Record<(typeof DESFECHOS)[number]['id'], number>
	esperando: { id: string; nome: string; username: string | null; motivo: string; desde: string }[]
}

/** A caixa de entrada: a Meta não documenta link para uma conversa. O @ da linha serve para achar a pessoa. */
export const CAIXA_DO_DIRECT = 'https://www.instagram.com/direct/inbox/'

/** O mês da URL; o corrente, o torto e o que ainda não chegou (a API recusa) dão nulo. */
export function lerMesDaDuda(consulta: { get(chave: string): string | null }, agora: Date): string | null {
	const mes = consulta.get('mes')
	return mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) && mes < mesDoInstante(agora) ? mes : null
}

export const caminhoDaDuda = (mes: string | null): string =>
	comFiltros('/hub/gerente/duda', new URLSearchParams(), { mes })

/** "41 s", "3 min", "1 h 20 min"; sem resposta no mês, um traço. */
export function tempoDeResposta(segundos: number | null): string {
	if (segundos === null) return '—'
	if (segundos < 60) return `${segundos} s`
	const minutos = Math.round(segundos / 60)
	if (minutos < 60) return `${minutos} min`
	const resto = minutos % 60
	return `${Math.floor(minutos / 60)} h${resto ? ` ${resto} min` : ''}`
}

/** "41% das conversas". */
export const parteQueVirouLead = ({ viraramLead, conversas }: DudaLida): string =>
	`${conversas ? Math.round((viraramLead / conversas) * 100) : 0}% das conversas`

/** As marcas do eixo, do topo ao zero: três degraus inteiros que cobrem a maior hora. */
export function marcasDoEixo(porHora: readonly number[]): number[] {
	const maior = Math.max(...porHora, 1)
	let passo = 1
	for (let base = 1; passo * 3 < maior; base *= 10)
		passo = [1, 2, 4, 5].map(n => n * base).find(n => n * 3 >= maior) ?? base * 10
	return [3, 2, 1, 0].map(n => n * passo)
}

/** Das 18h às 8h, como a API conta. */
export const foraDoHorario = (hora: number): boolean => hora < 8 || hora >= 18

/** As barras de "Como terminaram", com a largura em relação à maior. */
export function barrasDosDesfechos(desfechos: DudaLida['desfechos']) {
	const maior = Math.max(...Object.values(desfechos), 1)
	return DESFECHOS.map(({ id, rotulo }) => ({
		id,
		rotulo,
		total: desfechos[id],
		largura: (desfechos[id] / maior) * 100,
	}))
}
