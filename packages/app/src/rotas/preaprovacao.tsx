import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { type JSX, type ReactNode, useEffect, useRef, useState } from 'react'
import { TelaId } from '../../../api/src/jornada/enums/TelaId'
import { ErroDaApi, mensagemDoErro } from '../api/erros'
import type { EstadoCivil, Jornada, TipoRenda } from '../api/tipos'
import { CHAVES, type Contexto } from '../contexto'
import { useAcaoUnica } from '../lib/acaoUnica'
import { WHATSAPP_DA_DW } from '../lib/contato'
import type { FuncoesDeEnvio } from '../lib/envio'
import { TEXTO_DO_ESTADO_CIVIL_NAO_ESCOLHIDO } from '../lib/estadoCivil'
import { estadoDaLeitura } from '../lib/estadoDaLeitura'
import { voltarAoExplorar } from '../lib/navegacao'
import {
	anteriorDosDocumentos,
	type DocumentoDaRenda,
	linhasDoResumo,
	type PassoDosDocumentos,
	passoDosDocumentos,
	progressoDosDocumentos,
	vagasDaRenda,
} from '../lib/passos'
import { sair } from '../lib/sair'
import { whatsappValido } from '../lib/whatsapp'
import { Comprovante } from '../telas/Comprovante'
import { DadosDeContato } from '../telas/DadosDeContato'
import { DocumentoDevolvido } from '../telas/DocumentoDevolvido'
import { DocumentosDaRenda } from '../telas/DocumentosDaRenda'
import { PreAprovacaoAprovada } from '../telas/PreAprovacaoAprovada'
import { PreAprovacaoEmAnalise } from '../telas/PreAprovacaoEmAnalise'
import { PreAprovacaoIntro } from '../telas/PreAprovacaoIntro'
import { PreAprovacaoRecusada } from '../telas/PreAprovacaoRecusada'
import { ResumoDosDocumentos } from '../telas/ResumoDosDocumentos'
import { TipoDeRenda } from '../telas/TipoDeRenda'
import { useEnvioDeArquivo } from '../ui/EnvioDeArquivo'
import { SemSituacao, useFocoNoTitulo } from '../ui/SemSituacao'
import { Tela } from '../ui/Tela'

/**
 * As rotas da pré-aprovação e da conta (task 29, frente 4, PR F2). A API diz a tela (`telaAtual`); dentro dos
 * documentos, o passo sai dos campos do `GET /jornada` (`passoDosDocumentos`). As celebrações (05G, 05H) são reação
 * local (CLAUDE.md, "Estados de passagem"). O contexto vem do router com o tipo declarado (M13, como em `explorar.tsx`).
 *
 * As ações vão por `useMutation` (a sessão que caiu vai à abertura pelo `MutationCache`, J5) atrás da trava síncrona
 * do `useAcaoUnica` (o segundo toque no mesmo tick não passa). A etapa que já mudou (`TRANSICAO_INVALIDA`: outro
 * aparelho, o Hub) relê a jornada e segue a guarda, como na identidade (J10).
 */
const useContexto = (): Contexto => useRouter().options.context as Contexto

const sessaoCaiu = (e: unknown) => e instanceof ErroDaApi && e.codigo === 'SESSAO_INVALIDA'
/** "Esta tela não é a sua": a etapa mudou, ou falta o contato (a guarda leva a `/contato`). Relê a jornada e segue. */
const etapaMudou = (e: unknown) =>
	e instanceof ErroDaApi && (e.codigo === 'TRANSICAO_INVALIDA' || e.codigo === 'CONTATO_NAO_INFORMADO')

/** O erro de uma ação: a sessão que caiu já foi à abertura; a etapa que mudou segue a guarda; o resto vira texto. */
function useErroDaAcao() {
	const { queryClient } = useContexto()
	const navegar = useNavigate()
	const [erro, setErro] = useState<string>()
	const tratar = async (e: unknown) => {
		if (sessaoCaiu(e)) return
		if (etapaMudou(e)) {
			await queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
			return void navegar({ to: '/', replace: true })
		}
		setErro(mensagemDoErro(e))
	}
	return { erro, setErro, tratar }
}

