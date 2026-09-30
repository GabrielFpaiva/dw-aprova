'use client'

import { useState } from 'react'
import { type AnotacaoLida, comAnotacoes } from '@/lib/hub/anotacao'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { mensagemDoErro } from '@/lib/hub/errosDaNegociacao'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { data, diaMes, dinheiro, iniciais as iniciaisDe, percentual } from '@/lib/hub/formatar'
import { CancelarNegociacao } from '../../DialogosDaNegociacao'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { SituacaoNegociacao } from '../../etapas'
import { Negociacao } from '../Negociacao'
import { NAVBAR_DO_GERENTE } from '../navbar'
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
	/** As etapas personalizadas (task 67); a API de antes não manda o campo. O Gerente lê, não escreve. */
	anotacoes?: AnotacaoLida[]
	/**
	 * A venda congelada no contrato (task 70): dinheiro e percentual em texto ("175000.00", "5.00").
	 * Nula antes do contrato; a API de antes não manda o campo.
	 */
	venda?: {
		vgv: string
		contratoAssinadoEm: Date
		comissaoPercentual: string | null
		comissao: string | null
	} | null
}

/** O painel "Venda" da A06: o VGV, a data do contrato e a comissão, como a API gravou. */
export function dadosDaVenda(venda: NonNullable<DetalheLido['venda']>): { rotulo: string; valor: string }[] {
	return [
		{ rotulo: 'VGV', valor: dinheiro(venda.vgv) },
		{ rotulo: 'Contrato assinado em', valor: data(venda.contratoAssinadoEm) },
		{
			rotulo: 'Comissão',
			valor:
				venda.comissao !== null && venda.comissaoPercentual !== null
					? `${dinheiro(venda.comissao)} · ${percentual(venda.comissaoPercentual)} do VGV`
					: 'Sem percentual definido na assinatura',
		},
	]
}

/**
 * A06 ligada à API, na visão do Gerente (D06): só leitura. "Cancelar negociação" é dele só em
 * `CONTRATO_ASSINADO` (decisão 7a), pela mesma rota do corretor.
 */
export function NegociacaoConectada({ id, iniciais }: { id: string; iniciais: string }) {
	const leitura = useLeitura<DetalheLido>(`/hub/admin/negociacoes/${id}`)
	const [cancelando, setCancelando] = useState(false)
	const [motivo, setMotivo] = useState('')
	const [enviando, setEnviando] = useState(false)
	const [erroDoDialogo, setErroDoDialogo] = useState<string | undefined>()
	const navbar = { ...NAVBAR_DO_GERENTE, ativa: 'clientes' as const, iniciais }
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A06}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { negociacao: n, jornada, unidade: u } = leitura.dados

	async function cancelar() {
		setEnviando(true)
		setErroDoDialogo(undefined)
		try {
			await chamarApi(`/negociacoes/${id}/cancelamento`, { metodo: 'POST', corpo: { motivo: motivo.trim() } })
			// fecha com a negociação já relida, cancelada
			await leitura.recarregar()
			setCancelando(false)
		} catch (e) {
			setErroDoDialogo(mensagemDoErro(e))
		} finally {
			setEnviando(false)
		}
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
			etapas={comAnotacoes(
				jornada.map(p => ({
					passo: {
						titulo: TITULO_DO_PASSO[p.passo],
						detalhe: [p.em ? diaMes(p.em) : null, p.detalhe].filter(Boolean).join(' · ') || '—',
						estado: p.estado,
					},
					em: p.em,
				})),
				leitura.dados.anotacoes,
			)}
			unidade={{
				href: `/dwhub/imoveis/${u.empreendimentoId}`,
				dados: [
					{ rotulo: 'Empreendimento', valor: u.empreendimento },
					{ rotulo: 'Unidade', valor: `${u.bloco} · ${u.numero} · ${u.andar}º andar` },
					{ rotulo: 'Metragem', valor: `${Number(u.metragem)} m² · ${u.quartos} quartos` },
					{
						// encerrada, a unidade já não está bloqueada por esta negociação
						rotulo:
							n.situacao === 'CANCELADA' || n.situacao === 'ENTREGUE'
								? 'Negociação desde'
								: 'Bloqueada desde',
						valor: data(u.desdeEm),
					},
				],
			}}
			venda={leitura.dados.venda ? dadosDaVenda(leitura.dados.venda) : undefined}
			podeCancelar={n.situacao === 'CONTRATO_ASSINADO'}
			aoCancelar={() => {
				setMotivo('')
				setErroDoDialogo(undefined)
				setCancelando(true)
			}}
			sobreposicao={
				cancelando ? (
					<CancelarNegociacao
						subtitulo={`${n.cliente} · ${n.unidade}`}
						motivo={motivo}
						enviando={enviando}
						erro={erroDoDialogo}
						aoMudarMotivo={setMotivo}
						aoVoltar={() => setCancelando(false)}
						aoConfirmar={cancelar}
					/>
				) : null
			}
		/>
	)
}
