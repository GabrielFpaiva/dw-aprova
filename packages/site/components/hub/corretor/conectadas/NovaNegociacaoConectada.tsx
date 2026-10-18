'use client'

import { Handshake } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { navegar } from '@/lib/hub/navegacao'
import {
	clienteDaUrl,
	ehCorridaPelaUnidade,
	empreendimentoSaiuDaVenda,
	explicacaoDaCorrida,
	mensagemDaNovaNegociacao,
	unidadeMarcada,
} from '@/lib/hub/novaNegociacao'
import { detalheDoImovel, rotuloDaPreferencia } from '@/lib/hub/preferenciaDeAndar'
import { ErroFlutuante } from '../../AvisoFlutuante'
import { EstadoDaTela } from '../../EstadoDaTela'
import { Painel } from '../../Painel'
import { TelaHub } from '../../TelaHub'
import { NovaNegociacao } from '../NovaNegociacao'
import type { UnidadeTomadaProps } from '../UnidadeTomada'
import { NAVBAR_DO_CORRETOR } from './navbar'

/** O que `GET /hub/corretor/negociacao/nova` devolve (NovaNegociacaoOutputSchema, na API). */
interface NovaNegociacaoLida {
	clienteId: string
	cliente: string
	opcoes: {
		interesseId: string
		/** Task 93: o interesse novo não tem unidade; tem a preferência de andar e o valor do prédio. */
		unidadeId: string | null
		preferenciaAndar?: string | null
		unidade: string
		andar: number | null
		quartos: number | null
		metragem: string | null
		valor: string | null
		disponivel: boolean
		motivo: string | null
	}[]
}

/** "4º andar · 76 m² · 3 quartos · R$ 334.000", ou "Térreo · R$ 281.000" sem unidade (task 93). */
const descrever = (o: NovaNegociacaoLida['opcoes'][number]) => {
	const andar = o.andar !== null ? `${o.andar}º andar` : rotuloDaPreferencia(o.preferenciaAndar)
	return [andar, detalheDoImovel(o)].filter(Boolean).join(' · ')
}

/** B07, com a B12 quando a unidade é bloqueada entre a tela e a confirmação. */
export function NovaNegociacaoConectada({
	iniciais,
	clienteId,
	interesseId = null,
}: {
	iniciais: string
	/** O `?cliente=` cru: sem ele, ou fora do formato de UUID, a tela não chama a API. */
	clienteId: string | null
	/** `?interesse=`: a linha clicada na B05. */
	interesseId?: string | null
}) {
	const [escolhido, setEscolhido] = useState<string | null>(null)
	const [confirmando, setConfirmando] = useState(false)
	const [tomada, setTomada] = useState<UnidadeTomadaProps | null>(null)
	const [erro, setErro] = useState<string | undefined>()

	const clienteDaTela = clienteDaUrl(clienteId)
	const leitura = useLeitura<NovaNegociacaoLida>(
		clienteDaTela ? `/hub/corretor/negociacao/nova?clienteId=${encodeURIComponent(clienteDaTela)}` : null,
	)
	const navbar = {
		ativa: 'clientes' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
		acao: { rotulo: 'Iniciar negociação', icone: Handshake },
	}
	const navbarSemCliente = { ...navbar, acao: { ...navbar.acao, desabilitado: true as const } }
	if (!clienteDaTela)
		return (
			<TelaHub navbar={navbarSemCliente}>
				<Painel titulo="Iniciar negociação" acao={{ rotulo: 'Ir para Clientes', href: '/dwhub/clientes' }}>
					<p className="dwhub-vazio">Escolha o cliente para iniciar a negociação.</p>
				</Painel>
			</TelaHub>
		)
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.B07}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { cliente, opcoes } = leitura.dados
	const marcado = unidadeMarcada(opcoes, escolhido, interesseId)
	const alvo = opcoes.find(o => o.interesseId === marcado)

	const confirmar = async () => {
		if (!alvo) return
		setConfirmando(true)
		setErro(undefined)
		try {
			const { id } = await chamarApi<{ id: string }>('/negociacoes', {
				metodo: 'POST',
				corpo: { interesseId: alvo.interesseId },
			})
			// negociação nova: o destino não tem leitura em cache para ficar velha
			navegar(`/dwhub/negociacoes/${id}`)
		} catch (falha) {
			/**
			 * A corrida que a B12 conta. A API não diz quem ganhou, então o bloco "quem ficou" sai
			 * vazio em vez de inventar um nome (lacuna registrada na spec). O resto das recusas vira
			 * texto na tela: antes o `throw` sumia calado (anexo B, item 2).
			 */
			if (!ehCorridaPelaUnidade(falha)) {
				/**
				 * O empreendimento saiu da venda: relida, a B07 já o mostra indisponível. A escolha se
				 * fixa no alvo antes: sem ela, a marcação cairia na primeira opção disponível (outra
				 * unidade que o corretor não escolheu) e o iniciar voltaria ligado. A releitura se espera,
				 * para o botão só soltar com a tela já atualizada.
				 */
				if (empreendimentoSaiuDaVenda(falha)) {
					setEscolhido(alvo.interesseId)
					// o texto só diz "lista atualizada" se a releitura deu certo; o erro entra depois dela
					const relida = await leitura.recarregarComResultado()
					setErro(mensagemDaNovaNegociacao(falha, cliente, relida))
					return
				}
				setErro(mensagemDaNovaNegociacao(falha, cliente))
				return
			}
			setTomada({
				unidade: alvo.unidade,
				explicacao: explicacaoDaCorrida(falha, cliente),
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
				aoAvisarCliente: () => navegar(`/dwhub/clientes/${clienteDaTela}`),
				// a unidade saiu do estoque: relida, a B07 já a mostra indisponível
				aoFechar: () => {
					setTomada(null)
					leitura.recarregar()
				},
			})
		} finally {
			setConfirmando(false)
		}
	}

	return (
		<>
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
					comUnidade: o.unidadeId !== null,
				}))}
				aoEscolher={id => {
					setEscolhido(id)
					setErro(undefined)
				}}
				aoVoltar={() => navegar('/dwhub/interesses')}
				aoConfirmar={confirmar}
			/>
			<ErroFlutuante texto={erro} />
		</>
	)
}
