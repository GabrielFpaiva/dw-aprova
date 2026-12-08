import { useMutation, useQuery } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { type JSX, useEffect, useId, useMemo, useRef, useState } from 'react'
import { ErroDaApi, mensagemDoErro } from '../api/erros'
import type { EstadoCivil, ItemDosMeusDocumentos } from '../api/tipos'
import { CHAVES, type Contexto } from '../contexto'
import { useAcaoUnica } from '../lib/acaoUnica'
import { erroDaMinhaCompra, lerMinhaCompra, linhaDoTempo } from '../lib/compra'
import { contatoDoCorretor } from '../lib/corretor'
import { TEXTO_DO_ESTADO_CIVIL_NAO_ESCOLHIDO } from '../lib/estadoCivil'
import { estadoDaLeitura } from '../lib/estadoDaLeitura'
import { abrirDocumentos, irParaAba, voltarAMinhaCompra } from '../lib/navegacao'
import { sair } from '../lib/sair'
import { rotaDaTela } from '../lib/telas'
import { MeusDocumentos } from '../telas/MeusDocumentos'
import { MinhaCompraInteresse, MinhaCompraNegociacao, MinhaCompraVazia } from '../telas/MinhaCompra'
import { Perfil } from '../telas/Perfil'
import { Botao } from '../ui/Botao'
import { useEnvioDeArquivo } from '../ui/EnvioDeArquivo'
import { LinhaDeErro } from '../ui/LinhaDeErro'
import { SemSituacao, useFocoNoTitulo } from '../ui/SemSituacao'
import { useAbrirDuda } from './duda'

/** O contexto do router, com o tipo declarado: a árvore importa este arquivo (M13 da frente 3). */
const useContexto = (): Contexto => useRouter().options.context as Contexto

