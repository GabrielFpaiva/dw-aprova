import { useQuery } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import type { JSX } from 'react'
import { CHAVES, type Contexto } from '../contexto'
import { useAcaoUnica } from '../lib/acaoUnica'
import { erroDaMinhaCompra, lerMinhaCompra, linhaDoTempo } from '../lib/compra'
import { contatoDoCorretor } from '../lib/corretor'
import { irParaAba } from '../lib/navegacao'
import { sair } from '../lib/sair'
import { MinhaCompraInteresse, MinhaCompraNegociacao, MinhaCompraVazia } from '../telas/MinhaCompra'
import { Perfil } from '../telas/Perfil'

/** O contexto do router, com o tipo declarado: a árvore importa este arquivo (M13 da frente 3). */
const useContexto = (): Contexto => useRouter().options.context as Contexto

/** `/minha-compra`: as abas não passam pela jornada (spec da 31, "Rotas"), só pela sessão. */
export function RotaDaMinhaCompra(): JSX.Element {
	const { api } = useContexto()
	const router = useRouter()
	const compra = useQuery({ queryKey: CHAVES.minhaCompra, queryFn: () => lerMinhaCompra(api) })
	if (compra.error) throw erroDaMinhaCompra(compra.error)
	const aoIr = (caminho: string) => void irParaAba(router, caminho)
	const c = compra.data
	if (!c) return <MinhaCompraVazia aoIr={aoIr} carregando />
	if (c.tipo === 'vazia') return <MinhaCompraVazia aoIr={aoIr} />
	if (c.tipo === 'interesse')
		return <MinhaCompraInteresse aoIr={aoIr} interesse={c.interesse} foto={c.foto} />
	return (
		<MinhaCompraNegociacao
			aoIr={aoIr}
			negociacao={c.negociacao}
			empreendimento={c.empreendimento}
			financiamento={c.financiamento}
			etapas={linhaDoTempo(c)}
			contato={contatoDoCorretor(c.negociacao.corretor)}
		/>
	)
}

/** `/perfil`: os dados e o "Sair" (`lib/sair.ts`), que volta à abertura sem deixar nada da sessão no cache. */
export function RotaDoPerfil(): JSX.Element {
	const { api, sessao, queryClient, push } = useContexto()
	const router = useRouter()
	const dados = useQuery({ queryKey: CHAVES.meusDados, queryFn: () => api.obterMeusDados() })
	const sairAgora = useAcaoUnica(async () => {
		await sair({
			removerAparelho: () => push?.remover() ?? Promise.resolve(),
			refresh: () => sessao.refreshParaSair(),
			encerrarNaApi: r => api.encerrarSessao(r),
			apagar: () => sessao.sair(),
		})
		queryClient.clear()
		await router.navigate({ to: '/abertura', replace: true })
	})
	if (dados.error) throw dados.error
	return (
		<Perfil
			dados={dados.data}
			aoIr={caminho => void irParaAba(router, caminho)}
			aoSair={() => void sairAgora.executar()}
			saindo={sairAgora.ocupado}
		/>
	)
}
