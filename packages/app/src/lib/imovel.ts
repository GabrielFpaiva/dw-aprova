import { ErroDaApi } from '../api/erros'
import type { Empreendimento, Faixa, ItemDaVitrine } from '../api/tipos'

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

/**
 * O id do imóvel vem do endereço. Um id que a API recusa (400 `ENTRADA_INVALIDA`, endereço digitado à mão) é um
 * imóvel que não existe: "Tentar de novo" só repetiria o 400 (revisar-pr §4), e "Ver outros imóveis" resolve.
 */
export function erroDoImovel(erro: unknown): unknown {
	if (erro instanceof ErroDaApi && erro.codigo === 'ENTRADA_INVALIDA')
		return new ErroDaApi(404, 'EMPREENDIMENTO_NAO_ENCONTRADO')
	return erro
}

/**
 * O detalhe montado com o que a vitrine já trouxe (nome, fotos, bairro): a tela abre na hora do toque, com as fotos,
 * em vez de esperar a API do outro lado do continente (queixa de lentidão, 24/11). Descrição, características e valor
 * só a API sabe: ficam vazios, e os blocos aparecem quando ela responde.
 */
export function previaDoImovel(item: ItemDaVitrine): Empreendimento {
	return {
		id: item.id,
		nome: item.nome,
		endereco: { logradouro: '', numero: '', bairro: item.bairro, cidade: item.cidade, uf: item.uf, cep: '' },
		descricao: '',
		caracteristicas: [],
		galeria: item.fotos,
		galeriaChaves: [],
		publicado: true,
		valor: null,
	}
}
