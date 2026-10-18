import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'
import { casaComTexto } from './filtrosNaUrl'
import { dinheiro } from './formatar'

/** Um empreendimento como a B10 o lê; `valor` é da task 93, e a API de antes não manda. */
interface EmpreendimentoLido {
	id: string
	nome: string
	valor?: string | null
	capa: string | null
}

/**
 * Os cartões da B10 (task 93): os empreendimentos à venda, recortados pela busca, com o valor do prédio.
 * Sem o valor informado pelo Gerente, "Valor a informar".
 */
export function empreendimentosNaB10(lidos: readonly EmpreendimentoLido[], busca: string) {
	return lidos
		.filter(e => casaComTexto([e.nome], busca))
		.map(e => ({
			id: e.id,
			nome: e.nome,
			valor: e.valor ? dinheiro(e.valor) : 'Valor a informar',
			capa: e.capa,
		}))
}

/** O que a B10 está fazendo: consulta (`null`), escolher o imóvel do interesse, ou abrir a negociação. */
export function subtituloDaB10(empreendimentos: number, modo: 'INTERESSE' | 'ABRIR' | null): string {
	if (modo === 'ABRIR')
		return 'Escolha o empreendimento e a preferência de andar para abrir a negociação do cliente'
	if (modo === 'INTERESSE')
		return 'Escolha o empreendimento e a preferência de andar para registrar o interesse do cliente'
	const quantos = `${empreendimentos} ${empreendimentos === 1 ? 'empreendimento' : 'empreendimentos'}`
	return `${quantos} à venda · consulta apenas, o estoque é do Gerente`
}

/** A recusa do "Registrar interesse" da B10. */
export function mensagemDoInteressePeloEstoque(falha: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(falha)
	if (geral) return geral
	if (falha instanceof ErroDaApi && falha.codigo === 'EMPREENDIMENTO_INDISPONIVEL')
		return 'Esse empreendimento saiu da venda. Escolha outro.'
	if (falha instanceof ErroDaApi && falha.codigo === 'CLIENTE_NAO_ENCONTRADO')
		return 'Este cliente não está mais na sua carteira. Volte a Clientes e atualize a página.'
	return 'Não foi possível registrar o interesse agora. Tente de novo.'
}

/**
 * Os três números da A09 do Gerente (task 93): sem unidade, as contagens por estado de unidade perdem o
 * sentido. Fica o que ele precisa agir: o que está à venda, o que está fora, e o que não tem valor (sem o
 * valor do prédio, a venda não assina).
 */
export function numerosDaA09(empreendimentos: readonly { publicado: boolean; valor?: string | null }[]) {
	const publicados = empreendimentos.filter(e => e.publicado).length
	const semValor = empreendimentos.filter(e => !e.valor).length
	return {
		publicados: { valor: publicados, detalhe: 'à venda no app' },
		preLancamento: { valor: empreendimentos.length - publicados, detalhe: 'fora do app e da venda' },
		semValor: { valor: semValor, detalhe: semValor > 0 ? 'sem ele, a venda não assina' : 'todos com valor' },
	}
}

/**
 * A tabela da A09 no recorte do `?situacao=`. O recorte é da tela, e não da API: a API recortava a lista, e os
 * números do Gerente (`numerosDaA09`), contados sobre ela, diziam 0 pré-lançamentos com o filtro "Publicados".
 * O estoque é curto (um empreendimento por prédio), então a tela lê tudo e recorta aqui.
 */
export function recorteDaA09<T extends { publicado: boolean }>(
	empreendimentos: readonly T[],
	situacao: 'PUBLICADO' | 'PRE_LANCAMENTO' | null,
): T[] {
	if (!situacao) return [...empreendimentos]
	return empreendimentos.filter(e => e.publicado === (situacao === 'PUBLICADO'))
}
