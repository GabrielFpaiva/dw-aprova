import type { QueryClient } from '@tanstack/react-query'
import { ErroDaApi } from '../api/erros'

/**
 * A sessão que acaba em qualquer leitura ou escrita leva para a abertura com o aviso (revisar-pr §4, "Saída forçada
 * sem dizer por quê"). O cache sai antes (§3, "Caminho até o login sem recarregar"): sem isso, quem entra depois na
 * mesma aba veria a jornada e os imóveis de quem saiu. Os avisos do sino (task 112) saem junto, pelo mesmo motivo.
 */
export function criarAoErroDeSessao({
	queryClient,
	irParaAbertura,
	avisos,
}: {
	queryClient: QueryClient
	irParaAbertura: () => void
	avisos?: { esvaziar(): void }
}) {
	return (erro: unknown) => {
		if (!(erro instanceof ErroDaApi) || erro.codigo !== 'SESSAO_INVALIDA') return
		queryClient.clear()
		avisos?.esvaziar()
		irParaAbertura()
	}
}
