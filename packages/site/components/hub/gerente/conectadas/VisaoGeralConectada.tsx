'use client'

import { useRef, useState } from 'react'
import { CANAL_DO_PEDIDO, TIPO_DO_PEDIDO, type TipoDoPedido } from '@/components/hub/gerente/rotulosDoPedido'
import { decidirSolicitacao } from '@/lib/hub/acoes'
import { useLeitura } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { tempoDesde } from '@/lib/hub/formatar'
import {
	CAMINHOS_DO_GERENTE,
	mensagemDoErroDaLiberacao,
	prazoDoPedido,
	subtituloDaVisaoGeral,
} from '@/lib/hub/gerente'
import { useAcao } from '@/lib/hub/useAcao'
import { usePreAprovacoesParaRevisar } from '../../corretor/conectadas/FilaDePreAprovacoesConectada'
import { useNovoLead } from '../../corretor/conectadas/useNovoLead'
import { EstadoDaTela } from '../../EstadoDaTela'
import { AutorizarAcesso, RecusarAcesso } from '../DecisaoDeAcesso'
import { acaoNovoLead, NAVBAR_DO_GERENTE } from '../navbar'
import { VisaoGeralGerente } from '../VisaoGeral'

/** O que `GET /hub/gerente/visao-geral` (pedido pelo apelido `/hub/dono/…` neste deploy) devolve (VisaoGeralGerenteOutputSchema, na API). */
interface VisaoGeralLida {
	equipe: { corretoresAtivos: number; correspondentesAtivos: number; convitesPendentes: number }
	liberacoes: {
		id: string
		negociacaoId: string
		cliente: string
		solicitante: string
		motivo: string
		criadaEm: Date
	}[]
	desistencias: { negociacaoId: string; cliente: string; corretor: string; motivo: string; avisadaEm: Date }[]
	pedidosDoTitular: {
		id: string
		titular: string | null
		ehLead: boolean
		tipo: TipoDoPedido
		canal: keyof typeof CANAL_DO_PEDIDO
		diasRestantes: number | null
		pausado: boolean
	}[]
}

/**
 * D01 ligada à API. A tela continua sem saber de onde o dado vem — ver `VisaoGeral.tsx`. Liberar e
 * recusar o acesso ao documento vão para `/solicitacoes/:id/aprovar|recusar`, como a A01 antiga.
 */
