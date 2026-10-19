import type { Faixa, ItemDaVitrine } from '../api/tipos'

const numero = (n: number) => n.toLocaleString('pt-BR')
const intervalo = ({ de, ate }: { de: number; ate: number }) =>
	de === ate ? numero(de) : `${numero(de)} a ${numero(ate)}`

/**
 * "2 quartos · 45 m²", das unidades disponíveis (a faixa da vitrine). Sem unidade disponível a API manda `null`, e o
 * pedaço some: desde a task 93 ninguém cadastra unidade, então o comum é a linha vazia.
 */
export function textoDaFaixa(quartos: Faixa, metragem: Faixa): string {
	const partes: string[] = []
	if (quartos) partes.push(`${intervalo(quartos)} ${quartos.ate === 1 ? 'quarto' : 'quartos'}`)
	if (metragem) partes.push(`${intervalo(metragem)} m²`)
	return partes.join(' · ')
}

/** A segunda linha do cartão do 13: "Mangabeira · 2 quartos · 45 m²". */
export function resumoDoCartao(item: Pick<ItemDaVitrine, 'bairro' | 'quartos' | 'metragem'>): string {
	return [item.bairro, textoDaFaixa(item.quartos, item.metragem)].filter(Boolean).join(' · ')
}

export const contagemDeImoveis = (n: number) => (n === 1 ? '1 imóvel' : `${n} imóveis`)
