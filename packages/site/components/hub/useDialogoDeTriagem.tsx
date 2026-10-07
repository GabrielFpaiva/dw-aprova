'use client'

import { type ReactNode, useRef, useState } from 'react'
import { chamarApi } from '@/lib/hub/api'
import { comecarAtividade } from '@/lib/hub/atividade'
import { mensagemDaAcao } from '@/lib/hub/falhas'
import { caminhoDaTriagem, linhaVelha, mensagemDoErroDaTriagem } from '@/lib/hub/triagem'
import { DialogoDeTriagem } from './DialogoDeTriagem'

interface Aberto {
	leadId: string
	subtitulo: string
	cpf?: string
}

/**
 * O "Triar" da A02 (Gerente) e da C01 (correspondente), task 62: abre o diálogo, grava pela
 * `PUT /leads/:id/triagem` e relê a lista. A recusa de linha velha (outra aba triou, o Gerente retomou)
 * fecha o diálogo, relê e deixa o texto sobre a lista (`erroNaTela`); as outras ficam no diálogo.
 */
export function useDialogoDeTriagem(reler: () => Promise<unknown>) {
	const [aberto, setAberto] = useState<Aberto | null>(null)
	const [triagem, setTriagem] = useState('')
	const [descricao, setDescricao] = useState('')
	const [enviando, setEnviando] = useState(false)
	/** A trava do envio é uma ref, como no `useAcao`: dois cliques no mesmo tick passariam pelo estado. */
	const emVoo = useRef(false)
	const [erro, setErro] = useState<string | undefined>()
	const [erroNaTela, setErroNaTela] = useState<string | undefined>()

	const fechar = () => {
		setAberto(null)
		setTriagem('')
		setDescricao('')
		setErro(undefined)
	}

	const abrir = (leadId: string, subtitulo: string, cpf?: string) => {
		setErroNaTela(undefined)
		setAberto({ leadId, subtitulo, cpf })
	}

	const confirmar = async () => {
		if (!aberto || emVoo.current) return
		emVoo.current = true
		setEnviando(true)
		setErro(undefined)
		const terminar = comecarAtividade()
		try {
			await chamarApi(caminhoDaTriagem(aberto.leadId), {
				metodo: 'PUT',
				corpo: { triagem, descricao: descricao.trim() || null },
			})
			await reler()
			fechar()
		} catch (e) {
			if (linhaVelha(e)) {
				fechar()
				await reler()
				setErroNaTela(mensagemDoErroDaTriagem(e))
			} else setErro(mensagemDaAcao(e, mensagemDoErroDaTriagem))
		} finally {
			terminar()
			emVoo.current = false
			setEnviando(false)
		}
	}

	const dialogo: ReactNode = aberto ? (
		<DialogoDeTriagem
			subtitulo={aberto.subtitulo}
			cpf={aberto.cpf}
			triagem={triagem}
			descricao={descricao}
			enviando={enviando}
			erro={erro}
			aoEscolher={setTriagem}
			aoDescrever={setDescricao}
			aoCancelar={fechar}
			aoConfirmar={confirmar}
		/>
	) : null

	return { abrir, dialogo, erroNaTela, limparErroNaTela: () => setErroNaTela(undefined) }
}
