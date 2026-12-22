'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { type EnvioDaFolha, passoDaFolha, passoDoAviso } from '@/lib/hub/folhaDoEnvio'
import { useNoCelular } from '@/lib/hub/useNoCelular'

export interface OpcoesDaFolha<E> {
	/** Os envios no prazo; `null` antes da primeira leitura. */
	vivos: readonly E[] | null
	agora: Date
	/** O `?lead=` do aviso tocado. */
	leadDoAviso: string | null
	tirarOAvisoDaUrl: () => void
	/** Uma resposta (aceite ou recusa) em voo. */
	respondendo: boolean
	outroDialogo: boolean
	recarregarComResultado: () => Promise<boolean>
	/** Quantas leituras voltaram: depois de uma conferência que falhou, a próxima é nova chance. */
	leituras: number
	/** O tempo acabou com a folha aberta. */
	aoExpirar: () => void
	/** O envio não está mais com o corretor, e não foi esta tela que respondeu. */
	aoSair: (leadId: string) => void
}

/**
 * O estado da folha "Lead novo para você" (task 130.7), sobre as decisões de `lib/hub/folhaDoEnvio`. O envio aberto é
 * uma cópia: a releitura pode tirá-lo da lista com a resposta em voo, e a folha continua com o que mostrar.
 */
export function useFolhaDoEnvio<E extends EnvioDaFolha>(opcoes: OpcoesDaFolha<E>) {
	const { vivos, agora, leadDoAviso, respondendo, outroDialogo, leituras } = opcoes
	const celular = useNoCelular()
	const [aberta, setAberta] = useState<E | null>(null)
	const fechados = useRef(new Set<string>())
	const encerrados = useRef(new Set<string>())
	/** A releitura pedida pelo toque no aviso. Uma por toque; a que falhou espera a próxima leitura (`leituras`). */
	const [conferencia, setConferencia] = useState<{
		leadId: string
		estado: 'lendo' | 'feita' | 'falhou'
		leituras: number
	} | null>(null)
	/** O aviso já atendido: a URL leva um instante para perder o `?lead=`, e ele não pode reabrir a folha fechada. */
	const atendido = useRef<string | null>(null)

	// de layout, e sem dependências: a decisão é barata, muda com o relógio e tem de valer antes da pintura
	useLayoutEffect(() => {
		if (!vivos) return
		if (!leadDoAviso) atendido.current = null
		const pendente = leadDoAviso !== atendido.current ? leadDoAviso : null
		const daVez = conferencia?.leadId === pendente ? conferencia : null

		const aviso = passoDoAviso({
			leadId: pendente,
			vivos: vivos.filter(e => !encerrados.current.has(e.envioId)),
			conferido: daVez?.estado === 'feita',
			ocupado: respondendo || outroDialogo,
		})
		if (aviso.passo === 'abrir' || aviso.passo === 'acabou') {
			atendido.current = pendente
			setConferencia(null)
			opcoes.tirarOAvisoDaUrl()
			if (aviso.passo === 'acabou') return opcoes.aoSair(pendente as string)
			// no desktop, o painel "Enviados pelo Gerente" já está à vista
			if (celular) setAberta(aviso.envio)
			return
		}
		if (
			aviso.passo === 'conferir' &&
			(!daVez || (daVez.estado === 'falhou' && daVez.leituras !== leituras))
		) {
			const leadId = pendente as string
			setConferencia({ leadId, estado: 'lendo', leituras })
			void opcoes
				.recarregarComResultado()
				.then(ok => setConferencia({ leadId, estado: ok ? 'feita' : 'falhou', leituras }))
			return
		}

		const folha = passoDaFolha({
			aberta,
			vivos,
			fechados: fechados.current,
			encerrados: encerrados.current,
			celular,
			respondendo,
			outroDialogo,
			esperandoOAviso: aviso.passo === 'conferir' && daVez?.estado !== 'falhou',
			agora,
		})
		if (folha.passo === 'abrir') setAberta(folha.envio)
		if (folha.passo === 'fechar') {
			setAberta(null)
			if (folha.porque === 'expirou') opcoes.aoExpirar()
			if (folha.porque === 'saiu' && aberta) opcoes.aoSair(aberta.leadId)
		}
	})

	return {
		aberta,
		/** Fecha sem responder: o envio segue no painel, e o aviso ainda o reabre. */
		fechar: () => {
			if (aberta) fechados.current.add(aberta.envioId)
			setAberta(null)
		},
		/** A API respondeu de vez por este envio: a folha dele fecha quando a resposta sair do ar, sem outro texto. */
		encerrar: (envioId: string) => {
			encerrados.current.add(envioId)
		},
	}
}
