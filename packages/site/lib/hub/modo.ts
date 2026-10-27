import { destinoDepoisDoLogin } from '../auth/destino'

/**
 * O modo corretor da gerente (task 118, passo 3): ela atende como corretor, nas telas do corretor, só a carteira dela.
 * O navegador guarda a escolha; a API decide pelo cabeçalho (`papelEfetivo` em `packages/api`) e confirma no
 * `GET /equipe/me` (`noModoCorretor`). O armazenamento pode lançar (modo privado, bloqueado): aí o modo fica desligado.
 */
export const CHAVE_DO_MODO = 'dwhub.modo'
const CORRETOR = 'corretor'

type Armazem = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function noModoCorretor(armazem?: Pick<Storage, 'getItem'>): boolean {
	try {
		return (armazem ?? localStorage).getItem(CHAVE_DO_MODO) === CORRETOR
	} catch {
		return false
	}
}

export function entrarNoModoCorretor(armazem?: Pick<Armazem, 'setItem'>): void {
	try {
		;(armazem ?? localStorage).setItem(CHAVE_DO_MODO, CORRETOR)
	} catch {}
}

/** Sai do modo: o "Voltar ao modo gerente", o login e o "Sair" (outra gerente no navegador não herda o modo). */
export function limparModo(armazem?: Pick<Armazem, 'removeItem'>): void {
	try {
		;(armazem ?? localStorage).removeItem(CHAVE_DO_MODO)
	} catch {}
}

/**
 * O item do menu do avatar (e o aviso da A02 do envio para ela, que abre a B02): grava ou apaga a chave e recarrega em
 * `destino`, o início do Hub por padrão. Recarrega de verdade, e por `replace`: o cache
 * das leituras (chave = caminho) não serve a tela de um modo no outro, e o Voltar não traz do bfcache a tela do outro modo.
 */
export function trocarDeModo(
	paraCorretor: boolean,
	destino = '/dwhub',
	armazem?: Armazem,
	janela: Pick<Location, 'replace'> = window.location,
): void {
	if (paraCorretor) entrarNoModoCorretor(armazem)
	else limparModo(armazem)
	janela.replace(destino)
}

/**
 * O "Voltar ao modo gerente" de onde o modo recusa o link de gerente (o favorito, o e-mail, o sino): a tela de recusa
 * (`sem-permissao`, com o `destino` do `ExigePapel`) e o 404/403 da tela do corretor (`EstadoDaTela`). Sai do modo e
 * reabre a tela; o destino passa por `destinoDepoisDoLogin`, porque o da recusa vem da URL.
 */
export function voltarAoModoGerente(
	destino: string,
	armazem?: Armazem,
	janela: Pick<Location, 'replace'> = window.location,
): void {
	limparModo(armazem)
	janela.replace(destinoDepoisDoLogin(destino))
}

/** O cabeçalho de toda chamada à API no modo; fora dele, nenhum. */
export function cabecalhosDoModo(armazem?: Pick<Storage, 'getItem'>): Record<string, string> {
	return noModoCorretor(armazem) ? { 'X-Hub-Modo': CORRETOR } : {}
}

/**
 * O que o layout faz com a chave depois de ler o perfil: a chave que a API não confirma (API de antes, papel que deixou
 * de ser GERENTE, outra conta) sai, e a página recarrega uma vez, sem o cabeçalho. Perfil ainda não lido: nada.
 */
export function acaoDoModo(
	chaveNoModo: boolean,
	perfil: { noModoCorretor?: boolean } | null,
): 'nada' | 'limpar-e-recarregar' {
	return chaveNoModo && perfil && perfil.noModoCorretor !== true ? 'limpar-e-recarregar' : 'nada'
}
