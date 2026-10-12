'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { mutate } from 'swr'
import { chamarApi } from './api'

/**
 * Como o Hub troca de tela: pelo router do Next, sem recarregar a página (anexo B, item 1). Com
 * `window.location`, cada clique voltava à splash, relia o perfil e apagava o cache das leituras
 * (`lib/hub/api.ts`).
 *
 * O router só existe dentro da árvore do App Router, e muita navegação mora fora de um componente
 * que possa chamar `useRouter`: o `pendente()` das pendências, a linha da `Tabela` e as telas
 * desenhadas, que os testes renderizam sem router. Por isso o layout do Hub registra o router aqui
 * (`useNavegacaoDoHub`) e quem navega chama `navegar`.
 */
export interface Navegador {
	push(href: string, opcoes?: { scroll?: boolean }): void
	replace(href: string, opcoes?: { scroll?: boolean }): void
}

let navegador: Navegador | null = null

/** Devolve como desfazer o registro, para o `useEffect` do layout. */
export function registrarNavegador(novo: Navegador): () => void {
	navegador = novo
	return () => {
		if (navegador === novo) navegador = null
	}
}

/**
 * `rolar: false` mantém a rolagem: a troca de filtro (task 20) muda só a consulta da mesma tela, e
 * voltar ao topo a cada letra digitada na busca tirava a lista de vista. Vale também no `push`: a troca
 * de página (task 42) empilha e fica onde está, com o foco no botão da paginação (review da #247).
 */
export function navegar(
	href: string,
	{ substituir = false, rolar = true }: { substituir?: boolean; rolar?: boolean } = {},
): void {
	if (navegador) {
		if (substituir) navegador.replace(href, rolar ? undefined : { scroll: false })
		else navegador.push(href, rolar ? undefined : { scroll: false })
		return
	}
	// De propósito: fora do layout do Hub (uma story, a régua) não há router, e carregar a página é o
	// que resta para o controle não ficar morto.
	if (substituir) window.location.replace(href)
	else window.location.assign(href)
}

type Ler = (caminho: string) => Promise<unknown>
type Gravar = (chave: string, dado: Promise<unknown>, opcoes: { revalidate: false }) => Promise<unknown>

/**
 * Relê, antes de navegar, as leituras que o destino mostra. Depois de uma escrita o cache inteiro é
 * invalidado (`chamarApi`), mas a tela que ainda não está montada só relê ao abrir, e até lá mostra o
 * que tinha: quem acabou de salvar uma unidade via a lista sem ela. Com a página recarregando isso
 * não acontecia, porque o cache morria junto.
 *
 * Os caminhos são os da API (a chave do `useLeitura` do destino), não os da rota. Uma releitura que
 * falha não segura a navegação: a escrita já deu certo, e o destino tenta de novo ao abrir.
 */
export async function relerLeituras(
	caminhos: string[],
	ler: Ler = chamarApi,
	gravar: Gravar = (chave, dado, opcoes) => mutate(chave, dado, opcoes),
): Promise<void> {
	await Promise.all(
		caminhos.map(caminho => gravar(caminho, ler(caminho), { revalidate: false }).catch(() => {})),
	)
}

/**
 * A primeira tela que o Hub mostrou nesta página, a do carregamento. O `voltar` da G06 usa isso: o
 * `document.referrer` é o do carregamento, e deixou de dizer qual foi a tela anterior.
 */
let primeiraTela: string | null = null

/** Anota a tela mostrada; só a primeira da página fica. */
export function anotarTela(rota: string): void {
	if (primeiraTela === null) primeiraTela = rota
}

/**
 * A tela `rota` foi aberta por uma troca de tela no client, e o passo anterior do histórico é desta
 * página, logo do Hub. Não basta ter havido alguma troca: aberta direto (a G06 pelo endereço), ir a
 * outra tela e voltar a ela com o Voltar do navegador deixa antes dela o que havia antes da página,
 * que pode ser outro site (revisão da N1).
 */
export function chegouPeloRouter(rota: string): boolean {
	return primeiraTela !== null && rota !== primeiraTela
}

/** No layout do Hub: registra o router para o `navegar` e anota a primeira tela da página. */
export function useNavegacaoDoHub(): void {
	const router = useRouter()
	const rota = usePathname()
	useEffect(() => registrarNavegador(router), [router])
	useEffect(() => anotarTela(rota), [rota])
}