/** A seta da 05A: os imóveis, como a das telas 04 (ruling da 29-E). Reabrir o app volta à pré-aprovação pela guarda. */
const useVoltarAosImoveis = () => {
	const router = useRouter()
	return () => void voltarAoExplorar(router)
}

/**
 * 05A → 05B, dois passos locais da mesma tela da jornada (`PREAPROVACAO_INTRO`). A seta dos documentos volta direto à
 * 05B (`?passo=renda`): trocar a renda antes da análise a API aceita (`InformarRenda`).
 */
export function RotaDaPreAprovacao(): JSX.Element {
	const { api, queryClient } = useContexto()
	const navegar = useNavigate()
	const voltar = useVoltarAosImoveis()
	const { passo: daUrl } = useSearch({ strict: false }) as { passo?: 'renda' }
	const [passo, setPasso] = useState<'intro' | 'renda'>(daUrl ?? 'intro')
	const [escolhida, setEscolhida] = useState<TipoRenda | null>(null)
	const { erro, setErro, tratar } = useErroDaAcao()
	const jornada = useQuery({ queryKey: CHAVES.jornada, queryFn: () => api.obterJornada() })
	// o que a pessoa tocou por cima do declarado; `null` = vale o da jornada
	const [local, setLocal] = useState<EstadoCivil | null>(null)
	// o tocado que o `PUT` já gravou, sem toque depois: não vai de novo, releia a jornada ou não (review 3 da D)
	const confirmado = useRef<EstadoCivil | null>(null)
	const j = jornada.data
	// a chave só existe na API com a rota nova (D-4): sem ela, a 05B é a de antes
	const comEstadoCivil = j !== undefined && 'estadoCivil' in j
	const estadoCivil = local ?? j?.estadoCivil ?? null
	const renda = useMutation({ mutationFn: (tipo: TipoRenda) => api.informarRenda({ tipo }) })
	const declarar = useMutation({
		mutationFn: (e: EstadoCivil) => api.declararEstadoCivil({ estadoCivil: e }),
	})
	/** A recusa do `PUT`: o 409 relê a jornada e a escolha volta ao declarado; o 400 pede a escolha; o resto é o comum. */
	const recusaDoEstadoCivil = async (e: unknown) => {
		if (e instanceof ErroDaApi && e.codigo === 'ESTADO_CIVIL_JA_DECLARADO') {
			setErro(mensagemDoErro(e))
			await queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
			return setLocal(null)
		}
		if (e instanceof ErroDaApi && e.status === 400) return setErro(TEXTO_DO_ESTADO_CIVIL_NAO_ESCOLHIDO)
		await tratar(e)
	}
	// uma trava só para as duas ações: trocar o estado civil com a renda em voo não passa (C-D7)
	const informar = useAcaoUnica(async (acao: { renda: TipoRenda } | { estadoCivil: EstadoCivil }) => {
		setErro(undefined)
		if ('estadoCivil' in acao) {
			// o toque novo é escolha da pessoa: vai no próximo envio, mesmo que seja o valor já gravado
			confirmado.current = null
			return setLocal(acao.estadoCivil)
		}
		if (comEstadoCivil && !estadoCivil) return setErro(TEXTO_DO_ESTADO_CIVIL_NAO_ESCOLHIDO)
		setEscolhida(acao.renda)
		try {
			// o estado civil vai primeiro, e a renda só com ele certo; os dois são idempotentes, então repetir é seguro.
			// Só vai o que a pessoa escolheu: o declarado em cache, sem toque, é o que o corretor pode ter corrigido (D-10)
			if (comEstadoCivil && local !== null && local !== confirmado.current) {
				try {
					await declarar.mutateAsync(local)
				} catch (e) {
					return await recusaDoEstadoCivil(e)
				}
				// o valor tocado já está gravado: reenviá-lo desfaria a correção de quem declarou depois. Ele fica marcado
				// como confirmado, e a jornada relida passa a valer; se a leitura falhar, o tocado segue na tela sem ir de novo
				confirmado.current = local
				try {
					await queryClient.fetchQuery({
						queryKey: CHAVES.jornada,
						queryFn: () => api.obterJornada(),
						staleTime: 0,
						retry: false,
					})
					confirmado.current = null
					setLocal(null)
				} catch {
					// a leitura que falhou não muda o envio: o tocado fica, marcado como confirmado, e a renda segue
				}
			}
			await renda.mutateAsync(acao.renda)
			await queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
			await navegar({ to: '/pre-aprovacao/documentos', replace: true })
		} catch (e) {
			await tratar(e)
		} finally {
			setEscolhida(null)
		}
	})
	if (jornada.error && !j) throw jornada.error
	if (passo === 'intro') return <PreAprovacaoIntro aoContinuar={() => setPasso('renda')} aoVoltar={voltar} />
	if (!j) return <Tela>{null}</Tela>
	return (
		<TipoDeRenda
			estadoCivil={
				comEstadoCivil
					? {
							valor: estadoCivil,
							aoMudar: e => void informar.executar({ estadoCivil: e }),
							ocupado: informar.ocupado,
						}
					: undefined
			}
			aoEscolher={tipo => void informar.executar({ renda: tipo })}
			aoVoltar={() => {
				setErro(undefined)
				setPasso('intro')
			}}
			ocupado={informar.ocupado ? escolhida : null}
			erro={erro}
		/>
	)
}

