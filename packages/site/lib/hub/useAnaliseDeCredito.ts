'use client'

import { useCallback, useState } from 'react'
import {
	avisoDaAnalise,
	conferirAnaliseDeCredito,
	enviarAnaliseDeCredito,
	mensagemDoErroDaAnalise,
	problemaDoPrint,
	type ResultadoDoCredito,
	TERMINAIS_DA_ANALISE,
} from './analiseDeCredito'
import { ErroDaApi } from './api'
import { useAcao } from './useAcao'

const mensagemDoGerente = (erro: unknown) => mensagemDoErroDaAnalise(erro, true)

/**
 * O "Registrar análise de crédito" da C02 (correspondente) e do painel do financiamento da D05
 * (Gerente), task 65: abre o diálogo, manda `POST /processos-caixa/:id/analise-de-credito` e fecha só
 * com a tela já relida, como o "Adicionar etapa" (`useAdicionarEtapa`). Com print (task 96), ele sobe
 * antes (`enviarAnaliseDeCredito`).
 *
 * - A trava é a do `useAcao`: o segundo clique no mesmo tick não manda outra análise.
 * - Um erro que se resolve tentando de novo fica no diálogo. O terminal (a análise já registrada por
 *   outra pessoa, a negociação encerrada, o processo que saiu do alcance) relê a tela e fecha o
 *   diálogo; o erro fica sobre a tela (`erroForaDoDialogo`).
 * - Gravada, uma falha da releitura não vira "Tente de novo": a análise já está no processo.
 */
export function useAnaliseDeCredito(
	processoId: string | null,
	recarregar: () => Promise<unknown>,
	/** O Gerente (D05): o processo sumido tem texto neutro, e não "não está mais com você". */
	doGerente = false,
	/** O limite da G05, quando a leitura traz: o print acima dele nem sobe. Sem ele, quem recusa é a API. */
	limiteDeArquivoMb?: number,
) {
	const acao = useAcao(doGerente ? mensagemDoGerente : mensagemDoErroDaAnalise)
	const [aberto, setAberto] = useState(false)
	const [resultado, setResultado] = useState<ResultadoDoCredito | ''>('')
	const [condicao, setCondicao] = useState('')
	/** O print e a descrição (task 96), opcionais e em qualquer resultado. */
	const [descricao, setDescricao] = useState('')
	const [print, setPrint] = useState<File | null>(null)

	const abrir = useCallback(() => {
		acao.limparErro()
		setResultado('')
		setCondicao('')
		setDescricao('')
		setPrint(null)
		setAberto(true)
	}, [acao.limparErro])

	const fechar = useCallback(() => {
		acao.limparErro()
		setAberto(false)
	}, [acao.limparErro])

	/** O aviso verde quando gravou; `null` quando não. */
	async function salvar(): Promise<string | null> {
		const conferido = conferirAnaliseDeCredito(resultado, condicao, descricao)
		if (!processoId || 'erro' in conferido) return null
		let terminal = false
		const gravou = await acao.executar('analise', async () => {
			try {
				// o print errado nem sobe: o erro é o mesmo que a API daria, e o diálogo fica aberto
				const problema = print ? problemaDoPrint(print, limiteDeArquivoMb ?? Number.POSITIVE_INFINITY) : null
				if (problema) throw new ErroDaApi(422, problema)
				await enviarAnaliseDeCredito(processoId, conferido.corpo, print)
			} catch (e) {
				terminal = e instanceof ErroDaApi && Boolean(e.codigo && TERMINAIS_DA_ANALISE.has(e.codigo))
				if (terminal) await recarregar().catch(() => undefined)
				throw e
			}
			await recarregar().catch(() => undefined)
		})
		if (gravou || terminal) setAberto(false)
		return gravou ? avisoDaAnalise(conferido.corpo.resultado) : null
	}

	return {
		aberto,
		resultado,
		condicao,
		salvando: acao.ocupada === 'analise',
		/** O erro enquanto o diálogo está aberto. */
		erro: aberto ? acao.erro : undefined,
		/** O erro terminal, depois de o diálogo fechar. */
		erroForaDoDialogo: aberto ? undefined : acao.erro,
		abrir,
		fechar,
		escolher: (novo: ResultadoDoCredito | '') => {
			acao.limparErro()
			setResultado(novo)
		},
		mudarCondicao: (novo: string) => {
			acao.limparErro()
			setCondicao(novo)
		},
		descricao,
		print,
		mudarDescricao: (novo: string) => {
			acao.limparErro()
			setDescricao(novo)
		},
		escolherPrint: (arquivo: File | null) => {
			acao.limparErro()
			setPrint(arquivo)
		},
		salvar,
	}
}
