'use client'

import { useRef, useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { comecarAtividade } from '@/lib/hub/atividade'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { mensagemDaAcao } from '@/lib/hub/falhas'
import {
	CAMINHO_DOS_FOLLOW_UPS,
	caminhoDoContato,
	diaDoContato,
	linhaVelhaDoFollowUp,
	mensagemDoErroDoFollowUp,
	motivoDoFollowUp,
	situacaoDoFollowUp,
} from '@/lib/hub/followUp'
import { ErroFlutuante } from '../AvisoFlutuante'
import { NAVBAR_DO_CORRETOR } from '../corretor/conectadas/navbar'
import { EstadoDaTela } from '../EstadoDaTela'
import { NAVBAR_DO_GERENTE } from '../gerente/navbar'
import { EsmaeceAoRecarregar } from '../TelaHub'
import { DialogoDeContato } from './DialogoDeContato'
import { FollowUps } from './FollowUps'

/** O que `GET /follow-ups` devolve (ListarFollowUpsOutputSchema, na API). */
interface FollowUpsLidos {
	itens: {
		id: string
		clienteId: string
		cliente: string | null
		telefone: string | null
		motivo: string
		condicao: string | null
		proximoContatoEm: string
		situacao: string
		contatos: number
		corretor: { id: string; nome: string } | null
		daCarteira: boolean
	}[]
	contagem: { total: number; hoje: number; atrasados: number }
}

/**
 * O follow-up mensal ligado à API (task 71), para o corretor (os dele) e o Gerente (todos). "Registrar
 * contato" abre o diálogo, grava e relê a lista antes de fechar; a recusa de linha velha fecha, relê e
 * diz o que houve sobre a lista relida.
 */
export function FollowUpsConectada({ iniciais, doGerente }: { iniciais: string; doGerente: boolean }) {
	const leitura = useLeitura<FollowUpsLidos>(CAMINHO_DOS_FOLLOW_UPS)
	const navbar = {
		...(doGerente ? NAVBAR_DO_GERENTE : NAVBAR_DO_CORRETOR),
		ativa: 'leads' as const,
		iniciais,
	}

	const [aberto, setAberto] = useState<{ id: string; subtitulo: string } | null>(null)
	const [desfecho, setDesfecho] = useState('')
	const [enviando, setEnviando] = useState(false)
	/** A trava do envio é uma ref: dois cliques no mesmo tick passariam pelo estado. */
	const emVoo = useRef(false)
	const [erro, setErro] = useState<string | undefined>()
	const [erroNaTela, setErroNaTela] = useState<string | undefined>()

	const fechar = () => {
		setAberto(null)
		setDesfecho('')
		setErro(undefined)
	}

	const confirmar = async () => {
		if (!aberto || !desfecho || emVoo.current) return
		emVoo.current = true
		setEnviando(true)
		setErro(undefined)
		const terminar = comecarAtividade()
		try {
			await chamarApi(caminhoDoContato(aberto.id), { metodo: 'POST', corpo: { desfecho } })
			await leitura.recarregar()
			fechar()
		} catch (e) {
			if (linhaVelhaDoFollowUp(e)) {
				fechar()
				await leitura.recarregar()
				setErroNaTela(mensagemDoErroDoFollowUp(e))
			} else setErro(mensagemDaAcao(e, mensagemDoErroDoFollowUp))
		} finally {
			terminar()
			emVoo.current = false
			setEnviando(false)
		}
	}

	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.FOLLOW_UPS}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { itens, contagem } = leitura.dados
	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<FollowUps
				navbar={navbar}
				doGerente={doGerente}
				contagem={contagem}
				followUps={itens.map(f => ({
					id: f.id,
					cliente: f.cliente ?? 'Cliente sem nome',
					href: f.daCarteira ? `/dwhub/clientes/${f.clienteId}` : null,
					whatsapp: f.telefone,
					motivo: motivoDoFollowUp(f.motivo),
					condicao: f.condicao,
					proximoContato: diaDoContato(f.proximoContatoEm),
					situacao: situacaoDoFollowUp(f.situacao),
					contatos: f.contatos,
					corretor: f.corretor?.nome ?? 'Gerente',
				}))}
				aoRegistrar={id => {
					const f = itens.find(i => i.id === id)
					// a lista relendo (depois de outra escrita) espera: a linha pode ter saído
					if (!f || leitura.recarregando || emVoo.current) return
					setErroNaTela(undefined)
					setDesfecho('')
					setErro(undefined)
					setAberto({
						id,
						subtitulo: `${f.cliente ?? 'Cliente sem nome'} · ${motivoDoFollowUp(f.motivo).rotulo}`,
					})
				}}
			/>
			{/* a releitura viva pode tirar a linha (outra aba, o cliente que voltou): o diálogo vai com ela */}
			{aberto && (enviando || itens.some(i => i.id === aberto.id)) ? (
				<DialogoDeContato
					subtitulo={aberto.subtitulo}
					desfecho={desfecho}
					enviando={enviando}
					erro={erro}
					aoEscolher={setDesfecho}
					aoCancelar={fechar}
					aoConfirmar={confirmar}
				/>
			) : null}
			<ErroFlutuante texto={erroNaTela} />
		</EsmaeceAoRecarregar>
	)
}
