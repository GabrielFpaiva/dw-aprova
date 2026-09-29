/**
 * O modal de anexo da B09 (spec `2026-09-28-b09-anexar-em-modal-design.md`): que tipos aceitam anexo
 * agora, por que o "Anexar documento" da navbar desliga, e o texto do aviso de sucesso.
 */

/** O mínimo de uma linha do checklist que decide se ela aceita anexo. */
export interface LinhaParaAnexo {
	tipo: string
	nome: string
	/** A ação da linha: "Anexar" é o que aceita anexo (pendente, corrigir, envio não concluído). */
	acao?: string
}

/**
 * Os tipos que aceitam anexo agora, na ordem da lista, para escolher no modal aberto pela navbar. Um
 * tipo aparece uma vez só, mesmo quando a leva pede dois (dois contracheques): o anexo é por tipo.
 */
export function tiposParaAnexar(linhas: readonly LinhaParaAnexo[]): { valor: string; rotulo: string }[] {
	const vistos = new Set<string>()
	return linhas
		.filter(l => l.acao === 'Anexar' && !vistos.has(l.tipo) && vistos.add(l.tipo))
		.map(l => ({ valor: l.tipo, rotulo: l.nome }))
}

export const SEM_NEGOCIACAO_PARA_ANEXAR = 'Sem negociação ativa, não há onde anexar.'
export const NADA_A_ANEXAR = 'Todos os documentos já foram enviados'

/**
 * Por que o "Anexar documento" da navbar desliga: sem negociação ativa, o anexo não tem onde
 * pendurar; sem tipo que aceite anexo, o modal abriria sem o que escolher. `undefined` = liga.
 */
export function dicaDoAnexar(negociacaoAtiva: boolean, tipos: readonly unknown[]): string | undefined {
	if (!negociacaoAtiva) return SEM_NEGOCIACAO_PARA_ANEXAR
	if (tipos.length === 0) return NADA_A_ANEXAR
	return undefined
}

/** O aviso depois de anexar: cumpre a promessa da nota do modal ("o correspondente é avisado"). */
export function textoDoAviso(nome: string): string {
	return `${nome} anexado. O correspondente foi avisado.`
}