export function VisaoGeralGerenteConectada({ iniciais }: { iniciais: string }) {
	const leitura = useLeitura<VisaoGeralLida>(CAMINHOS_DO_GERENTE.visaoGeral)
	const [erro, setErro] = useState<string | undefined>()
	/** Autorizar duas vezes mandava duas aprovações (varredura de 28/09): uma decisão por vez. */
	const andamento = useAcao(mensagemDoErroDaLiberacao)
	/**
	 * A decisão esperando o diálogo (anexo B, P2 do N6): autorizar pedia um clique só, sem dizer o
	 * que libera, e recusar pedia o motivo num `window.prompt`.
	 */
	const [decidindo, setDecidindo] = useState<{
		id: string
		decisao: 'aprovar' | 'recusar'
		cliente: string
		solicitante: string
	} | null>(null)
	const [motivo, setMotivo] = useState('')
	const [erroDoDialogo, setErroDoDialogo] = useState<string | undefined>()
	/**
	 * Qual diálogo está aberto (`id:decisao`), lido quando a releitura volta: o 409 de um pedido caía no
	 * diálogo de outro aberto enquanto a fila era relida (review da PR E da task 101).
	 */
	const dialogoAberto = useRef<string | null>(null)
	const novoLead = useNovoLead(leitura.recarregar, true)
	const preAprovacoes = usePreAprovacoesParaRevisar()
	const navbar = {
		...NAVBAR_DO_GERENTE,
		ativa: 'visao-geral' as const,
		iniciais,
		acao: acaoNovoLead(novoLead.abrir),
	}
	if (leitura.estado !== 'pronta')
		return (
			<>
				<EstadoDaTela
					forma={ESQUELETO_DA_TELA.A01}
					navbar={navbar}
					erro={leitura.estado === 'erro' ? leitura.erro : undefined}
				/>
				{novoLead.dialogo}
			</>
		)

	const { equipe, liberacoes, desistencias, pedidosDoTitular } = leitura.dados
	const agora = new Date()

	function abrirDecisao(id: string, decisao: 'aprovar' | 'recusar') {
		const l = liberacoes.find(x => x.id === id)
		if (!l) return
		setErro(undefined)
		setErroDoDialogo(undefined)
		setMotivo('')
		dialogoAberto.current = `${id}:${decisao}`
		setDecidindo({ id, decisao, cliente: l.cliente, solicitante: l.solicitante })
	}

	function fecharDecisao() {
		dialogoAberto.current = null
		setDecidindo(null)
	}

	async function confirmarDecisao() {
		if (!decidindo) return
		const { id, decisao } = decidindo
		const chave = `${id}:${decisao}`
		setErroDoDialogo(undefined)
		// a releitura depois da falha roda dentro da ação: o primário segue ocupado até ela voltar (review da PR E da task 101)
		await andamento.executar(chave, async () => {
			try {
				const enviada = await decidirSolicitacao(
					id,
					decisao === 'aprovar' ? { tipo: 'aprovar' } : { tipo: 'recusar', motivo },
				)
				if (!enviada) return
				// fecha com a fila já relida: fechado antes, o pedido decidido seguia com os botões ligados
				await leitura.recarregar()
				fecharDecisao()
			} catch (falhou) {
				// já decidido ou sumido: a lista relida já não traz o pedido; o texto só promete a lista nova se ela veio
				const relida = await leitura.recarregarComResultado()
				// a recusa aparece no diálogo, onde a pessoa está olhando, e só se ele ainda é o deste pedido
				if (dialogoAberto.current === chave) setErroDoDialogo(mensagemDoErroDaLiberacao(falhou, relida))
			}
		})
	}

	const dialogo = decidindo && {
		cliente: decidindo.cliente,
		solicitante: decidindo.solicitante,
		enviando: andamento.ocupada === `${decidindo.id}:${decidindo.decisao}`,
		erro: erroDoDialogo,
		aoCancelar: fecharDecisao,
		aoConfirmar: confirmarDecisao,
	}

	return (
		<>
			<VisaoGeralGerente
				iniciais={iniciais}
				aoNovoLead={novoLead.abrir}
				preAprovacoes={preAprovacoes}
				subtitulo={subtituloDaVisaoGeral(liberacoes.length + desistencias.length + pedidosDoTitular.length)}
				equipe={{
					corretores: {
						valor: equipe.corretoresAtivos,
						detalhe:
							equipe.corretoresAtivos === 0 ? 'convide um corretor em Equipe' : 'com carteira de clientes',
					},
					correspondentes: {
						valor: equipe.correspondentesAtivos,
						detalhe:
							equipe.correspondentesAtivos === 0
								? 'convide um correspondente em Equipe'
								: 'atendendo processos de financiamento',
					},
					convites: {
						valor: equipe.convitesPendentes,
						detalhe: equipe.convitesPendentes === 0 ? 'nenhum esperando' : 'esperando o primeiro acesso',
					},
				}}
				liberacoes={liberacoes.map(l => ({
					id: l.id,
					titulo: l.cliente,
					detalhe: `Pedido por ${l.solicitante} · ${l.motivo}`,
					quando: tempoDesde(l.criadaEm, agora),
				}))}
				aoDecidirLiberacao={abrirDecisao}
				erro={erro ?? andamento.erro}
				decidindo={andamento.ocupada}
				desistencias={desistencias.map(d => ({
					id: d.negociacaoId,
					href: `/dwhub/negociacoes/${d.negociacaoId}`,
					titulo: d.cliente,
					detalhe: `Corretor ${d.corretor} · ${d.motivo}`,
					quando: tempoDesde(d.avisadaEm, agora),
				}))}
				pedidosDoTitular={pedidosDoTitular.map(p => {
					const { prazo, tomDoPrazo } = prazoDoPedido(p)
					return {
						id: p.id,
						href: `/dwhub/pedidos-do-titular/${p.id}`,
						titulo: `${p.titular ?? 'Titular sem nome'}${p.ehLead ? ' · lead' : ''}`,
						detalhe: `${TIPO_DO_PEDIDO[p.tipo]} · ${CANAL_DO_PEDIDO[p.canal]}`,
						quando: prazo,
						urgente: tomDoPrazo === 'urgente',
					}
				})}
				sobreposicao={
					dialogo ? (
						decidindo?.decisao === 'recusar' ? (
							<RecusarAcesso {...dialogo} motivo={motivo} aoMudarMotivo={setMotivo} />
						) : (
							<AutorizarAcesso {...dialogo} />
						)
					) : null
				}
			/>
			{novoLead.dialogo}
		</>
	)
}
