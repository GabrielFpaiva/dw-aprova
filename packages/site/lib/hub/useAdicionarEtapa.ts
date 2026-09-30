'use client'

import { useCallback, useState } from 'react'
import { mensagemDoErroDaAnotacao } from './anotacao'
import { chamarApi, ErroDaApi } from './api'
import { useAcao } from './useAcao'

/** Os erros que nenhuma nova tentativa resolve: a negociação acabou ou sumiu. O diálogo fecha. */
const TERMINAIS = new Set(['NEGOCIACAO_ENCERRADA', 'NEGOCIACAO_NAO_ENCONTRADA'])

/** O aviso verde depois de anotar. */
export const ETAPA_ADICIONADA = 'Etapa adicionada à linha do tempo.'

/**
 * O "Adicionar etapa" da B08 e da C02 (task 67): abre o diálogo, manda `POST /negociacoes/:id/anotacoes`
 * e fecha só com a linha do tempo já relida (a releitura é a da escrita, como nos outros diálogos).
 *
 * - A trava é a do `useAcao`: o segundo clique no mesmo tick não manda outra anotação.
 * - Um erro que se resolve tentando de novo fica no diálogo. O terminal (negociação encerrada ou que
 *   sumiu) relê a tela e fecha o diálogo; o erro fica sobre a tela (`erroForaDoDialogo`).
 * - Quem usa só mostra o diálogo enquanto a leitura ainda oferece anotar: se ela deixou de oferecer,
 *   o diálogo some com a ação.
 */
export function useAdicionarEtapa(negociacaoId: string | null, recarregar: () => Promise<unknown>) {
	const acao = useAcao(mensagemDoErroDaAnotacao)
	const [aberto, setAberto] = useState(false)
	const [texto, setTexto] = useState('')

	const abrir = useCallback(() => {
		acao.limparErro()
		setTexto('')
		setAberto(true)
	}, [acao.limparErro])

	const fechar = useCallback(() => {
		acao.limparErro()
		setAberto(false)
	}, [acao.limparErro])

	/** `true` quando gravou: quem chama mostra o aviso. */
	async function salvar(normalizado: string): Promise<boolean> {
		if (!negociacaoId) return false
		let terminal = false
		const gravou = await acao.executar('anotar', async () => {
			try {
				await chamarApi(`/negociacoes/${negociacaoId}/anotacoes`, {
					metodo: 'POST',
					corpo: { texto: normalizado },
				})
			} catch (e) {
				terminal = e instanceof ErroDaApi && Boolean(e.codigo && TERMINAIS.has(e.codigo))
				if (terminal) await recarregar().catch(() => undefined)
				throw e
			}
			// gravada: uma falha da releitura não vira "Tente de novo", que duplicaria a anotação
			await recarregar().catch(() => undefined)
		})
		if (gravou || terminal) setAberto(false)
		return gravou
	}

	return {
		aberto,
		texto,
		salvando: acao.ocupada === 'anotar',
		/** O erro enquanto o diálogo está aberto. */
		erro: aberto ? acao.erro : undefined,
		/** O erro terminal, depois de o diálogo fechar. */
		erroForaDoDialogo: aberto ? undefined : acao.erro,
		abrir,
		fechar,
		mudarTexto: (novo: string) => {
			acao.limparErro()
			setTexto(novo)
		},
		salvar,
	}
}
