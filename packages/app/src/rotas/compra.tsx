import { useQuery } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { type JSX, useEffect } from 'react'
import { ErroDaApi } from '../api/erros'
import type { ItemDosMeusDocumentos } from '../api/tipos'
import { CHAVES, type Contexto } from '../contexto'
import { useAcaoUnica } from '../lib/acaoUnica'
import { erroDaMinhaCompra, lerMinhaCompra, linhaDoTempo } from '../lib/compra'
import { contatoDoCorretor } from '../lib/corretor'
import { abrirDocumentos, irParaAba, voltarAMinhaCompra } from '../lib/navegacao'
import { sair } from '../lib/sair'
import { MeusDocumentos } from '../telas/MeusDocumentos'
import { MinhaCompraInteresse, MinhaCompraNegociacao, MinhaCompraVazia } from '../telas/MinhaCompra'
import { Perfil } from '../telas/Perfil'
import { Botao } from '../ui/Botao'
import { useEnvioDeArquivo } from '../ui/EnvioDeArquivo'
import { LinhaDeErro } from '../ui/LinhaDeErro'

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
			aoAbrirDocumentos={() => void abrirDocumentos(router)}
		/>
	)
}

/**
 * As recusas do envio que a lista explica (I4 e I2 da revisão do plano): o tipo que deixou de ser pedido, o que o
 * corretor está anexando, o envio que o Hub substituiu e o que vai pelo corretor. Repetir dá o mesmo 409; relida, a
 * lista mostra o que mudou.
 */
const RELE_A_LISTA: ReadonlySet<string> = new Set([
	'TIPO_NAO_EXIGIDO',
	'DOCUMENTO_JA_ANEXADO',
	'ENVIO_ABANDONADO',
	'ENVIO_PELO_CORRETOR',
])

const ehCodigo = (erro: unknown, codigo: string) => erro instanceof ErroDaApi && erro.codigo === codigo

/**
 * O "Enviar" de uma linha da 20.1, no desenho do pen (o botão de 48): o envio é o da 29 (`useEnvioDeArquivo`), com a
 * trava do segundo toque (M8), a sessão que caiu indo à abertura e o erro pelo código.
 */
function EnvioDaLinha({
	item,
	rotulo,
	aoConcluir,
	aoErro,
}: {
	item: ItemDosMeusDocumentos
	rotulo: string
	aoConcluir: () => void
	aoErro: (erro: unknown) => void
}) {
	const { api } = useContexto()
	const envio = useEnvioDeArquivo({
		funcoes: {
			iniciar: arquivo => api.iniciarEnvioDaLeva({ tipo: item.tipo, ...arquivo }),
			confirmar: id => api.confirmarEnvioDaLeva(id),
		},
		aoConcluir,
		aoErro,
	})
	return (
		<div className="flex flex-col gap-2">
			<Botao tamanho="pequeno" ocupado={envio.ocupado} onClick={envio.escolher}>
				{envio.ocupado ? 'Enviando…' : rotulo}
			</Botao>
			{envio.campo}
			{envio.erro && <LinhaDeErro>{envio.erro}</LinhaDeErro>}
		</div>
	)
}

/** `/minha-compra/documentos` (20.1): a lista da API e o envio de cada linha. */
export function RotaDosMeusDocumentos(): JSX.Element {
	const { api, queryClient } = useContexto()
	const router = useRouter()
	const lista = useQuery({ queryKey: CHAVES.meusDocumentos, queryFn: () => api.listarMeusDocumentos() })
	// o corretor da linha que vai por ele; a Minha compra já leu, e sem ela o botão é o da DW
	const compra = useQuery({ queryKey: CHAVES.minhaCompra, queryFn: () => lerMinhaCompra(api) })
	const atualizar = () => {
		void queryClient.invalidateQueries({ queryKey: CHAVES.meusDocumentos })
		void queryClient.invalidateQueries({ queryKey: CHAVES.minhaCompra })
	}
	// a negociação que acabou: a lista não existe mais, e a Minha compra diz o que há (I4)
	const voltarSemNegociacao = () => {
		void queryClient.invalidateQueries({ queryKey: CHAVES.minhaCompra })
		void voltarAMinhaCompra(router)
	}
	const semNegociacao = ehCodigo(lista.error, 'NEGOCIACAO_NAO_ENCONTRADA')
	// biome-ignore lint/correctness/useExhaustiveDependencies: volta uma vez, quando a lista responde 404
	useEffect(() => {
		if (semNegociacao) voltarSemNegociacao()
	}, [semNegociacao])
	if (lista.error && !semNegociacao) throw lista.error
	const contato = contatoDoCorretor(
		compra.data?.tipo === 'negociacao' ? compra.data.negociacao.corretor : null,
	)
	return (
		<MeusDocumentos
			itens={semNegociacao ? undefined : lista.data?.itens}
			aoVoltar={() => void voltarAMinhaCompra(router)}
			contato={{ rotulo: contato.pelaDw ? 'Falar com a DW' : 'Falar com o corretor', link: contato.link }}
			envio={(item, rotulo) => (
				<EnvioDaLinha
					item={item}
					rotulo={rotulo}
					aoConcluir={atualizar}
					aoErro={erro => {
						if (ehCodigo(erro, 'NEGOCIACAO_NAO_ENCONTRADA')) voltarSemNegociacao()
						else if (erro instanceof ErroDaApi && RELE_A_LISTA.has(erro.codigo)) atualizar()
					}}
				/>
			)}
		/>
	)
}

/** `/perfil`: os dados e o "Sair" (`lib/sair.ts`), que volta à abertura sem deixar nada da sessão no cache. */
export function RotaDoPerfil(): JSX.Element {
	const { api, sessao, queryClient } = useContexto()
	const router = useRouter()
	const dados = useQuery({ queryKey: CHAVES.meusDados, queryFn: () => api.obterMeusDados() })
	const sairAgora = useAcaoUnica(async () => {
		await sair({
			removerAparelho: async () => undefined,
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
