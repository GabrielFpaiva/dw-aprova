'use client'

import { useRouter } from 'next/navigation'
import { type ReactNode, useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import {
	type ClienteParaEscolher,
	clientesParaNegociar,
	destinoDaNovaNegociacao,
} from '@/lib/hub/negociacaoPeloEstoque'
import { DialogoNegociacaoPeloEstoque } from '../NegociacaoPeloEstoque'

/** O pedaço de `GET /hub/corretor/clientes` (CarteiraDoCorretorOutputSchema) que o diálogo usa. */
interface CarteiraLida {
	clientes: ClienteParaEscolher[]
}

/** O "Iniciar negociação" da B10: `abrir` vai no verde da navbar e `dialogo` fica na árvore da tela. */
export function useNegociacaoPeloEstoque(): { abrir: () => void; dialogo: ReactNode } {
	const [aberto, setAberto] = useState(false)
	return {
		abrir: () => setAberto(true),
		dialogo: aberto ? <NegociacaoPeloEstoqueConectada aoFechar={() => setAberto(false)} /> : null,
	}
}

/** Lê a aba "sem negociação" da carteira, onde estão os clientes com interesse e sem negociação. */
function NegociacaoPeloEstoqueConectada({ aoFechar }: { aoFechar: () => void }) {
	const router = useRouter()
	const leitura = useLeitura<CarteiraLida>('/hub/corretor/clientes?aba=SEM_NEGOCIACAO')
	const [escolhido, setEscolhido] = useState('')
	const [indo, setIndo] = useState(false)
	return (
		<DialogoNegociacaoPeloEstoque
			opcoes={leitura.estado === 'pronta' ? clientesParaNegociar(leitura.dados.clientes) : null}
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
				router.push(destinoDaNovaNegociacao(escolhido))
			}}
		/>
	)
}
