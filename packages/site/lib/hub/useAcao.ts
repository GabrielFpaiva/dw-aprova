'use client'

import { useCallback, useRef, useState } from 'react'
import { comecarAtividade } from './atividade'
import { mensagemDaAcao } from './falhas'

const GENERICA = () => 'Não foi possível concluir. Tente de novo.'

/**
 * Uma ação da tela que chama a API (varredura de 28/09): 17 ações do Hub não mostravam nada enquanto
 * esperavam, quase todas aceitavam duplo clique (a C02 podia avançar duas etapas do financiamento) e
 * várias falhavam caladas.
 *
 * - `ocupada` diz qual ação está em andamento (a chave de quem chamou: `"bloquear:<id>"`), para o
 *   botão ou link certo girar.
 * - A trava é uma ref, não estado: dois cliques no mesmo tick passariam pelo estado antes de ele
 *   mudar. Enquanto uma ação roda, as outras da mesma tela esperam a vez (não disparam).
 * - O erro vira texto (`mensagem`) e fica em `erro` até a próxima ação ou `limparErro`. Sessão
 *   expirada e falta de permissão têm texto próprio em qualquer tela (`mensagemDaAcao`).
 */
export function useAcao(mensagem: (erro: unknown) => string = GENERICA) {
	const emAndamento = useRef(false)
	const [ocupada, setOcupada] = useState<string | null>(null)
	const [erro, setErro] = useState<string | undefined>()

	const executar = useCallback(
		async (chave: string, acao: () => Promise<unknown>): Promise<boolean> => {
			if (emAndamento.current) return false
			emAndamento.current = true
			setOcupada(chave)
			setErro(undefined)
			const terminar = comecarAtividade()
			try {
				await acao()
				return true
			} catch (e) {
				setErro(mensagemDaAcao(e, mensagem))
				return false
			} finally {
				terminar()
				emAndamento.current = false
				setOcupada(null)
			}
		},
		[mensagem],
	)

	const limparErro = useCallback(() => setErro(undefined), [])
	return { ocupada, erro, executar, limparErro }
}
