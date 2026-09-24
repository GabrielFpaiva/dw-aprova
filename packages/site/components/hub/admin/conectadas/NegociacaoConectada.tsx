'use client'

import { CircleArrowRight } from 'lucide-react'
import { useState } from 'react'
import { decidirSolicitacao } from '@/lib/hub/acoes'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { mensagemDoErro } from '@/lib/hub/errosDaNegociacao'
import { data, diaMes, dinheiro, iniciais as iniciaisDe, tempoDesde } from '@/lib/hub/formatar'
import { CancelarNegociacao } from '../../corretor/DialogosDaNegociacao'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { SituacaoNegociacao } from '../../etapas'
import { Negociacao } from '../Negociacao'
import { type PassoDaJornada, TITULO_DO_PASSO } from './jornada'

/** O que `GET /hub/admin/negociacoes/:id` devolve (DetalheDaNegociacaoOutputSchema, na API). */
interface DetalheLido {
	negociacao: {
		id: string
		cliente: string
		unidade: string
		corretor: string
		valor: string
		situacao: SituacaoNegociacao
		iniciadaEm: Date
	}
	jornada: {
		passo: PassoDaJornada
		estado: 'feito' | 'atual' | 'futuro'
		em: Date | null
		detalhe: string | null
	}[]
	solicitacao: {
		id: string
		tipo: 'TROCA_DE_UNIDADE' | 'CANCELAMENTO'
		unidadeAtual: string
		unidadeNova: string | null
		motivo: string
		solicitante: string
		criadaEm: Date
	} | null
	unidade: {
		empreendimentoId: string
		empreendimento: string
		bloco: string
		numero: string
		andar: number
		quartos: number
		metragem: string
		desdeEm: Date
	}
}

/** "Vista Norte · T1 · 302" → "302". O aviso fala da unidade pelo número, como o pen. */
const numero = (unidade: string) => unidade.split(' · ').at(-1) ?? unidade

/**
 * A06 ligada à API. O erro das ações vai no aviso flutuante (fase 1E): antes, a rejeição do
 * "Avançar etapa" sumia calada. "Cancelar negociação" é do Dono — hoje o admin — só em
 * `CONTRATO_ASSINADO` (decisão 7a), pela mesma rota do corretor.
 */
export function NegociacaoConectada({ id, iniciais }: { id: string; iniciais: string }) {
	const leitura = useLeitura<DetalheLido>(`/hub/admin/negociacoes/${id}`)
	const [erro, setErro] = useState<string | undefined>()
	const [cancelando, setCancelando] = useState(false)
	const [motivo, setMotivo] = useState('')
	const [enviando, setEnviando] = useState(false)
	const [erroDoDialogo, setErroDoDialogo] = useState<string | undefined>()
	const navbar = {
		ativa: 'negociacoes' as const,
		iniciais,
		acao: { rotulo: 'Atualizar etapa', icone: CircleArrowRight },
	}
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const { negociacao: n, jornada, solicitacao: s, unidade: u } = leitura.dados
	const agora = new Date()

	async function avancar() {
		setErro(undefined)
		try {
			await chamarApi(`/negociacoes/${id}/etapa`, { metodo: 'PATCH', corpo: {} })
			leitura.recarregar()
		} catch (e) {
			setErro(mensagemDoErro(e))
		}
	}
	async function cancelar() {
		setEnviando(true)
		setErroDoDialogo(undefined)
		try {
			await chamarApi(`/negociacoes/${id}/cancelamento`, { metodo: 'POST', corpo: { motivo: motivo.trim() } })
			setCancelando(false)
			leitura.recarregar()
		} catch (e) {
			setErroDoDialogo(mensagemDoErro(e))
		} finally {
			setEnviando(false)
		}
	}
	async function decidir(solicitacaoId: string, decisao: 'aprovar' | 'recusar') {
		if (await decidirSolicitacao(solicitacaoId, decisao)) leitura.recarregar()
	}

	return (
		<Negociacao
			iniciaisUsuario={iniciais}
			negociacao={{
				titulo: `Negociação · ${n.cliente}`,
				iniciais: iniciaisDe(n.cliente),
				dados: `${n.unidade}  ·  ${dinheiro(n.valor)}  ·  iniciada em ${diaMes(n.iniciadaEm)} por ${n.corretor}`,
				situacao: n.situacao,
			}}
			etapas={jornada.map(p => ({
				titulo: TITULO_DO_PASSO[p.passo],
				detalhe: [p.em ? diaMes(p.em) : null, p.detalhe].filter(Boolean).join(' · ') || '—',
				estado: p.estado,
			}))}
			solicitacao={
				s
					? s.tipo === 'TROCA_DE_UNIDADE'
						? {
								id: s.id,
								titulo: 'Troca de unidade',
								detalhe: `De ${s.unidadeAtual} para ${s.unidadeNova}. Pedido por ${s.solicitante} ${tempoDesde(s.criadaEm, agora)}. Motivo: ${s.motivo}.`,
								aviso: `Aprovar libera a ${numero(s.unidadeAtual)} e bloqueia a ${numero(s.unidadeNova ?? '')} na mesma ação.`,
								rotuloAprovar: 'Aprovar troca',
							}
						: {
								id: s.id,
								titulo: 'Cancelamento',
								detalhe: `Pedido por ${s.solicitante} ${tempoDesde(s.criadaEm, agora)}. Motivo: ${s.motivo}.`,
								aviso: `Aprovar encerra a negociação e libera a ${numero(s.unidadeAtual)}.`,
								rotuloAprovar: 'Aprovar cancelamento',
							}
					: null
			}
			unidade={{
				href: `/dwhub/imoveis/${u.empreendimentoId}`,
				dados: [
					{ rotulo: 'Empreendimento', valor: u.empreendimento },
					{ rotulo: 'Unidade', valor: `${u.bloco} · ${u.numero} · ${u.andar}º andar` },
					{ rotulo: 'Metragem', valor: `${Number(u.metragem)} m² · ${u.quartos} quartos` },
					{ rotulo: 'Bloqueada desde', valor: data(u.desdeEm) },
				],
			}}
			aoDecidir={decidir}
			aoAvancar={avancar}
			podeCancelar={n.situacao === 'CONTRATO_ASSINADO'}
			aoCancelar={() => {
				setMotivo('')
				setErroDoDialogo(undefined)
				setCancelando(true)
			}}
			sobreposicao={
				<>
					{cancelando ? (
						<CancelarNegociacao
							subtitulo={`${n.cliente} · ${n.unidade}`}
							motivo={motivo}
							enviando={enviando}
							erro={erroDoDialogo}
							aoMudarMotivo={setMotivo}
							aoVoltar={() => setCancelando(false)}
							aoConfirmar={cancelar}
						/>
					) : null}
					{erro ? (
						<p className="dwhub-erro dwhub-erro-flutuante" role="alert">
							{erro}
						</p>
					) : null}
				</>
			}
		/>
	)
}