/** As funções do envio de um tipo da entrada: as rotas da 29 (`/documentos/onboarding`). */
const funcoesDoTipo = (
	api: Contexto['api'],
	tipo: 'CONTRACHEQUE' | 'EXTRATO_BANCARIO' | 'COMPROVANTE_RESIDENCIA',
): FuncoesDeEnvio => ({
	iniciar: a => api.iniciarDocumento({ ...a, tipo }),
	confirmar: id => api.confirmarDocumento(id),
})

/**
 * `travado`: a jornada está sendo relida ou não pôde ser relida (`lib/estadoDaLeitura`), e a tela segue com o dado que
 * pode estar velho. Nenhum envio novo: a vaga que o dado velho ainda mostra como "Enviar" pode já ter chegado, e a API
 * aceitaria o mesmo arquivo. `semSituacao`: o aviso, só quando a releitura falhou; com ele, a tela também mostra as
 * ações bloqueadas. Com a releitura só no ar, a trava não muda a tela (a de montagem piscaria a cada passo aberto).
 */
type PropsDoPasso = {
	jornada: Jornada
	aoVoltar: () => void
	aoMudar: () => Promise<void>
	travado: boolean
	semSituacao: ReactNode | undefined
}

/**
 * 05C e 05D: uma vaga por documento; a vaga tocada abre a escolha do arquivo. Enviada a última, a tela fica, com o
 * "Continuar" liberado (o desenho), e quem segue é a pessoa.
 */
function PassoDaRenda({
	tipo,
	jornada,
	aoVoltar,
	aoMudar,
	travado,
	semSituacao,
	aoEnviado,
	aoContinuar,
}: PropsDoPasso & { tipo: DocumentoDaRenda; aoEnviado: () => void; aoContinuar: () => void }) {
	const { api } = useContexto()
	const [vaga, setVaga] = useState<number | null>(null)
	const envio = useEnvioDeArquivo({
		funcoes: funcoesDoTipo(api, tipo),
		aoConcluir: aoEnviado,
		aoErro: e => {
			if (etapaMudou(e) || (e instanceof ErroDaApi && e.codigo === 'TIPO_NAO_EXIGIDO')) void aoMudar()
		},
		bloqueado: travado,
	})
	const vagas = vagasDaRenda(tipo, jornada)
	return (
		<DocumentosDaRenda
			tipo={tipo}
			vagas={vagas}
			progresso={progressoDosDocumentos(jornada)}
			enviando={envio.ocupado ? vaga : null}
			erro={envio.erro}
			aoEnviar={i => {
				if (travado) return
				setVaga(i)
				envio.escolher()
			}}
			aoContinuar={() => {
				if (!travado && vagas.every(v => v.enviado)) aoContinuar()
			}}
			aoVoltar={aoVoltar}
			campo={envio.campo}
			semSituacao={semSituacao}
		/>
	)
}

