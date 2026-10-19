import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate, useRouter } from '@tanstack/react-router'
import { type JSX, useEffect, useRef, useState } from 'react'
import { CHAVES, type Contexto } from '../contexto'
import { type ResultadoDoCredito, resultadoDoCredito } from '../lib/resultado'
import { pedeAvisoDeIdentidade } from '../lib/telas'
import { Analisando } from '../telas/Analisando'
import { Explorar } from '../telas/Explorar'
import { ResultadoPodeContinuar } from '../telas/ResultadoPodeContinuar'
import { ResultadoPrecisaAvaliar } from '../telas/ResultadoPrecisaAvaliar'

/**
 * As rotas da análise e do explorar ligam as telas puras à API. O contexto vem do router com o tipo declarado, e as
 * rotas anotam o retorno: este arquivo é importado pela árvore, e a inferência daria um tipo circular (M13).
 *
 * Erro de leitura ou do crédito sobe para a tela de erro da rota (`ErroDaRota`), que escolhe a ação pelo código:
 * tentar de novo, entrar de novo ou ver outros imóveis. A sessão que acaba vai para a abertura pelo `QueryClient`.
 * O erro sobe por `throw` no render, e não pelo `throwOnError` do Query: com ele, a leitura que falhou não repete ao
 * remontar (sem um `QueryErrorResetBoundary`), e o "Tentar de novo" daria o mesmo erro sem ir à API.
 */
const useContexto = (): Contexto => useRouter().options.context as Contexto

/** A 05 fica pelo menos isto na tela: menos que isso pisca e parece erro. */
const TEMPO_MINIMO_NA_ANALISE = 2000
const esperar = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms))

export function RotaDaAnalise(): JSX.Element {
	const { api, queryClient } = useContexto()
	const navegar = useNavigate()
	const [resultado, setResultado] = useState<ResultadoDoCredito | null>(null)
	const credito = useMutation({
		mutationFn: async () => {
			const [r] = await Promise.all([api.avaliarCredito(), esperar(TEMPO_MINIMO_NA_ANALISE)])
			return r
		},
		onSuccess: r => {
			void queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
			const proximo = resultadoDoCredito(r.estado)
			if (proximo === 'seguir') void navegar({ to: '/', replace: true })
			else setResultado(proximo)
		},
	})
	// Um pedido por montagem: o ref sobrevive à segunda passada do `StrictMode`, e o `isIdle` não (M8). O "Tentar de
	// novo" da tela de erro remonta a rota, e aí o crédito vai de novo.
	const pediu = useRef(false)
	const { mutate } = credito
	useEffect(() => {
		if (pediu.current) return
		pediu.current = true
		mutate()
	}, [mutate])

	if (credito.error) throw credito.error
	const verApartamentos = () => void navegar({ to: '/explorar' })
	if (resultado === 'pode-continuar') return <ResultadoPodeContinuar aoVer={verApartamentos} />
	if (resultado === 'precisa-avaliar') return <ResultadoPrecisaAvaliar aoVer={verApartamentos} />
	return <Analisando />
}

export function RotaDoExplorar(): JSX.Element {
	const { api } = useContexto()
	const navegar = useNavigate()
	// a busca fica na tela, sem ir à URL nesta frente
	const [busca, setBusca] = useState('')
	const vitrine = useQuery({ queryKey: CHAVES.vitrine, queryFn: () => api.vitrine() })
	const jornada = useQuery({ queryKey: CHAVES.jornada, queryFn: () => api.obterJornada() })
	if (vitrine.error) throw vitrine.error
	if (jornada.error) throw jornada.error
	return (
		<Explorar
			itens={vitrine.data ? (vitrine.data.empreendimentos ?? []) : undefined}
			busca={busca}
			aoBuscar={setBusca}
			avisoDeIdentidade={jornada.data ? pedeAvisoDeIdentidade(jornada.data.telaAtual) : false}
			aoAbrir={id => void navegar({ to: '/imoveis/$id', params: { id } })}
		/>
	)
}
