import { limparModo } from '../hub/modo'
import { obterClienteAuth } from './cliente'
import { comDestino } from './destino'

/**
 * Encerra a sessão do Hub e volta para o login.
 *
 * `location.replace`, e não `router.push` nem `location.href`. Recarregar de verdade garante
 * que nenhum estado de tela sobreviva à troca de usuário — o guard de `(protegido)`
 * redirecionaria de qualquer forma, mas só depois de a árvore antiga remontar. E `replace`
 * tira o Hub do histórico: com `href`, apertar Voltar depois de sair traz a tela protegida de
 * volta, e o bfcache a restaura com o DOM e o estado do React intactos, sem rodar nenhum
 * `useEffect` — o nome, o papel e a lista de clientes da pessoa anterior ficam à vista. Num
 * computador de balcão isso é vazamento de sessão.
 *
 * A falha do `signOut` é engolida de propósito, e o `catch` precisa existir de verdade: o SDK
 * normalmente devolve o erro em `{ error }` em vez de rejeitar, mas rejeita quando a rede cai
 * antes da resposta. Sem o `catch`, essa rejeição deixaria a pessoa presa no Hub com o botão
 * em "Saindo…" — e é justamente quando ela mais quer sair. O SDK limpa o `localStorage` (`_removeSession`)
 * depois do /logout, mesmo quando ele falha, então a sessão local já morreu quando chegamos aqui.
 */
export async function sair(destino = '/dwhub/login'): Promise<void> {
	// outra gerente neste navegador não herda o modo corretor (task 118, passo 3)
	limparModo()
	// import dinâmico: `lib/hub/api` importa este arquivo, e o push precisa da sessão ainda viva
	await import('../hub/pushNativo').then(m => m.removerPushDoHub()).catch(() => undefined)
	try {
		await obterClienteAuth().auth.signOut()
	} catch {
		// segue para o login de qualquer jeito — ver acima
	}
	window.location.replace(destino)
}

/**
 * O login para onde vai quem teve a sessão encerrada pela API (401 no Hub, `lib/hub/api.ts`): token
 * vencido ou revogado, ou perfil que não existe. Sem aviso, a pessoa voltava ao login em silêncio. A
 * conta desativada não vem para cá: é o 403 `CONTA_DESATIVADA`, que leva a `/dwhub/conta-desativada`
 * (task 106.9). O texto do aviso ainda fala de acesso desativado porque, com o site novo e a API de
 * antes, o desativado recebe o 401 e cai aqui.
 */
export const LOGIN_COM_SESSAO_ENCERRADA = '/dwhub/login?sessao=encerrada'

/**
 * O login da sessão encerrada com a tela em que a pessoa estava (task 43): entrando de novo, ela volta lá.
 * A conta desativada não entra, e a tela que abre lê com a sessão de quem entrou.
 */
export function loginComSessaoEncerrada(aqui: string): string {
	return comDestino(LOGIN_COM_SESSAO_ENCERRADA, aqui)
}

/** O aviso que o login mostra ao chegar, pela query (`location.search`); `null` é nenhum. */
export function avisoDoLogin(busca: string): string | null {
	if (new URLSearchParams(busca).get('sessao') !== 'encerrada') return null
	return 'A sua sessão terminou. Entre de novo. Se voltar a acontecer, o seu acesso pode ter sido desativado: fale com o Gerente.'
}