/** 05E: a foto (câmera ou galeria) ou o PDF salvo, cada um com o seu seletor. */
function PassoDoComprovante({ jornada, aoVoltar, aoMudar, travado, semSituacao }: PropsDoPasso) {
	const { api } = useContexto()
	const funcoes = funcoesDoTipo(api, 'COMPROVANTE_RESIDENCIA')
	const opcoes = {
		funcoes,
		aoConcluir: () => void aoMudar(),
		aoErro: (e: unknown) => {
			if (etapaMudou(e) || (e instanceof ErroDaApi && e.codigo === 'TIPO_NAO_EXIGIDO')) void aoMudar()
		},
		bloqueado: travado,
	}
	const foto = useEnvioDeArquivo({ ...opcoes, aceitar: 'image/*' })
	const arquivo = useEnvioDeArquivo({ ...opcoes, aceitar: 'application/pdf' })
	const ocupado = foto.ocupado || arquivo.ocupado
	return (
		<Comprovante
			progresso={progressoDosDocumentos(jornada)}
			ocupado={ocupado}
			erro={foto.erro ?? arquivo.erro}
			aoEnviarFoto={() => {
				if (!ocupado && !travado) foto.escolher()
			}}
			aoEnviarArquivo={() => {
				if (!ocupado && !travado) arquivo.escolher()
			}}
			aoVoltar={aoVoltar}
			semSituacao={semSituacao}
			campos={
				<>
					{foto.campo}
					{arquivo.campo}
				</>
			}
		/>
	)
}

/** 05F: o "Mandar para a análise". Repetido (toque duplo, recarga), a API devolve o estado sem erro (Review Focus 5). */
function PassoDoResumo({ jornada, aoVoltar, aoMudar, aoEnviada }: PropsDoPasso & { aoEnviada: () => void }) {
	const { api } = useContexto()
	const { erro, setErro, tratar } = useErroDaAcao()
	const analise = useMutation({ mutationFn: () => api.enviarParaAnalise() })
	const mandar = useAcaoUnica(async () => {
		setErro(undefined)
		try {
			await analise.mutateAsync()
		} catch (e) {
			// faltou algo (o Hub devolveu no meio): relida, a jornada mostra o passo que falta
			if (e instanceof ErroDaApi && e.codigo === 'DOCUMENTOS_INCOMPLETOS') return void (await aoMudar())
			return void (await tratar(e))
		}
		aoEnviada()
		void aoMudar()
	})
	return (
		<ResumoDosDocumentos
			linhas={linhasDoResumo(jornada)}
			progresso={progressoDosDocumentos(jornada)}
			ocupado={mandar.ocupado}
			erro={erro}
			aoMandar={() => void mandar.executar()}
			aoVoltar={aoVoltar}
		/>
	)
}

/**
 * Os documentos da pré-aprovação: a 05I (os devolvidos), a 05C ou a 05D (a renda), a 05E e a 05F, pelo passo que a
 * jornada diz; a 05G é a reação local ao envio. A pessoa pode ver um passo já feito (a seta, ou a renda que acabou de
 * completar, que espera o "Continuar"): `vendo` segura esse passo até ela seguir.
 */