/** `/minha-compra`: as abas não passam pela jornada (spec da 31, "Rotas"), só pela sessão. */
export function RotaDaMinhaCompra(): JSX.Element {
	const { api } = useContexto()
	const router = useRouter()
	const compra = useQuery({ queryKey: CHAVES.minhaCompra, queryFn: () => lerMinhaCompra(api) })
	// só sem dado: com dado, a releitura que falhou não derruba a tela (o "Tentar de novo" não a reergueria)
	if (compra.error && !compra.data) throw erroDaMinhaCompra(compra.error)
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
 * As recusas do envio que a lista explica (I4 e I2 da revisão do plano; o 404 da lista só vem da API de antes, com a negociação cancelada; a nova responde 200 com a consulta): o tipo que deixou de ser pedido, o que o
 * corretor está anexando, o envio que o Hub substituiu e o que vai pelo corretor. Repetir dá o mesmo 409; relida, a
 * lista mostra o que mudou.
 */
const RELE_A_LISTA: ReadonlySet<string> = new Set([
	'TIPO_NAO_EXIGIDO',
	'DOCUMENTO_JA_ANEXADO',
	'ENVIO_ABANDONADO',
	'ENVIO_PELO_CORRETOR',
])

/** Quem está enviando cada tipo agora: o envio que se repete por tipo vai um de cada vez. */
type VezDoTipo = {
	ocupante: (tipo: string) => string | undefined
	marcar: (tipo: string, id: string, ocupado: boolean) => void
}

const ehCodigo = (erro: unknown, codigo: string) => erro instanceof ErroDaApi && erro.codigo === codigo

/**
 * O "Enviar" de uma linha da 20.1, no desenho do pen (o botão de 48): o envio é o da 29 (`useEnvioDeArquivo`), com a
 * trava do segundo toque (M8), a sessão que caiu indo à abertura e o erro pelo código.
 *
 * `travado`: a lista está sendo relida ou não pôde ser relida (`lib/estadoDaLeitura`). A linha ainda diz "Enviar" pelo
 * dado velho, e o mesmo arquivo iria para a outra vaga do tipo (os dois contracheques; `planoDoEnvio` na API): nenhum
 * envio novo, nem pelo toque nem pelo arquivo que chegue ao campo (review 4 da D). `bloqueado`: a releitura falhou, e o
 * botão diz que está sem ação (`aria-disabled`); só no ar, a trava não muda a tela.
 */
function EnvioDaLinha({
	item,
	rotulo,
	aoConcluir,
	aoErro,
	vez,
	travado,
	bloqueado,
}: {
	item: ItemDosMeusDocumentos
	rotulo: string
	aoConcluir: () => void
	aoErro: (erro: unknown) => void
	vez: VezDoTipo
	travado: boolean
	bloqueado: boolean
}) {
	const { api } = useContexto()
	const id = useId()
	const envio = useEnvioDeArquivo({
		funcoes: {
			iniciar: arquivo => api.iniciarEnvioDaLeva({ tipo: item.tipo, ...arquivo }),
			confirmar: id => api.confirmarEnvioDaLeva(id),
		},
		aoConcluir,
		aoErro,
		bloqueado: travado,
	})
	// um envio por vez quando o tipo se repete (os dois contracheques): a lista relida no fim do primeiro troca a chave
	// da vaga do segundo, que desmontaria no meio (review da #303)
	useEffect(() => {
		vez.marcar(item.tipo, id, envio.ocupado)
		// a linha que sai da tela devolve a vez, ou o tipo ficaria travado até sair da 20.1 (review da #303)
		return () => vez.marcar(item.tipo, id, false)
	}, [vez, item.tipo, id, envio.ocupado])
	const daOutraLinha = vez.ocupante(item.tipo) !== undefined && vez.ocupante(item.tipo) !== id
	return (
		<div className="flex flex-col gap-2">
			<Botao
				tamanho="pequeno"
				ocupado={envio.ocupado}
				aria-disabled={daOutraLinha || bloqueado || undefined}
				onClick={() => {
					if (!daOutraLinha && !travado) envio.escolher()
				}}
			>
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
	// o pedido do estado civil (task 106, C-D8): a jornada diz se falta. Sem jornada lida, a lista segue sem o cartão; com a
	// releitura falhando sobre um dado lido, o cartão segue o dado velho, e o aviso da tela diz que não viu a de agora.
	const jornada = useQuery({ queryKey: CHAVES.jornada, queryFn: () => api.obterJornada() })
	const faltaOEstadoCivil =
		jornada.data !== undefined && 'estadoCivil' in jornada.data && jornada.data.estadoCivil === null
	// a rota de reenvio da consulta: a da jornada lida, se for a do envio ou a da identidade; carregando ou em erro, nenhuma
	const rotaDaJornada = jornada.data ? rotaDaTela(jornada.data.telaAtual) : undefined
	const rotaDoReenvio =
		rotaDaJornada === '/pre-aprovacao/documentos' || rotaDaJornada === '/identidade'
			? rotaDaJornada
			: undefined
	// a escolha de agora, ainda sem salvar: o cartão só some quando a jornada diz que o estado civil foi declarado
	const [escolhido, setEscolhido] = useState<EstadoCivil | null>(null)
	const [erroDoEstadoCivil, setErroDoEstadoCivil] = useState<string>()
	const declarar = useMutation({
		mutationFn: (e: EstadoCivil) => api.declararEstadoCivil({ estadoCivil: e }),
	})
	// o sucesso, dito a quem não vê o cartão sumir (região `role="status"` da tela)
	const [anuncio, setAnuncio] = useState<string>()
	/**
	 * Relê o que o estado civil muda: a jornada (tira o cartão), a lista (a certidão do estado declarado, que pode ter sido
	 * o corretor) e a Minha compra. Devolve a jornada relida, ou `undefined` se ela não veio. A leitura que falhar fica
	 * com o dado velho e em erro, e o aviso da tela sai disso, não de um estado guardado aqui (review 3 da D).
	 */
	const reler = async (): Promise<{ estadoCivil?: unknown } | undefined> => {
		void queryClient.invalidateQueries({ queryKey: CHAVES.minhaCompra })
		const [daJornada] = await Promise.allSettled([
			queryClient.fetchQuery({
				queryKey: CHAVES.jornada,
				queryFn: () => api.obterJornada(),
				staleTime: 0,
				retry: false,
			}),
			queryClient.fetchQuery({
				queryKey: CHAVES.meusDocumentos,
				queryFn: () => api.listarMeusDocumentos(),
				staleTime: 0,
				retry: false,
			}),
		])
		return daJornada.status === 'fulfilled' ? daJornada.value : undefined
	}
	const salvarEstadoCivil = useAcaoUnica(async () => {
		setErroDoEstadoCivil(undefined)
		setAnuncio(undefined)
		if (!escolhido) return setErroDoEstadoCivil(TEXTO_DO_ESTADO_CIVIL_NAO_ESCOLHIDO)
		let falha: unknown
		try {
			await declarar.mutateAsync(escolhido)
		} catch (e) {
			// a sessão que caiu já foi à abertura (MutationCache); o 400 recusou sem gravar e tem texto próprio na matriz
			if (e instanceof ErroDaApi && e.codigo === 'SESSAO_INVALIDA') return
			if (e instanceof ErroDaApi && e.status === 400)
				return setErroDoEstadoCivil(TEXTO_DO_ESTADO_CIVIL_NAO_ESCOLHIDO)
			falha = e
		}
		// qualquer outra falha pode ter gravado (rede, 5xx depois do commit) e o 409 diz que outro já declarou: relê antes
		// de deixar a pessoa escolher de novo. Sem erro, a mesma releitura tira o cartão e traz a certidão do declarado.
		const relida = await reler()
		// o PUT gravou: o salvo é dito, venha a releitura ou não (se não vier, o aviso da tela diz que não viu)
		if (falha === undefined) {
			setEscolhido(null)
			return setAnuncio('Estado civil salvo.')
		}
		// a escrita incerta sem a jornada relida: não se sabe se gravou, e o aviso da tela pede para tentar de novo
		if (relida === undefined) return
		const jaDeclarado = relida.estadoCivil
		const foi409 = falha instanceof ErroDaApi && falha.codigo === 'ESTADO_CIVIL_JA_DECLARADO'
		// a escrita incerta só vale como salva se a releitura mostra o valor que a pessoa escolheu: nada de "sem conexão"
		// sobre ela; com outro valor, foi outro quem declarou, e o texto é o do 409
		if (!foi409 && jaDeclarado === escolhido) {
			setEscolhido(null)
			return setAnuncio('Estado civil salvo.')
		}
		if (!foi409 && jaDeclarado)
			return setErroDoEstadoCivil(mensagemDoErro(new ErroDaApi(409, 'ESTADO_CIVIL_JA_DECLARADO')))
		setErroDoEstadoCivil(mensagemDoErro(falha))
	})
	// o 404 só vem da API de antes (negociação cancelada; a nova responde 200 com a consulta): a Minha compra diz o que há (I4)
	const voltarSemNegociacao = () => {
		void queryClient.invalidateQueries({ queryKey: CHAVES.minhaCompra })
		void voltarAMinhaCompra(router)
	}
	const semNegociacao = ehCodigo(lista.error, 'NEGOCIACAO_NAO_ENCONTRADA')
	// uma vez só, também com o efeito dobrado do StrictMode no desenvolvimento (review da #303)
	const voltou = useRef(false)
	// biome-ignore lint/correctness/useExhaustiveDependencies: volta uma vez, quando a lista responde 404
	useEffect(() => {
		if (!semNegociacao || voltou.current) return
		voltou.current = true
		voltarSemNegociacao()
	}, [semNegociacao])
	const [ocupantes, setOcupantes] = useState<Record<string, string>>({})
	const vez = useMemo<VezDoTipo>(
		() => ({
			ocupante: tipo => ocupantes[tipo],
			marcar: (tipo, id, ocupado) =>
				setOcupantes(atual => {
					if (ocupado) return atual[tipo] === id ? atual : { ...atual, [tipo]: id }
					if (atual[tipo] !== id) return atual
					const { [tipo]: _, ...resto } = atual
					return resto
				}),
		}),
		[ocupantes],
	)
	// o "Tentar de novo" do aviso relendo: o aviso fica até a releitura assentar (lib/estadoDaLeitura)
	const [tentandoDeNovo, setTentandoDeNovo] = useState(false)
	// o aviso sai do estado das leituras com dado velho, a lista ou a jornada (o cartão): relidas, ele some sozinho, e a
	// releitura só no ar não o mostra. O envio das linhas parte da lista: no ar ou falhando, ele espera (review 4 da D)
	const daLista = estadoDaLeitura({
		temDado: lista.data !== undefined && !semNegociacao,
		erro: Boolean(lista.error),
		relendo: lista.isFetching,
		tentandoDeNovo,
		pausado: lista.isPaused,
	})
	const daJornada = estadoDaLeitura({
		temDado: jornada.data !== undefined,
		erro: Boolean(jornada.error),
		relendo: jornada.isFetching,
		tentandoDeNovo,
		pausado: jornada.isPaused,
	})
	const listaVelha = daLista === 'semSituacao'
	const jornadaVelha = daJornada === 'semSituacao'
	// o aviso que sai com o "Tentar de novo" focado: o foco vai ao título, não ao body
	useFocoNoTitulo('20.1', listaVelha || jornadaVelha)
	// só sem dado a lista derruba a tela: com dado e a releitura falhando, o dado fica e o aviso diz que a situação pode
	// ter mudado (o "Tentar de novo" do boundary não reergueria a tela; a releitura seguinte limpa o erro)
	if (lista.error && !semNegociacao && !lista.data) throw lista.error
	// sem recarregar a página no app (o WebView do Android), o "Tentar de novo" relê a que falhou (D-18; review 3 da D)
	const semSituacao =
		listaVelha || jornadaVelha ? (
			<SemSituacao
				aoTentarDeNovo={() => {
					setTentandoDeNovo(true)
					void Promise.all([
						listaVelha ? lista.refetch() : undefined,
						jornadaVelha ? jornada.refetch() : undefined,
					]).finally(() => setTentandoDeNovo(false))
				}}
				tentando={lista.isFetching || jornada.isFetching}
			/>
		) : undefined
	// o contato só aparece com a negociação lida: antes dela, "Falar com a DW" prometeria um canal que o dado ainda não
	// disse (I5; review da #303)
	const negociacao = compra.data?.tipo === 'negociacao' ? compra.data.negociacao : null
	const contato = negociacao ? contatoDoCorretor(negociacao.corretor) : null
	return (
		<MeusDocumentos
			itens={semNegociacao ? undefined : lista.data?.itens}
			aoVoltar={() => void voltarAMinhaCompra(router)}
			estadoCivil={
				faltaOEstadoCivil
					? {
							valor: escolhido,
							aoMudar: e => {
								if (salvarEstadoCivil.ocupado) return
								setErroDoEstadoCivil(undefined)
								setEscolhido(e)
							},
							aoSalvar: () => void salvarEstadoCivil.executar(),
							ocupado: salvarEstadoCivil.ocupado,
						}
					: undefined
			}
			erroDoEstadoCivil={erroDoEstadoCivil}
			anuncio={anuncio}
			semSituacao={semSituacao}
			// a consulta da pré-aprovação (sem negociação, C-C3): a chave pode faltar (a API de antes) e vale como falso. O
			// "Reenviar" só com a jornada lida numa tela de reenvio, e vai direto a ela: de `/`, em qualquer outro estado, a
			// guarda levaria ao explorar ou à conta, onde não há envio (revisão da C, P1)
			consulta={
				lista.data?.consulta === true && !semNegociacao
					? { aoReenviar: rotaDoReenvio ? () => void router.navigate({ to: rotaDoReenvio }) : undefined }
					: undefined
			}
			contato={
				contato
					? { rotulo: contato.pelaDw ? 'Falar com a DW' : 'Falar com o corretor', link: contato.link }
					: undefined
			}
			envio={(item, rotulo) => (
				<EnvioDaLinha
					item={item}
					rotulo={rotulo}
					aoConcluir={atualizar}
					vez={vez}
					travado={daLista !== 'livre'}
					bloqueado={listaVelha}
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
	const { api, sessao, queryClient, push } = useContexto()
	const router = useRouter()
	const dados = useQuery({ queryKey: CHAVES.meusDados, queryFn: () => api.obterMeusDados() })
	// a leitura que falha só deixa o botão aparecer: o pedido repetido é idempotente na API
	const pedido = useQuery({
		queryKey: CHAVES.pedidoDeExclusao,
		queryFn: () => api.obterMeuPedidoDeExclusao(),
	})
	const aoAbrirDuda = useAbrirDuda()
	const [confirmando, setConfirmando] = useState(false)
	const [erroDaExclusao, setErroDaExclusao] = useState<string | null>(null)
	const encerrarSessao = async () => {
		await sair({
			removerAparelho: () => push?.remover() ?? Promise.resolve(),
			refresh: () => sessao.refreshParaSair(),
			encerrarNaApi: r => api.encerrarSessao(r),
			apagar: () => sessao.sair(),
		})
		queryClient.clear()
		await router.navigate({ to: '/abertura', replace: true })
	}
	const sairAgora = useAcaoUnica(encerrarSessao)
	// Apple 5.1.1(v): abre o pedido na API e só então encerra a sessão; se o pedido falha, o cliente segue logado e tenta de novo
	const excluirAgora = useAcaoUnica(async () => {
		setErroDaExclusao(null)
		try {
			await api.pedirExclusaoDaConta()
		} catch (falha) {
			setErroDaExclusao(mensagemDoErro(falha))
			return
		}
		await encerrarSessao()
	})
	if (dados.error && !dados.data) throw dados.error
	return (
		<Perfil
			dados={dados.data}
			aoIr={caminho => void irParaAba(router, caminho)}
			aoAbrirDocumentos={() => void abrirDocumentos(router, false)}
			aoAbrirDuda={aoAbrirDuda}
			aoSair={() => void sairAgora.executar()}
			saindo={sairAgora.ocupado}
			exclusao={{
				pedido: pedido.data?.pedido,
				confirmando,
				excluindo: excluirAgora.ocupado,
				erro: erroDaExclusao,
				aoPedir: () => setConfirmando(true),
				aoCancelar: () => {
					setConfirmando(false)
					setErroDaExclusao(null)
				},
				aoConfirmar: () => void excluirAgora.executar(),
			}}
		/>
	)
}
