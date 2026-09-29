'use client'

import { useRouter } from 'next/navigation'
import { type ReactNode, useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { destinoDaSimulacao, type ProcessoParaEscolher, processosParaSimular } from '@/lib/hub/novaSimulacao'
import { DialogoNovaSimulacao } from '../NovaSimulacao'

/** O pedaço de `GET /hub/admin/financiamentos` (FilaDeProcessosOutputSchema) que o diálogo usa. */
interface FilaLida {
	processos: ProcessoParaEscolher[]
}

/**
 * O "Nova simulação" do correspondente, igual nas três telas que o têm (C01, A03, A07): `abrir` vai
 * no verde da navbar e `dialogo` fica na árvore da tela.
 */
export function useNovaSimulacao(): { abrir: () => void; dialogo: ReactNode } {
	const [aberto, setAberto] = useState(false)
	return {
		abrir: () => setAberto(true),
		dialogo: aberto ? <NovaSimulacaoConectada aoFechar={() => setAberto(false)} /> : null,
	}
}

/**
 * Lê as duas abas da fila que aceitam simulação (documentos recebidos e em simulação), cada uma com o
 * seu limite de linhas, em vez da fila inteira: um processo parado há pouco não some da escolha por
 * estar depois da quinquagésima linha.
 */
function NovaSimulacaoConectada({ aoFechar }: { aoFechar: () => void }) {
	const router = useRouter()
	const documentos = useLeitura<FilaLida>('/hub/admin/financiamentos?etapa=DOCUMENTOS')
	const simulacao = useLeitura<FilaLida>('/hub/admin/financiamentos?etapa=SIMULACAO')
	const [escolhido, setEscolhido] = useState('')
	const [indo, setIndo] = useState(false)

	const opcoes =
		documentos.estado === 'pronta' && simulacao.estado === 'pronta'
			? processosParaSimular([...documentos.dados.processos, ...simulacao.dados.processos])
			: null
	const falhou = documentos.estado === 'erro' || simulacao.estado === 'erro'
	return (
		<DialogoNovaSimulacao
			opcoes={opcoes}
			escolhido={escolhido}
			erro={falhou ? 'Não deu para carregar os processos agora. Feche e tente de novo.' : undefined}
			indo={indo}
			aoEscolher={setEscolhido}
			aoCancelar={aoFechar}
			aoConfirmar={() => {
				if (!escolhido || indo) return
				setIndo(true)
				router.push(destinoDaSimulacao(escolhido))
			}}
		/>
	)
}
