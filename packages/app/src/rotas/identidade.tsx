import { useMutation } from '@tanstack/react-query'
import { type HistoryState, useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { type JSX, useCallback, useEffect, useRef, useState } from 'react'
import { ErroDaApi, mensagemDoErro } from '../api/erros'
import type { CorpoDaIdentidade, SituacaoDaIdentidade } from '../api/tipos'
import { CHAVES, type Contexto } from '../contexto'
import { CAMERA_NEGADA, decidirDocumento, decidirRosto, notas } from '../identidade/conferencia'
import { type ConferidorDeRosto, carregarHuman, type FotoDoDocumento as Foto } from '../identidade/human'
import { useAcaoUnica } from '../lib/acaoUnica'
import { WHATSAPP_DA_DW } from '../lib/contato'
import { voltarAoExplorar } from '../lib/navegacao'
import { ConfiraAFoto } from '../telas/ConfiraAFoto'
import { FotoDoDocumento } from '../telas/FotoDoDocumento'
import { Identidade } from '../telas/Identidade'
import { IdentidadeConfirmada } from '../telas/IdentidadeConfirmada'
import { IdentidadeNaoConfirmada, type MotivoDaRecusa } from '../telas/IdentidadeNaoConfirmada'
import { type EstadoDaSelfie, Selfie } from '../telas/Selfie'

declare module '@tanstack/react-router' {
	interface HistoryState {
		/** O aceite do rosto da 04A: sem ele, a captura volta à 04A (o link direto não pula o consentimento, R6). */
		aceiteDoRosto?: boolean
	}
}

/**
 * As rotas da identidade no celular (task 29, frente 4; spec de 17/11): 04A, a captura (04B → 04C → verso → 04D), a
 * confirmada (04G, reação local) e a 04H. O contexto vem do router com o tipo declarado, e as rotas anotam o retorno
 * (M13, como em `explorar.tsx`).
 *
 * A sessão que cai vai à abertura com o aviso pelos caches do `QueryClient` (J5: o envio é um `useMutation`): aqui ela
 * não vira erro na tela. As trocas de rota levam o `atras` da entrada (`replace`): a seta segue desfazendo até o
 * explorar.
 */
const useContexto = (): Contexto => useRouter().options.context as Contexto

const MOTIVO: Record<Exclude<SituacaoDaIdentidade, 'CONFIRMADO'>, MotivoDaRecusa> = {
	ROSTO_NAO_CONFIRMADO: 'rosto',
	DOCUMENTO_NAO_CONFIRMADO: 'documento',
}

const NAO_CARREGOU = 'Não carregou. Confira a internet e tente de novo.'

const sessaoCaiu = (e: unknown) => e instanceof ErroDaApi && e.codigo === 'SESSAO_INVALIDA'

/**
 * A seta das telas 04: os imóveis. Aberta pela faixa do explorar, desfaz até ele; aberta pela guarda, troca a tela
 * pelo explorar (`voltarAoExplorar`). A faixa "Confirme sua identidade" traz a pessoa de volta.
 */
const useVoltarAosImoveis = () => {
	const router = useRouter()
	return () => void voltarAoExplorar(router)
}

/** As trocas de tela dentro da identidade levam o `atras` da entrada: a seta segue desfazendo até o explorar. */
const mesmoAtras = (s: HistoryState) => s

/** 04A: o aceite do rosto. "Começar" só anda com ele, e a captura começa sem pedir nada à API. */
export function RotaDaIdentidade(): JSX.Element {
	const navegar = useNavigate()
	const voltar = useVoltarAosImoveis()
	const [aceito, setAceito] = useState(false)
	return (
		<Identidade
			aceito={aceito}
			aoAceitar={setAceito}
			aoComecar={() => {
				if (aceito)
					void navegar({
						to: '/identidade/captura',
						replace: true,
						state: s => ({ ...s, aceiteDoRosto: true }),
					})
			}}
			aoVoltar={voltar}
		/>
	)
}

type Etapa = 'frente' | 'confira' | 'verso' | 'selfie' | 'confirmada'

/**
 * A captura: frente, 04C, verso e selfie, que decide no aparelho (D-2). Só o resultado, as notas e as fotos do
 * documento vão a `POST /identidade`; a selfie fica aqui. A tela que sai para a medição: o resultado tardio não vai à API (J3).
 */
export function RotaDaCaptura(): JSX.Element {
	const { api, queryClient, conferidor: carregar = carregarHuman } = useContexto()
	const router = useRouter()
	// lido na montagem: o location muda antes de a rota desmontar, e o aceite sumiria no meio da saída
	const [aceito] = useState(() => router.state.location.state.aceiteDoRosto === true)
	const navegar = useNavigate()
	const voltar = useVoltarAosImoveis()
	const [etapa, setEtapa] = useState<Etapa>('frente')
	const [frente, setFrente] = useState<Foto>()
	const [verso, setVerso] = useState<Foto>()
	const [erro, setErro] = useState<string>()
	const [selfie, setSelfie] = useState<EstadoDaSelfie>('pronta')
	const [escuro, setEscuro] = useState(false)
	// o resultado que não chegou à API (rede, storage): "Tentar de novo" o reenvia sem medir outra vez
	const [pendente, setPendente] = useState<CorpoDaIdentidade>()
	const registrar = useMutation({ mutationFn: (corpo: CorpoDaIdentidade) => api.registrarIdentidade(corpo) })
	const video = useRef<HTMLVideoElement>(null)
	// falsa quando a tela sai (desmonta ou a seta): o que chega depois não vai à API nem leva a lugar nenhum (J3)
	const ativa = useRef(true)
	const medicaoEmCurso = useRef<AbortController | null>(null)
	useEffect(() => {
		ativa.current = true
		return () => {
			ativa.current = false
		}
	}, [])
	// para no toque, antes da navegação: a rota segue montada durante a troca de tela
	const sair = () => {
		ativa.current = false
		medicaoEmCurso.current?.abort()
		voltar()
	}
	// a Human carrega uma vez por tela; a que falhou (sem rede) tenta de novo na próxima ação
	const pronto = useRef<Promise<ConferidorDeRosto> | null>(null)
	const conferidor = useCallback(() => {
		pronto.current ??= carregar().catch(e => {
			pronto.current = null
			throw e
		})
		return pronto.current
	}, [carregar])
	useEffect(() => {
		if (aceito) void conferidor().catch(() => {})
		else void navegar({ to: '/identidade', replace: true, state: mesmoAtras })
	}, [aceito, conferidor, navegar])

	const lerFoto = useAcaoUnica(async (arquivo: File) => {
		setErro(undefined)
		const c = await conferidor().catch(() => null)
		if (!ativa.current) return
		if (!c) return setErro(NAO_CARREGOU)
		const foto = await c.lerDocumento(arquivo).catch(() => null)
		if (!ativa.current) return
		if (!foto) return setErro('Essa foto não abriu. Tire outra.')
		if (etapa === 'frente') {
			setFrente(foto)
			setEtapa('confira')
		} else {
			setVerso(foto)
			setEtapa('selfie')
		}
	})

	const enviar = async (corpo: CorpoDaIdentidade) => {
		setSelfie('enviando')
		setPendente(undefined)
		setErro(undefined)
		try {
			const { situacao } = await registrar.mutateAsync(corpo)
			if (!ativa.current) return
			void queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
			if (situacao === 'CONFIRMADO') return setEtapa('confirmada')
			await navegar({
				to: '/identidade/nao-confirmada',
				search: { motivo: MOTIVO[situacao] },
				replace: true,
				state: mesmoAtras,
			})
		} catch (e) {
			if (!ativa.current || sessaoCaiu(e)) return
			// a etapa que já mudou (outro aparelho, a identidade desligada no meio): relê a jornada e segue a guarda (J10)
			if (
				e instanceof ErroDaApi &&
				(e.codigo === 'TRANSICAO_INVALIDA' || e.codigo === 'PROVA_DE_VIDA_NAO_CONFIGURADA')
			) {
				await queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
				return void navegar({ to: '/', replace: true })
			}
			setSelfie('pronta')
			// o app instalado com a versão de termos de antes (plano P17): só a atualização resolve
			if (e instanceof ErroDaApi && e.codigo === 'TERMOS_DESATUALIZADOS')
				return setErro('Os termos mudaram. Atualize o aplicativo para continuar.')
			setPendente(corpo)
			setErro(mensagemDoErro(e))
		}
	}
	// a medição liga quando a 04D passa a `medindo` (o vídeo já está na tela) e para quando ela sai
	// biome-ignore lint/correctness/useExhaustiveDependencies: `enviar` muda a cada render; a medição recomeça só pela etapa e pelo estado
	useEffect(() => {
		if (etapa !== 'selfie' || selfie !== 'medindo' || !frente || !verso) return
		const medicao = new AbortController()
		medicaoEmCurso.current = medicao
		void (async () => {
			const c = await conferidor().catch(() => null)
			if (medicao.signal.aborted) return
			if (!c || !video.current) return setSelfie('nao-carregou')
			try {
				const s = await c.acompanharSelfie(video.current, medicao.signal, q => setEscuro(q.escuro))
				if (medicao.signal.aborted) return
				const similaridade = s.vetor && frente.vetor ? c.similaridade(frente.vetor, s.vetor) : 0
				const medidas = { similaridade, antispoof: s.antispoof, liveness: s.liveness }
				void enviar({
					resultado: decidirRosto({ piscou: s.piscou, ...medidas }),
					scores: notas(medidas),
					frente: frente.base64,
					verso: verso.base64,
				})
			} catch (e) {
				if (medicao.signal.aborted) return
				setSelfie((e as Error | undefined)?.name === CAMERA_NEGADA ? 'camera-negada' : 'nao-carregou')
			}
		})()
		return () => medicao.abort()
	}, [etapa, selfie, frente, verso, conferidor])
	if (!aceito)
		return <Identidade aceito={false} aoAceitar={() => {}} aoComecar={() => {}} aoVoltar={voltar} />
	if (etapa === 'confirmada')
		return <IdentidadeConfirmada aoContinuar={() => void navegar({ to: '/', replace: true })} />
	if (etapa === 'confira')
		return (
			<ConfiraAFoto
				rostoEncontrado={decidirDocumento(frente?.rostos ?? 0) === 'OK'}
				previa={frente?.previa}
				aoContinuar={() => setEtapa('verso')}
				aoRefazer={() => setEtapa('frente')}
				aoVoltar={sair}
			/>
		)
	if (etapa === 'selfie')
		return (
			<Selfie
				estado={selfie}
				escuro={escuro}
				video={video}
				erro={erro}
				aoComecar={() => {
					if (selfie === 'medindo' || selfie === 'enviando') return
					if (pendente) return void enviar(pendente)
					setErro(undefined)
					setEscuro(false)
					setSelfie('medindo')
				}}
				aoVoltar={sair}
			/>
		)
	return (
		<FotoDoDocumento
			lado={etapa}
			conferindo={lerFoto.ocupado}
			erro={erro}
			aoEscolher={arquivo => void lerFoto.executar(arquivo)}
			aoVoltar={sair}
		/>
	)
}

/**
 * 04H, pelo motivo da URL. A jornada em `FACE_FALHOU` chega pela guarda sem motivo (depois de recarregar, ou ao
 * reabrir o app): sem a sessão da Didit para perguntar, é o texto do rosto, o mais comum.
 */
export function RotaDaIdentidadeNaoConfirmada(): JSX.Element {
	const navegar = useNavigate()
	const voltar = useVoltarAosImoveis()
	const { motivo = 'rosto' } = useSearch({ strict: false }) as { motivo?: MotivoDaRecusa }
	return (
		<IdentidadeNaoConfirmada
			motivo={motivo}
			urlDoWhatsapp={WHATSAPP_DA_DW}
			aoTentarDeNovo={() => void navegar({ to: '/identidade', replace: true, state: mesmoAtras })}
			aoVoltar={voltar}
		/>
	)
}
