'use client'

import { CircleArrowRight } from 'lucide-react'
import { useRef, useState } from 'react'
import { acoesDaNegociacao, type EtapaDaNegociacao, textoSemProcesso } from '@/lib/hub/acoesDaNegociacao'
import { baixarArquivo, chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import { mensagemDoErro } from '@/lib/hub/errosDaNegociacao'
import { diaMes, dinheiro, iniciais as iniciaisDe, tempoDesde } from '@/lib/hub/formatar'
import { pendente } from '@/lib/hub/pendencias'
import { nomeDoPdfDaSimulacao, type SimulacaoNoPainel, simulacaoPronta } from '@/lib/hub/simulacao'
import { AvisarDesistencia, CancelarNegociacao, TrocarUnidade } from '../../DialogosDaNegociacao'
import { NOME_DO_DOCUMENTO } from '../../dono/conectadas/documentos'
import { EstadoDaTela, EstadoNaAba } from '../../EstadoDaTela'
import { ETAPA_BANCARIA, type EtapaBancaria, rotuloNoCabecalho, SITUACAO_NEGOCIACAO } from '../../etapas'
import type { PassoLinhaDoTempo } from '../../LinhaDoTempo'
import { AvisoEmConstrucao } from '../../perfil/EmConstrucao'
import type { AbaDaNegociacao } from '../Negociacao'
import { NegociacaoDoCorretor } from '../Negociacao'
import { NAVBAR_DO_CORRETOR } from './navbar'

type Passo = { passo: string; estado: 'feito' | 'atual' | 'futuro'; em: Date | null; detalhe: string | null }

/** O que `GET /hub/corretor/negociacoes/:id` devolve (NegociacaoDoCorretorOutputSchema, na API). */
interface NegociacaoLida {
	negociacao: {
		id: string
		clienteId: string
		cliente: string
		unidade: string
		valor: string
		situacao: keyof typeof SITUACAO_NEGOCIACAO
		iniciadaEm: Date
	}
	/** A etapa crua: os botões dependem dela, e a `situacao` some sob um pedido antigo. */
	etapa: EtapaDaNegociacao
	/** Completo, para o WhatsApp. */
	telefone: string | null
	jornada: Passo[]
	unidade: { empreendimento: string; bloco: string; numero: string }
	financiamento: {
		processoId: string
		correspondente: string | null
		etapa: EtapaBancaria
		parcelaEstimada: string | null
		entrada: string | null
		atualizadoEm: Date
		/** A vigente; "Ver PDF" e "Baixar PDF" vão por ela. */
		simulacao: SimulacaoNoPainel | null
		inconformidade: { retornoId: string; texto: string; criadaEm: Date } | null
	} | null
	pendencia: { documentoId: string; criadaPor: string | null; criadaEm: Date; texto: string } | null
	documentacaoQueFalta: string[]
}

/** Os títulos que o pen dá a cada passo da jornada. */
/** `RENDA` não é documento: a API a põe na lista porque a sinalização recusa sem ela (B09, "Declarar renda"). */
const nomeDoQueFalta = (tipo: string) =>
	tipo === 'RENDA' ? 'a renda do cliente (declarar)' : (NOME_DO_DOCUMENTO[tipo] ?? tipo)

const TITULO: Record<string, string> = {
	INTERESSE_RECEBIDO: 'Interesse recebido',
	CONTATO_REALIZADO: 'Contato realizado',
	VISITA_AGENDADA: 'Visita agendada',
	UNIDADE_ESCOLHIDA: 'Cliente escolheu a unidade',
	NEGOCIACAO_INICIADA: 'Negociação iniciada',
	FINANCIAMENTO: 'Financiamento em andamento',
	CONTRATO_ASSINADO: 'Contrato assinado',
	IMOVEL_ENTREGUE: 'Imóvel entregue',
}

type Aberto = 'trocar' | 'cancelar' | 'avisar' | null

/** B08 ligada à API. */
export function NegociacaoDoCorretorConectada({
	iniciais,
	id,
	embutido = false,
	soFinanciamento = false,
	aoAnexarDocumentos,
	aoMudar,
}: {
	iniciais: string
	id: string
	/** Dentro da aba Negociação do cliente (B16, teste de 28/09): sem moldura de página. */
	embutido?: boolean
	/** Na aba Financiamento do cliente: só o bloco do financiamento. */
	soFinanciamento?: boolean
	/** Dentro do cliente, "Anexar documentos" troca para a aba Documentos em vez de sair da tela. */
	aoAnexarDocumentos?: () => void
	/** Avisa a tela do cliente que a negociação mudou, para ela reler o próximo passo. */
	aoMudar?: () => void
}) {
	const [aba, setAba] = useState<AbaDaNegociacao>('JORNADA')
	const leitura = useLeitura<NegociacaoLida>(`/hub/corretor/negociacoes/${id}`)
	const [aberto, setAberto] = useState<Aberto>(null)
	const [motivo, setMotivo] = useState('')
	const [enviando, setEnviando] = useState(false)
	const [erro, setErro] = useState<string | undefined>()
	const [empreendimentoId, setEmpreendimentoId] = useState<string | null>(null)
	const [unidadeNovaId, setUnidadeNovaId] = useState<string | null>(null)
	/** A ação do financiamento em curso; a ref trava o segundo clique no mesmo tick. */
	const [emCurso, setEmCurso] = useState<'aceite' | 'contrato' | 'sinalizacao' | 'correcao' | null>(null)
	const financiamentoEmVoo = useRef(false)
	const enviandoFinanciamento = emCurso !== null
	const [erroDaTela, setErroDaTela] = useState<string | undefined>()

	/**
	 * As duas ações da 1D, sem diálogo: o erro vai no aviso flutuante. Um 409 quer dizer que a tela
	 * estava velha, e ela recarrega junto com o aviso.
	 */
	async function agirNoFinanciamento(caminho: string, metodo: 'POST' | 'PATCH' = 'POST') {
		if (financiamentoEmVoo.current) return
		financiamentoEmVoo.current = true
		setEmCurso(
			caminho.endsWith('/aceite')
				? 'aceite'
				: caminho.endsWith('/contrato-assinado')
					? 'contrato'
					: caminho.endsWith('/resolucao')
						? 'correcao'
						: 'sinalizacao',
		)
		setErroDaTela(undefined)
		try {
			await chamarApi(caminho, { metodo, corpo: {} })
			// o botão gira até a etapa nova estar na tela
			await leitura.recarregar()
			aoMudar?.()
		} catch (e) {
			setErroDaTela(mensagemDoErro(e))
			if (e instanceof ErroDaApi && e.status === 409) await leitura.recarregar()
		} finally {
			financiamentoEmVoo.current = false
			setEmCurso(null)
		}
	}
	const [abrindoPdf, setAbrindoPdf] = useState(false)
	/**
	 * O PDF da simulação (spec da simulação por PDF, §4): `POST /simulacoes/:id/pdf`, sem finalidade
	 * e sem carimbo, e mesmo assim auditado. "Ver" abre numa aba; a aba nasce antes do `await`, senão
	 * o navegador a trata como pop-up.
	 */
	async function abrirPdf(simulacao: SimulacaoNoPainel, modo: 'ver' | 'baixar') {
		if (abrindoPdf) return
		setAbrindoPdf(true)
		setErroDaTela(undefined)
		const aba = modo === 'ver' ? window.open('', '_blank') : null
		try {
			const url = URL.createObjectURL(await baixarArquivo(`/simulacoes/${simulacao.id}/pdf`, {}))
			if (aba) aba.location.href = url
			else {
				const link = document.createElement('a')
				link.href = url
				link.download = nomeDoPdfDaSimulacao(simulacao)
				link.click()
			}
			setTimeout(() => URL.revokeObjectURL(url), 60_000)
		} catch (e) {
			aba?.close()
			setErroDaTela(mensagemDoErro(e))
		} finally {
			setAbrindoPdf(false)
		}
	}
	/** As rotas que o corretor já lê (B10), só com o diálogo da troca aberto. */
	const empreendimentos = useLeitura<{ empreendimentos: { id: string; nome: string; publicado: boolean }[] }>(
		aberto === 'trocar' ? '/hub/admin/imoveis' : null,
	)
	const unidades = useLeitura<{ unidades: { id: string; bloco: string; numero: string }[] }>(
		aberto === 'trocar' && empreendimentoId
			? `/hub/admin/imoveis/${empreendimentoId}?estado=DISPONIVEL`
			: null,
	)

	function abrir(qual: Exclude<Aberto, null>) {
		setAberto(qual)
		setMotivo('')
		setErro(undefined)
		setEmpreendimentoId(null)
		setUnidadeNovaId(null)
	}

	async function enviar(caminho: string, corpo: Record<string, string>) {
		setEnviando(true)
		setErro(undefined)
		try {
			await chamarApi(caminho, { metodo: 'POST', corpo })
			setAberto(null)
			leitura.recarregar()
			aoMudar?.()
		} catch (e) {
			setErro(mensagemDoErro(e))
		} finally {
			setEnviando(false)
		}
	}
	const navbar = {
		ativa: 'clientes' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
		acao: { rotulo: 'Atualizar etapa', icone: CircleArrowRight },
	}
	if (leitura.estado !== 'pronta')
		return embutido ? (
			<EstadoNaAba erro={leitura.estado === 'erro' ? leitura.erro : undefined} />
		) : (
			<EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />
		)

	const { negociacao, jornada, financiamento, pendencia, telefone } = leitura.dados
	const agora = new Date()
	const situacao = rotuloNoCabecalho(negociacao.situacao, SITUACAO_NEGOCIACAO[negociacao.situacao])

	const passos: PassoLinhaDoTempo[] = jornada.map(p => ({
		titulo: TITULO[p.passo] ?? p.passo,
		detalhe: [p.em ? diaMes(p.em) : null, p.detalhe].filter(Boolean).join(' · ') || '—',
		estado: p.estado,
	}))

	const subtitulo = `${negociacao.cliente} · ${negociacao.unidade}`
	const comMotivo = {
		subtitulo,
		motivo,
		enviando,
		erro,
		aoMudarMotivo: setMotivo,
		aoVoltar: () => setAberto(null),
	}
	const dialogo =
		aberto === 'trocar' ? (
			<TrocarUnidade
				{...comMotivo}
				subtitulo={`Hoje: ${negociacao.unidade}`}
				empreendimentos={
					empreendimentos.estado === 'pronta'
						? empreendimentos.dados.empreendimentos.filter(e => e.publicado)
						: []
				}
				empreendimentoId={empreendimentoId}
				unidades={
					unidades.estado === 'pronta'
						? unidades.dados.unidades.map(u => ({ id: u.id, rotulo: `${u.bloco} · ${u.numero}` }))
						: []
				}
				unidadeNovaId={unidadeNovaId}
				carregandoEmpreendimentos={empreendimentos.estado === 'carregando'}
				carregandoUnidades={Boolean(empreendimentoId) && unidades.estado === 'carregando'}
				erroDasListas={
					empreendimentos.estado === 'erro' || unidades.estado === 'erro'
						? 'Não deu para carregar as unidades. Feche e abra de novo.'
						: undefined
				}
				aoEscolherEmpreendimento={escolhido => {
					setEmpreendimentoId(escolhido || null)
					setUnidadeNovaId(null)
				}}
				aoEscolherUnidade={escolhida => setUnidadeNovaId(escolhida || null)}
				aoConfirmar={() =>
					unidadeNovaId &&
					enviar(`/negociacoes/${id}/troca-de-unidade`, { unidadeNovaId, motivo: motivo.trim() })
				}
			/>
		) : aberto === 'cancelar' ? (
			<CancelarNegociacao
				{...comMotivo}
				aoConfirmar={() => enviar(`/negociacoes/${id}/cancelamento`, { motivo: motivo.trim() })}
			/>
		) : aberto === 'avisar' ? (
			<AvisarDesistencia
				{...comMotivo}
				aoConfirmar={() => enviar(`/negociacoes/${id}/aviso-de-desistencia`, { motivo: motivo.trim() })}
			/>
		) : null

	return (
		<NegociacaoDoCorretor
			iniciais={iniciais}
			cliente={{ iniciais: iniciaisDe(negociacao.cliente), nome: negociacao.cliente }}
			etapa={situacao}
			dados={`${negociacao.unidade}  ·  ${dinheiro(negociacao.valor)}  ·  negociação iniciada em ${diaMes(negociacao.iniciadaEm)}`}
			abaAtiva={aba}
			passos={passos}
			// "Trocar" o correspondente some para o corretor: redistribuir é do administrador.
			financiamento={
				financiamento
					? [
							{ rotulo: 'Correspondente', valor: financiamento.correspondente ?? '—' },
							{
								rotulo: 'Situação',
								valor: simulacaoPronta(financiamento)
									? 'Simulação pronta'
									: rotuloNoCabecalho(financiamento.etapa, ETAPA_BANCARIA[financiamento.etapa]).rotulo,
							},
							{
								rotulo: 'Parcela estimada',
								valor: financiamento.parcelaEstimada ? dinheiro(financiamento.parcelaEstimada) : '—',
							},
							{
								rotulo: 'Entrada',
								valor: financiamento.entrada ? dinheiro(financiamento.entrada) : '—',
							},
							{
								rotulo: 'Última atualização',
								valor: `${diaMes(financiamento.atualizadoEm)} · ${tempoDesde(financiamento.atualizadoEm, agora)}`,
							},
						]
					: null
			}
			pendencia={
				pendencia
					? {
							subtitulo: `Criada por ${pendencia.criadaPor ?? 'o correspondente'} ${tempoDesde(pendencia.criadaEm, agora)}`,
							texto: pendencia.texto,
						}
					: null
			}
			semProcesso={textoSemProcesso(leitura.dados.etapa)}
			acoes={acoesDaNegociacao(leitura.dados)}
			dicaDesligado={mensagemDoErro(new ErroDaApi(409, 'PEDIDO_ANTIGO_PENDENTE'))}
			telefone={telefone}
			aoTrocar={() => abrir('trocar')}
			aoCancelar={() => abrir('cancelar')}
			aoAvisarDesistencia={() => abrir('avisar')}
			documentosQueFaltam={leitura.dados.documentacaoQueFalta.map(nomeDoQueFalta)}
			aoAnexarDocumentos={
				aoAnexarDocumentos ??
				(() => {
					window.location.href = `/dwhub/clientes/${negociacao.clienteId}/documentos`
				})
			}
			embutido={embutido}
			soFinanciamento={soFinanciamento}
			aoSinalizarDocumentacao={() => agirNoFinanciamento(`/negociacoes/${id}/documentacao-anexada`)}
			inconformidade={
				financiamento?.inconformidade
					? {
							subtitulo: `Pedida pelo correspondente ${tempoDesde(financiamento.inconformidade.criadaEm, agora)}`,
							texto: financiamento.inconformidade.texto,
						}
					: null
			}
			aoAceitarSimulacao={() =>
				financiamento && agirNoFinanciamento(`/processos-caixa/${financiamento.processoId}/aceite`)
			}
			aoMarcarCorrigido={() =>
				financiamento?.inconformidade &&
				agirNoFinanciamento(
					`/processos-caixa/${financiamento.processoId}/retornos/${financiamento.inconformidade.retornoId}/resolucao`,
					'PATCH',
				)
			}
			aoRegistrarContrato={() =>
				financiamento && agirNoFinanciamento(`/processos-caixa/${financiamento.processoId}/contrato-assinado`)
			}
			enviandoFinanciamento={enviandoFinanciamento}
			financiamentoEmCurso={emCurso}
			pdfDaSimulacao={
				financiamento?.simulacao?.temPdf
					? {
							abrindo: abrindoPdf,
							aoVer: () => financiamento.simulacao && abrirPdf(financiamento.simulacao, 'ver'),
							aoBaixar: () => financiamento.simulacao && abrirPdf(financiamento.simulacao, 'baixar'),
						}
					: undefined
			}
			erro={erroDaTela}
			dialogo={dialogo}
			aoTrocarAba={setAba}
			aoAnexar={() => {
				window.location.href = `/dwhub/clientes/${negociacao.clienteId}/documentos`
			}}
			aoAtualizarEtapa={
				leitura.dados.etapa === 'CONTRATO_ASSINADO' ? pendente('registrar-entrega-do-imovel') : undefined
			}
			dicaDaEtapa={
				leitura.dados.etapa === 'IMOVEL_ENTREGUE'
					? 'O imóvel já foi entregue'
					: leitura.dados.etapa === 'CANCELADA'
						? 'A negociação já foi encerrada'
						: undefined
			}
			conteudoDaAba={aba === 'JORNADA' ? undefined : <AvisoEmConstrucao id="abas-da-negociacao" />}
		/>
	)
}
