import type { ItemDaVitrine } from '../api/tipos'

const normalizar = (s: string) =>
	s
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase()
		.trim()

/** A vitrine vem inteira (é pequena, e a API não busca): o filtro roda na tela, sem acento e sem caixa. */
export function filtrarPorBairro(itens: ItemDaVitrine[], busca: string): ItemDaVitrine[] {
	const termo = normalizar(busca)
	if (!termo) return itens
	return itens.filter(i => normalizar(i.bairro).includes(termo))
}
