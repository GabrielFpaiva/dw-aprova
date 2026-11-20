'use client'

import { useRef, useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { diaMes } from '@/lib/hub/formatar'
import { navegar } from '@/lib/hub/navegacao'
import { clienteAbreviado, ehPedidoVelho, mensagemDoAcolhimento } from '@/lib/hub/pedidoDoApp'
import { Aviso } from '../../Aviso'
import { Botao } from '../../Botao'
import { Painel } from '../../Painel'
import { Tabela } from '../../Tabela'

/** O que `GET /titular/pedidos-do-app` devolve (ListarPedidosDoAppOutputSchema, na API). */
interface FilaDoApp {
	pedidos: { id: string; clienteId: string; recebidoEm: Date }[]
}

/**
 * Os pedidos de exclusão que o cliente abriu no app e esperam a equipe: o prazo da LGPD só corre depois de
 * "Acolher", que vira um pedido de eliminação. Sem pedido na fila, a seção some. Só o Gerente chega aqui
 * (a tela toda é `QUEM_ATENDE_O_TITULAR`).
 */
export function PedidosDoAppConectada() {
	const leitura = useLeitura<FilaDoApp>('/titular/pedidos-do-app')
	const emVoo = useRef(false)
	const [acolhendo, setAcolhendo] = useState<string | null>(null)
	const [erro, setErro] = useState<string>()

	if (leitura.estado !== 'pronta' || leitura.dados.pedidos.length === 0) return null

	const acolher = async (id: string) => {
		if (emVoo.current) return
		emVoo.current = true
		setAcolhendo(id)
		setErro(undefined)
		try {
			const { pedidoId } = await chamarApi<{ pedidoId: string }>(
				`/titular/pedidos-do-app/${id}/acolhimento`,
				{
					metodo: 'POST',
				},
			)
			await leitura.recarregar()
			navegar(`/dwhub/pedidos-do-titular/${pedidoId}`)
		} catch (falha) {
			if (ehPedidoVelho(falha)) await leitura.recarregar()
			else setErro(mensagemDoAcolhimento(falha))
		} finally {
			emVoo.current = false
			setAcolhendo(null)
		}
	}

	return (
		<Painel
			titulo="Pedidos de exclusão feitos no app"
			subtitulo="O prazo de 15 dias só começa quando a equipe acolhe o pedido"
		>
			{erro ? <Aviso>{erro}</Aviso> : null}
			<Tabela
				respiro={12}
				colunas={[
					{ rotulo: 'CLIENTE', destaque: true },
					{ rotulo: 'RECEBIDO EM', largura: 130 },
					{ rotulo: 'AÇÃO', largura: 160, acoes: true },
				]}
				linhas={leitura.dados.pedidos.map(p => ({
					id: p.id,
					celulas: [
						`Cliente ${clienteAbreviado(p.clienteId)}`,
						diaMes(p.recebidoEm),
						<Botao
							key="acolher"
							variante="primario"
							compacto
							carregando={acolhendo === p.id}
							inerte={acolhendo !== null && acolhendo !== p.id}
							aoClicar={() => void acolher(p.id)}
						>
							Acolher
						</Botao>,
					],
				}))}
			/>
		</Painel>
	)
}
