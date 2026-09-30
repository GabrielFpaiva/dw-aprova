'use client'

import { type ReactNode, useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { navegar } from '@/lib/hub/navegacao'
import {
	ABAS_QUE_ACEITAM_SIMULACAO,
	caminhoDaFila,
	destinoDaSimulacao,
	type FilaDaAba,
	processosParaSimular,
} from '@/lib/hub/novaSimulacao'
import { DialogoNovaSimulacao } from '../NovaSimulacao'

/** O pedaço de `GET /hub/admin/financiamentos` (FilaDeProcessosOutputSchema) que o diálogo usa. */
type FilaLida = Omit<FilaDaAba, 'aba'>

/**
 * O "Nova simulação" do correspondente, igual nas duas telas que o têm (A03, A07; a C01 perdeu o dela na task 55): `abrir` vai
 * no verde da navbar e `dialogo` fica na árvore da tela.
 */
export function useNovaSimulacao(): { abrir: () => void; dialogo: ReactNode } {
	const [aberto, setAberto] = useState(false)
	return {
		abrir: () => setAberto(true),
		dialogo: aberto ? <NovaSimulacaoConectada aoFechar={() => setAberto(false)} /> : null,
	}
}

const [SIMULACAO] = ABAS_QUE_ACEITAM_SIMULACAO

/**
 * Lê a aba da fila que aceita simulação (o crédito aprovado e a simulação, task 65), com o limite de
 * linhas dela, em vez da fila inteira: um processo parado há pouco não some da escolha por estar
 * depois da quinquagésima linha. O que ainda não couber é avisado no diálogo.
 */
function NovaSimulacaoConectada({ aoFechar }: { aoFechar: () => void }) {
	const simulacao = useLeitura<FilaLida>(caminhoDaFila(SIMULACAO))
	const [escolhido, setEscolhido] = useState('')
	const [indo, setIndo] = useState(false)

	const lidas =
		simulacao.estado === 'pronta' ? processosParaSimular([{ aba: SIMULACAO, ...simulacao.dados }]) : null
	const falhou = simulacao.estado === 'erro'
	return (
		<DialogoNovaSimulacao
			opcoes={lidas?.opcoes ?? null}
			deFora={lidas?.deFora}
			escolhido={escolhido}
			erro={falhou ? 'Não deu para carregar os processos agora. Feche e tente de novo.' : undefined}
			indo={indo}
			aoEscolher={setEscolhido}
			aoCancelar={aoFechar}
			aoConfirmar={() => {
				if (!escolhido || indo) return
				setIndo(true)
				navegar(destinoDaSimulacao(escolhido))
			}}
		/>
	)
}
