'use client'

import { type ReactNode, useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { navegar } from '@/lib/hub/navegacao'
import {
	clientesParaNegociar,
	destinoDaNovaNegociacao,
	type InteresseParaEscolher,
} from '@/lib/hub/negociacaoPeloEstoque'
import { DialogoNegociacaoPeloEstoque } from '../NegociacaoPeloEstoque'

/** O pedaço de `GET /hub/corretor/interesses` (InteressesDoCorretorOutputSchema) que o diálogo usa. */
interface InteressesLidos {
	interesses: InteresseParaEscolher[]
}

/** O "Iniciar negociação" da B10: `abrir` vai no verde da navbar e `dialogo` fica na árvore da tela. */
export function useNegociacaoPeloEstoque(): { abrir: () => void; dialogo: ReactNode } {
	const [aberto, setAberto] = useState(false)
	return {
		abrir: () => setAberto(true),
		dialogo: aberto ? <NegociacaoPeloEstoqueConectada aoFechar={() => setAberto(false)} /> : null,
	}
}

/**
 * Lê os interesses vivos da carteira (a leitura da B05, a mesma chave): os clientes com unidade
 * escolhida são os que a B07 consegue abrir (`clientesParaNegociar`).
 */
function NegociacaoPeloEstoqueConectada({ aoFechar }: { aoFechar: () => void }) {
	const leitura = useLeitura<InteressesLidos>('/hub/corretor/interesses')
	const [escolhido, setEscolhido] = useState('')
	const [indo, setIndo] = useState(false)
	return (
		<DialogoNegociacaoPeloEstoque
			opcoes={leitura.estado === 'pronta' ? clientesParaNegociar(leitura.dados.interesses) : null}
			escolhido={escolhido}
			erro={
				leitura.estado === 'erro'
					? 'Não deu para carregar os clientes agora. Feche e tente de novo.'
					: undefined
			}
			indo={indo}
			aoEscolher={setEscolhido}
			aoCancelar={aoFechar}
			aoConfirmar={() => {
				if (!escolhido || indo) return
				setIndo(true)
				navegar(destinoDaNovaNegociacao(escolhido))
			}}
		/>
	)
}