export function RotaDosDocumentos(): JSX.Element {
	const { api, queryClient } = useContexto()
	const navegar = useNavigate()
	const jornada = useQuery({ queryKey: CHAVES.jornada, queryFn: () => api.obterJornada() })
	const [vendo, setVendo] = useState<DocumentoDaRenda | null>(null)
	const [enviada, setEnviada] = useState(false)
	// "Reenviar" na 05I: segue para o passo do envio, sem a lista de devolvidos na frente
	const [reenviando, setReenviando] = useState(false)
	// o "Tentar de novo" do aviso relendo: o aviso fica até a releitura assentar (lib/estadoDaLeitura)
	const [tentandoDeNovo, setTentandoDeNovo] = useState(false)
	const j = jornada.data
	const atual = j ? passoDosDocumentos(reenviando ? { ...j, devolvidos: [] } : j) : undefined
	const passo = vendo ?? atual
	// o envio parte do dado em cache: com a releitura no ar ele espera, e com ela falhando vem o aviso (review 4 da D)
	const estado = estadoDaLeitura({
		temDado: j !== undefined,
		erro: Boolean(jornada.error),
		relendo: jornada.isFetching,
		tentandoDeNovo,
		pausado: jornada.isPaused,
	})
	// o "Tentar de novo" que acha a jornada noutro passo desmonta o passo inteiro: o foco vai ao título do novo
	useFocoNoTitulo(enviada ? 'enviada' : (passo ?? ''), estado === 'semSituacao')
	if (jornada.error && !j) throw jornada.error
	if (enviada)
		return <PreAprovacaoEmAnalise aoVerImoveis={() => void navegar({ to: '/explorar', replace: true })} />
	if (!j || !passo) return <Tela>{null}</Tela>
	const reler = () => queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
	const voltarDe = (de: Exclude<PassoDosDocumentos, 'devolvidos'>) => () => {
		const anterior = anteriorDosDocumentos(de, j)
		if (anterior === 'renda')
			return void navegar({ to: '/pre-aprovacao', search: { passo: 'renda' }, replace: true })
		setVendo(anterior)
	}
	const semSituacao =
		estado === 'semSituacao' ? (
			<SemSituacao
				aoTentarDeNovo={() => {
					setTentandoDeNovo(true)
					void jornada.refetch().finally(() => setTentandoDeNovo(false))
				}}
				tentando={jornada.isFetching}
			/>
		) : undefined
	const comum = { jornada: j, aoMudar: reler, travado: estado !== 'livre', semSituacao }
	switch (passo) {
		case 'devolvidos':
			return (
				<DocumentoDevolvido
					devolvidos={j.devolvidos ?? []}
					urlDoWhatsapp={WHATSAPP_DA_DW}
					aoReenviar={() => setReenviando(true)}
				/>
			)
		case 'CONTRACHEQUE':
		case 'EXTRATO_BANCARIO':
			return (
				<PassoDaRenda
					// cada tipo com o seu envio: trocar de tela não leva o erro nem a vaga de uma para a outra
					key={passo}
					tipo={passo}
					{...comum}
					aoVoltar={voltarDe(passo)}
					aoEnviado={() => {
						// a vaga enviada segura a tela: com a renda completa, a pessoa segue pelo "Continuar"
						setVendo(passo)
						void reler()
					}}
					aoContinuar={() => setVendo(null)}
				/>
			)
		case 'comprovante':
			return <PassoDoComprovante {...comum} aoVoltar={voltarDe('comprovante')} />
		case 'resumo':
			return <PassoDoResumo {...comum} aoVoltar={voltarDe('resumo')} aoEnviada={() => setEnviada(true)} />
	}
}

/**
 * `/conta`: a 05H (a pré-aprovação saiu; a API diz `CONTA_LIBERADA`). O "Ver apartamentos" cria a conta sem corpo (o
 * nome e o WhatsApp já estão no cadastro, task 119) e vai à guarda, que leva ao explorar. Repetido em `CONTA_CRIADA`, a
 * API devolve o estado sem erro.
 */
export function RotaDaConta(): JSX.Element {
	const { api, queryClient } = useContexto()
	const navegar = useNavigate()
	const { erro, setErro, tratar } = useErroDaAcao()
	const conta = useMutation({ mutationFn: () => api.criarConta() })
	const criar = useAcaoUnica(async () => {
		setErro(undefined)
		try {
			await conta.mutateAsync()
		} catch (e) {
			return void (await tratar(e))
		}
		await queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
		await navegar({ to: '/', replace: true })
	})
	return <PreAprovacaoAprovada aoVer={() => void criar.executar()} ocupado={criar.ocupado} erro={erro} />
}

