import { aAcaoPodeTerAcontecido, ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

/**
 * A pré-análise aberta e sem correspondente (task 106.5, E-3b), como a B16 do Gerente a lê
 * (`GET /hub/admin/clientes/:id`, `preAnaliseOrfa`): os correspondentes ativos, com o indisponível marcado (é escolha
 * do Gerente; os documentos esperam).
 */
export interface PreAnaliseOrfaLida {
	id: string
	correspondentes: { id: string; nome: string; disponivel: boolean }[]
}

/** `PUT /pre-analises/:id/correspondente`. */
export const caminhoDaAtribuicao = (id: string) => `/pre-analises/${id}/correspondente`

/**
 * Quem está marcado no painel: a escolha, se ela segue na lista; senão o primeiro (o pen marca o primeiro). A lista
 * relida depois de um `CORRESPONDENTE_INVALIDO` não tem mais quem saiu, e a marca não pode ficar num id que sumiu.
 */
export function correspondenteEscolhido(
	correspondentes: readonly { id: string }[],
	escolha: string | null,
): string | null {
	if (escolha !== null && correspondentes.some(c => c.id === escolha)) return escolha
	return correspondentes[0]?.id ?? null
}

/** As recusas da API (`AtribuirPreAnalise`): a B16 estava velha. Todas relêem e fecham o diálogo. */
const RECUSA_DA_ATRIBUICAO: Record<string, string> = {
	PRE_ANALISE_JA_ATRIBUIDA: 'Esta pré-análise já tem correspondente.',
	PRE_ANALISE_ENCERRADA: 'Esta pré-análise foi encerrada.',
	CORRESPONDENTE_INVALIDO: 'O correspondente escolhido não está mais ativo. Escolha outro.',
	PRE_ANALISE_NAO_ENCONTRADA: 'Esta pré-análise não existe mais.',
}

/** O texto do erro do "Atribuir", depois do texto geral (401, 403, falha depois do commit). */
export function mensagemDeAtribuirPreAnalise(erro: unknown, telaAtualizada = true): string {
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (erro instanceof ErroDaApi && erro.codigo && RECUSA_DA_ATRIBUICAO[erro.codigo]) {
		const atualizacao = telaAtualizada
			? 'A tela foi atualizada.'
			: 'Não foi possível atualizar a tela. Atualize a página.'
		return `${RECUSA_DA_ATRIBUICAO[erro.codigo]} ${atualizacao}`
	}
	return 'Não foi possível atribuir a pré-análise. Tente de novo.'
}

const encerraAAtribuicao = (erro: unknown): boolean =>
	aAcaoPodeTerAcontecido(erro) ||
	(erro instanceof ErroDaApi && erro.codigo !== null && erro.codigo in RECUSA_DA_ATRIBUICAO)

export type DesfechoDaAtribuicao = { tipo: 'ATRIBUIDA' } | { tipo: 'FECHA'; texto: string }

/**
 * Manda a atribuição e relê a B16 antes de o diálogo fechar: atribuída, o painel some (a órfã deixou de ser órfã).
 * A recusa terminal e a falha depois do commit também relêem e fecham, com o texto sobre a tela, que diz se a releitura
 * veio; a falha depois do commit não convida a repetir (a atribuição pode estar gravada). O resto (rede, 5xx) lança: o
 * diálogo fica aberto com o erro, para tentar de novo.
 */
export async function atribuirPreAnalise(
	id: string,
	correspondenteId: string,
	tela: { chamar: (caminho: string, corpo: unknown) => Promise<unknown>; reler: () => Promise<boolean> },
): Promise<DesfechoDaAtribuicao> {
	try {
		await tela.chamar(caminhoDaAtribuicao(id), { correspondenteId })
	} catch (erro) {
		if (!encerraAAtribuicao(erro)) throw erro
		const relida = await tela.reler().catch(() => false)
		return { tipo: 'FECHA', texto: mensagemDeAtribuirPreAnalise(erro, relida) }
	}
	// gravada: a falha da releitura não desfaz a atribuição nem vira "tente de novo"
	await tela.reler().catch(() => false)
	return { tipo: 'ATRIBUIDA' }
}
