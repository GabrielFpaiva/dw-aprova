import type { QueryClient } from '@tanstack/react-query'
import { ErroDaApi } from '../api/erros'

/**
 * A sessão que acaba em qualquer leitura ou escrita leva para a abertura com o aviso (revisar-pr §4, "Saída forçada
 * sem dizer por quê"). O cache sai antes (§3, "Caminho até o login sem recarregar"): sem isso, quem entra depois na
 * mesma aba veria a jornada e os imóveis de quem saiu. O push do sino (task 112) encerra junto, como no "Sair": caixa
 * vazia e entrada de avisos desligada até a próxima sessão (Codex na #340: só esvaziar a caixa a deixava encher de novo).
 */
export function criarAoErroDeSessao({
	queryClient,
	irParaAbertura,
	push,
}: {
	queryClient: QueryClient
	irParaAbertura: () => void
	push?: { encerrar(): Promise<void> | void }
}) {
	return (erro: unknown) => {
		if (!(erro instanceof ErroDaApi) || erro.codigo !== 'SESSAO_INVALIDA') return
		queryClient.clear()
		void push?.encerrar()
		irParaAbertura()
	}
}