/**
 * `/contato`: o nome e o WhatsApp, em qualquer estado da jornada (task 119, D-2). Vem preenchida pelo `GET /cliente`
 * (a leitura que falha deixa a tela vazia, sem derrubá-la); vale o que a pessoa digitou, salvo no campo que o cadastro já tem (esse mostra e manda o do cadastro).
 * O sucesso relê a jornada e a guarda segue a `telaAtual`. O "Sair" é o do Perfil (`lib/sair.ts`).
 */
export function RotaDoContato(): JSX.Element {
	const { api, sessao, queryClient, push } = useContexto()
	const router = useRouter()
	const navegar = useNavigate()
	const dados = useQuery({ queryKey: CHAVES.meusDados, queryFn: () => api.obterMeusDados() })
	const [nomeDigitado, setNome] = useState<string>()
	const [whatsappDigitado, setWhatsapp] = useState<string>()
	// a API só preenche o que falta e ignora o campo presente: o que o cadastro já tem não se edita aqui
	const nomeTravado = !!dados.data?.nome?.trim()
	const whatsappTravado = !!dados.data?.telefone?.trim()
	const nome = nomeTravado ? (dados.data?.nome ?? '') : (nomeDigitado ?? dados.data?.nome ?? '')
	const whatsapp = whatsappTravado
		? (dados.data?.telefone ?? '')
		: (whatsappDigitado ?? dados.data?.telefone ?? '')
	const { erro, setErro, tratar } = useErroDaAcao()
	const contato = useMutation({
		mutationFn: (p: { nome: string; whatsapp: string }) => api.informarContatoDaJornada(p),
	})
	// o passo só preenche o que falta: com a jornada lida e outra tela, a guarda leva a ela (`/contato` aberto à mão)
	const jornada = useQuery({ queryKey: CHAVES.jornada, queryFn: () => api.obterJornada() })
	const jaTemContato = !!jornada.data && jornada.data.telaAtual !== TelaId.DADOS_DE_CONTATO
	useEffect(() => {
		if (jaTemContato) void navegar({ to: '/', replace: true })
	}, [jaTemContato, navegar])
	const podeContinuar =
		(nomeTravado || nome.trim().length >= 2) && (whatsappTravado || whatsappValido(whatsapp))
	// uma ação por vez: com o "Sair" no ar, o "Continuar" não manda o POST, e o contrário (#285)
	const continuar = useAcaoUnica(async () => {
		if (!podeContinuar || sairAgora.ocupado) return
		setErro(undefined)
		try {
			await contato.mutateAsync({ nome: nome.trim(), whatsapp: whatsapp.replace(/\D/g, '') })
		} catch (e) {
			return void (await tratar(e))
		}
		await Promise.all([
			queryClient.invalidateQueries({ queryKey: CHAVES.jornada }),
			queryClient.invalidateQueries({ queryKey: CHAVES.meusDados }),
		])
		await navegar({ to: '/', replace: true })
	})
	const sairAgora = useAcaoUnica(async () => {
		if (continuar.ocupado) return
		await sair({
			removerAparelho: () => push?.remover() ?? Promise.resolve(),
			refresh: () => sessao.refreshParaSair(),
			encerrarNaApi: r => api.encerrarSessao(r),
			apagar: () => sessao.sair(),
		})
		queryClient.clear()
		await router.navigate({ to: '/abertura', replace: true })
	})
	return (
		<DadosDeContato
			nome={nome}
			whatsapp={whatsapp}
			aoMudarNome={n => {
				setNome(n)
				setErro(undefined)
			}}
			aoMudarWhatsapp={w => {
				setWhatsapp(w)
				setErro(undefined)
			}}
			nomeTravado={nomeTravado}
			whatsappTravado={whatsappTravado}
			podeContinuar={podeContinuar}
			aoContinuar={() => void continuar.executar()}
			ocupado={continuar.ocupado}
			erro={erro}
			aoSair={() => void sairAgora.executar()}
			saindo={sairAgora.ocupado}
		/>
	)
}

/** 05J, aberta pelo "Ver detalhes" da faixa do explorar: "Ver os imóveis" desfaz até ele. */
export function RotaDaRecusa(): JSX.Element {
	const voltar = useVoltarAosImoveis()
	return <PreAprovacaoRecusada aoVerImoveis={voltar} />
}
