'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { chamarApi, ErroDaApi } from '@/lib/hub/api'
import { data, dataDigitada } from '@/lib/hub/formatar'
import { recebidoEmParaApi } from '@/lib/hub/recebimento'
import { useAtrasado } from '@/lib/hub/useAtrasado'
import { RegistrarPedido, type RegistrarPedidoValores } from '../DialogosDoPedido'

interface TitularLido {
	clienteId: string
	nome: string | null
	cpf: string
	ehLead: boolean
}

const DIA = 24 * 60 * 60 * 1000
const PRAZO_EM_DIAS = 15

const rotuloDoTitular = (t: TitularLido) =>
	`${t.nome ?? 'Sem nome'}${t.ehLead ? ' (lead)' : ''} · CPF ${t.cpf}`

const ERRO: Record<string, string> = {
	CLIENTE_NAO_ENCONTRADO: 'Esse titular não está mais no cadastro. Busque de novo.',
	RECEBIDO_EM_NO_FUTURO: 'A data do pedido não pode ser futura.',
}

/**
 * A15.1 ligado à API. O campo "Titular" busca em `/hub/admin/pedidos-do-titular/titulares` a cada
 * letra (a partir de duas); escolher um preenche o campo com o nome e o CPF mascarado. Registrado,
 * a tela vai para o detalhe do pedido novo.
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
	const [clienteId, setClienteId] = useState<string | null>(null)
	const [achados, setAchados] = useState<TitularLido[]>([])
	/** O que a busca de titular está fazendo, embaixo do campo: antes, carregando, vazio e erro eram o mesmo nada. */
	const [situacaoDaBusca, setSituacaoDaBusca] = useState<'buscando' | 'nada' | 'erro' | null>(null)
	const termo = useAtrasado(valores.titular.trim(), 250)
	const [registrando, setRegistrando] = useState(false)
	const [erro, setErro] = useState<string>()

	useEffect(() => {
		if (clienteId || termo.length < 2) {
			setAchados([])
			setSituacaoDaBusca(null)
			return
		}
		let cancelado = false
		setSituacaoDaBusca('buscando')
		chamarApi<{ titulares: TitularLido[] }>(
			`/hub/admin/pedidos-do-titular/titulares?busca=${encodeURIComponent(termo)}`,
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
	}, [termo, clienteId])

	const recebido = dataDigitada(valores.recebidoEm)
	const ajuda = recebido
		? `Quando o titular pediu. O prazo vence em ${data(new Date(recebido.getTime() + PRAZO_EM_DIAS * DIA))}.`
		: 'Escreva a data como 23/09/2026.'

	const registrar = async () => {
		const quando = recebidoEmParaApi(valores.recebidoEm)
		if (!clienteId || !quando) return
		setRegistrando(true)
		setErro(undefined)
		try {
			const { pedidoId } = await chamarApi<{ pedidoId: string }>('/titular/pedidos', {
				metodo: 'POST',
				corpo: {
					clienteId,
					tipo: valores.tipo,
					canal: valores.canal,
					descricao: valores.descricao,
					...quando,
				},
			})
			router.push(`/dwhub/pedidos-do-titular/${pedidoId}`)
		} catch (falha) {
			setErro(
				(falha instanceof ErroDaApi && falha.codigo && ERRO[falha.codigo]) ||
					'Não foi possível registrar. Tente de novo.',
			)
			setRegistrando(false)
		}
	}

	return (
		<RegistrarPedido
			valores={valores}
			ajudaDoRecebimento={ajuda}
			sugestoes={achados.map(t => ({ id: t.clienteId, rotulo: rotuloDoTitular(t) }))}
			situacaoDaBusca={situacaoDaBusca}
			registrando={registrando}
			erro={erro}
			podeRegistrar={Boolean(clienteId && recebido && valores.descricao.trim())}
			aoMudar={(campo, valor) => {
				if (campo === 'titular') setClienteId(null)
				setValores(atual => ({ ...atual, [campo]: valor }))
			}}
			aoEscolherTitular={id => {
				const escolhido = achados.find(t => t.clienteId === id)
				if (!escolhido) return
				setClienteId(id)
				setValores(atual => ({ ...atual, titular: rotuloDoTitular(escolhido) }))
				setAchados([])
			}}
			aoCancelar={aoFechar}
			aoRegistrar={() => void registrar()}
		/>
	)
}
