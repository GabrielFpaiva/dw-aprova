'use client'

import { Handshake } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import { dinheiro } from '@/lib/hub/formatar'
import { navegar } from '@/lib/hub/navegacao'
import { EstadoDaTela } from '../../EstadoDaTela'
import { NovaNegociacao } from '../NovaNegociacao'
import type { UnidadeTomadaProps } from '../UnidadeTomada'
import { NAVBAR_DO_CORRETOR } from './navbar'

/** O que `GET /hub/corretor/negociacao/nova` devolve (NovaNegociacaoOutputSchema, na API). */
interface NovaNegociacaoLida {
	clienteId: string
	cliente: string
	opcoes: {
		interesseId: string
		unidadeId: string
		unidade: string
		andar: number
		quartos: number
		metragem: string
		valor: string
		disponivel: boolean
		motivo: string | null
	}[]
}

/** "4º andar · 3 quartos · 76 m² · R$ 334.000" */
const descrever = (o: NovaNegociacaoLida['opcoes'][number]) =>
	`${o.andar}º andar · ${o.quartos} ${o.quartos === 1 ? 'quarto' : 'quartos'} · ${Number(o.metragem)} m² · ${dinheiro(o.valor)}`

/** B07, com a B12 quando a unidade é bloqueada entre a tela e a confirmação. */
export function NovaNegociacaoConectada({ iniciais, clienteId }: { iniciais: string; clienteId: string }) {
	const [escolhido, setEscolhido] = useState<string | null>(null)
	const [confirmando, setConfirmando] = useState(false)
	const [tomada, setTomada] = useState<UnidadeTomadaProps | null>(null)

	const leitura = useLeitura<NovaNegociacaoLida>(
		`/hub/corretor/negociacao/nova?clienteId=${encodeURIComponent(clienteId)}`,
	)
	const navbar = {
		ativa: 'clientes' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
		acao: { rotulo: 'Iniciar negociação', icone: Handshake },
	}
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const { cliente, opcoes } = leitura.dados
	/** A primeira disponível já vem marcada: é o que o corretor quase sempre quer. */
	const marcado = escolhido ?? opcoes.find(o => o.disponivel)?.interesseId ?? null
	const alvo = opcoes.find(o => o.interesseId === marcado)

	const confirmar = async () => {
		if (!alvo) return
		setConfirmando(true)
		try {
			const { id } = await chamarApi<{ id: string }>('/negociacoes', {
				metodo: 'POST',
				corpo: { interesseId: alvo.interesseId },
			})
			// negociação nova: o destino não tem leitura em cache para ficar velha
			navegar(`/dwhub/negociacoes/${id}`)
		} catch (falha) {
			/**
			 * A corrida que a B12 conta. A API não diz quem ganhou — `UNIDADE_INDISPONIVEL` e
			 * `UNIDADE_JA_EM_NEGOCIACAO` são a mesma notícia para quem perdeu —, então o bloco
			 * "quem ficou" sai vazio em vez de inventar um nome (lacuna registrada na spec).
			 */
			const corrida =
				falha instanceof ErroDaApi &&
				(falha.codigo === 'UNIDADE_INDISPONIVEL' || falha.codigo === 'UNIDADE_JA_EM_NEGOCIACAO')
			if (!corrida) throw falha
			setTomada({
				unidade: alvo.unidade,
				explicacao: `Outra negociação foi iniciada nessa unidade antes de você confirmar. A unidade saiu do estoque e nada foi registrado para o ${cliente.split(' ')[0]}.`,
				quemFicou: null,
				alternativas: opcoes
					.filter(o => o.disponivel && o.interesseId !== alvo.interesseId)
					.map(o => ({ interesseId: o.interesseId, unidade: o.unidade, detalhe: descrever(o) })),
				aoEscolher: outro => {
					setEscolhido(outro)
					setTomada(null)
					leitura.recarregar()
				},
				aoVerEstoque: () => navegar('/dwhub/imoveis'),
				aoAvisarCliente: () => navegar(`/dwhub/clientes/${clienteId}`),
			})
		} finally {
			setConfirmando(false)
		}
	}

	return (
		<NovaNegociacao
			iniciais={iniciais}
			cliente={cliente}
			escolhido={marcado}
			confirmando={confirmando}
			tomada={tomada ?? undefined}
			opcoes={opcoes.map(o => ({
				interesseId: o.interesseId,
				unidade: o.unidade,
				detalhe: descrever(o),
				disponivel: o.disponivel,
				motivo: o.motivo,
			}))}
			aoEscolher={setEscolhido}
			aoVoltar={() => navegar('/dwhub/interesses')}
			aoConfirmar={confirmar}
		/>
	)
}
