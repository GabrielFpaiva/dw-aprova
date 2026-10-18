'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { aAcaoPodeTerAcontecido, chamarApi } from '@/lib/hub/api'
import { data, dataDigitada } from '@/lib/hub/formatar'
import { mensagemDoRegistroDoPedido } from '@/lib/hub/pedidoDoTitular'
import { recebidoEmParaApi } from '@/lib/hub/recebimento'
import { chaveDoTitular, corpoDoTitular, rotuloDoTitular, type TitularLido } from '@/lib/hub/titularDoPedido'
import { useAtrasado } from '@/lib/hub/useAtrasado'
import { RegistrarPedido, type RegistrarPedidoValores } from '../DialogosDoPedido'

const DIA = 24 * 60 * 60 * 1000
const PRAZO_EM_DIAS = 15

/**
 * A15.1 ligado à API. O campo "Titular" busca em `/hub/admin/pedidos-do-titular/titulares` a cada
 * letra (a partir de duas); escolher um preenche o campo com o nome e o CPF mascarado. Registrado,
 * a tela vai para o detalhe do pedido novo. Desde a task 75 a busca pede também o lead da página de captura
 * (`comLeads`), sem CPF: ele aparece com o WhatsApp, e o pedido vai com `leadId`.
 */
export function RegistrarPedidoConectado({ aoFechar }: { aoFechar: () => void }) {
	const router = useRouter()
	const [valores, setValores] = useState<RegistrarPedidoValores>({
		titular: '',
		tipo: 'COPIA',
		canal: 'WHATSAPP',
		recebidoEm: data(new Date()),
		descricao: '',
	})
	const [escolhido, setEscolhido] = useState<TitularLido | null>(null)
	const [achados, setAchados] = useState<TitularLido[]>([])
	/** O que a busca de titular está fazendo, embaixo do campo: antes, carregando, vazio e erro eram o mesmo nada. */
	const [situacaoDaBusca, setSituacaoDaBusca] = useState<'buscando' | 'nada' | 'erro' | null>(null)
	const termo = useAtrasado(valores.titular.trim(), 250)
	const [registrando, setRegistrando] = useState(false)
	const [erro, setErro] = useState<string>()
	// Falha depois do commit (A21): o pedido pode já existir, e um segundo POST o registraria em dobro.
	// O primário fica desligado até o diálogo fechar; o texto do erro diz por quê.
	const [registroIncerto, setRegistroIncerto] = useState(false)

	useEffect(() => {
		if (escolhido || termo.length < 2) {
			setAchados([])
			setSituacaoDaBusca(null)
			return
		}
		let cancelado = false
		setSituacaoDaBusca('buscando')
		chamarApi<{ titulares: TitularLido[] }>(
			`/hub/admin/pedidos-do-titular/titulares?busca=${encodeURIComponent(termo)}&comLeads=true`,
		)
			.then(({ titulares }) => {
				if (cancelado) return
				setAchados(titulares)
				setSituacaoDaBusca(titulares.length ? null : 'nada')
			})
			.catch(() => {
				if (cancelado) return
				setAchados([])
				setSituacaoDaBusca('erro')
			})
		return () => {
			cancelado = true
		}
	}, [termo, escolhido])

	const recebido = dataDigitada(valores.recebidoEm)
	const ajuda = recebido
		? `Quando o titular pediu. O prazo vence em ${data(new Date(recebido.getTime() + PRAZO_EM_DIAS * DIA))}.`
		: 'Escreva a data como 23/09/2026.'

	const registrar = async () => {
		const quando = recebidoEmParaApi(valores.recebidoEm)
		if (!escolhido || !quando || registrando || registroIncerto) return
		setRegistrando(true)
		setErro(undefined)
		try {
			const { pedidoId } = await chamarApi<{ pedidoId: string }>('/titular/pedidos', {
				metodo: 'POST',
				corpo: {
					...corpoDoTitular(escolhido),
					tipo: valores.tipo,
					canal: valores.canal,
					descricao: valores.descricao,
					...quando,
				},
			})
			router.push(`/dwhub/pedidos-do-titular/${pedidoId}`)
		} catch (falha) {
			if (aAcaoPodeTerAcontecido(falha)) setRegistroIncerto(true)
			setErro(mensagemDoRegistroDoPedido(falha))
			setRegistrando(false)
		}
	}

	return (
		<RegistrarPedido
			valores={valores}
			ajudaDoRecebimento={ajuda}
			sugestoes={achados.map(t => ({ id: chaveDoTitular(t), rotulo: rotuloDoTitular(t) }))}
			situacaoDaBusca={situacaoDaBusca}
			registrando={registrando}
			erro={erro}
			podeRegistrar={!registroIncerto && Boolean(escolhido && recebido && valores.descricao.trim())}
			aoMudar={(campo, valor) => {
				if (campo === 'titular') setEscolhido(null)
				setValores(atual => ({ ...atual, [campo]: valor }))
			}}
			aoEscolherTitular={id => {
				const achado = achados.find(t => chaveDoTitular(t) === id)
				if (!achado) return
				setEscolhido(achado)
				setValores(atual => ({ ...atual, titular: rotuloDoTitular(achado) }))
				setAchados([])
			}}
			aoCancelar={aoFechar}
			aoRegistrar={() => void registrar()}
		/>
	)
}
