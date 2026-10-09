import { ErroDaApi } from './api'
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
	if (falha instanceof ErroDaApi && falha.codigo === 'EMPREENDIMENTO_INDISPONIVEL')
		return 'Esse empreendimento saiu da venda. Escolha outro.'
	return 'Não foi possível registrar o interesse agora. Tente de novo.'
}
