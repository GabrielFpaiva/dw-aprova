import { CircleArrowRight, CircleX } from 'lucide-react'
import type { ReactNode } from 'react'
import { Aviso } from '../Aviso'
import { Botao } from '../Botao'
import { CabecalhoEntidade } from '../CabecalhoEntidade'
import { Colunas } from '../Colunas'
import { NAVBAR_DO_DONO } from '../dono/navbar'
import { rotuloNoCabecalho, SITUACAO_NEGOCIACAO, type SituacaoNegociacao } from '../etapas'
import { LinhaDoTempo, type PassoLinhaDoTempo } from '../LinhaDoTempo'
import { ListaDados } from '../ListaDados'
import { Painel } from '../Painel'
import { Selo } from '../Selo'
import { TelaHub } from '../TelaHub'

/** A solicitação de troca ou cancelamento que espera o administrador. Texto já montado. */
export interface SolicitacaoAberta {
	id: string
	/** "Troca de unidade" */
	titulo: string
	/** "De Vista Norte · T1 · 302 para … Motivo: …" */
	detalhe: string
	/** O efeito da aprovação sobre o estoque ("Aprovar libera a 302 e bloqueia a 610…"). */
	aviso: string
	/** "Aprovar troca" */
	rotuloAprovar: string
}

export interface NegociacaoProps {
	iniciaisUsuario: string
	negociacao: { titulo: string; iniciais: string; dados: string; situacao: SituacaoNegociacao }
	etapas: PassoLinhaDoTempo[]
	/** null quando não há solicitação pendente: o painel some. */
	solicitacao: SolicitacaoAberta | null
	unidade: { href: string; dados: { rotulo: string; valor: string }[] }
	aoDecidir?: (id: string, decisao: 'aprovar' | 'recusar') => void
	/** O Dono (hoje o admin) só cancela em `CONTRATO_ASSINADO` (decisão 7a); nas outras etapas é do corretor. */
	podeCancelar?: boolean
	aoCancelar?: () => void
	aoAvancar?: () => void
	/** O diálogo de cancelamento e o aviso de erro, por cima da tela. */
	sobreposicao?: ReactNode
	/**
	 * A mesma tela vista pelo Dono (D06, xU4S6; D06.1, R3Y4K): só leitura. Sem "Avançar etapa", que a
	 * API recusa a ele, e "Cancelar negociação" só aparece quando `podeCancelar` (decisão 7a).
	 */
	doDono?: boolean
}

/** A06 · Admin — negociação, detalhe (BPjFE); D06 · Dono, só leitura (xU4S6, R3Y4K). */
export function Negociacao(props: NegociacaoProps) {
	const { negociacao, solicitacao, doDono } = props
	const situacao = rotuloNoCabecalho(negociacao.situacao, SITUACAO_NEGOCIACAO[negociacao.situacao])
	const cancelar = (
		<Botao
			variante="secundario"
			icone={CircleX}
			desabilitado={!props.podeCancelar}
			aoClicar={props.aoCancelar}
		>
			Cancelar negociação
		</Botao>
	)
	return (
		<TelaHub
			navbar={
				doDono
					? { ...NAVBAR_DO_DONO, ativa: 'clientes', iniciais: props.iniciaisUsuario, temNotificacao: true }
					: {
							ativa: 'negociacoes',
							iniciais: props.iniciaisUsuario,
							temNotificacao: true,
							acao: { rotulo: 'Atualizar etapa', icone: CircleArrowRight },
						}
			}
		>
			<CabecalhoEntidade
				iniciais={negociacao.iniciais}
				nome={negociacao.titulo}
				dados={negociacao.dados}
				selo={<Selo tom={situacao.tom}>{situacao.rotulo}</Selo>}
			>
				{doDono ? (
					props.podeCancelar ? (
						cancelar
					) : null
				) : (
					<>
						{cancelar}
						<Botao variante="primario" icone={CircleArrowRight} aoClicar={props.aoAvancar}>
							Avançar etapa
						</Botao>
					</>
				)}
			</CabecalhoEntidade>
			<Colunas
				larguraLateral={420}
				lateral={
					<>
						{solicitacao ? (
							<Painel titulo="Solicitação aberta" subtitulo="Só o administrador decide" destaque="warn">
								<div className="dwhub-solicitacao">
									<h3>{solicitacao.titulo}</h3>
									<p>{solicitacao.detalhe}</p>
									<Aviso>{solicitacao.aviso}</Aviso>
									<div className="dwhub-solicitacao-acoes">
										<Botao variante="recusar" aoClicar={() => props.aoDecidir?.(solicitacao.id, 'recusar')}>
											Recusar
										</Botao>
										<Botao variante="aprovar" aoClicar={() => props.aoDecidir?.(solicitacao.id, 'aprovar')}>
											{solicitacao.rotuloAprovar}
										</Botao>
									</div>
								</div>
							</Painel>
						) : null}
						<Painel titulo="Unidade bloqueada" acao={{ rotulo: 'Ver imóvel', href: props.unidade.href }}>
							<ListaDados dados={props.unidade.dados} />
						</Painel>
					</>
				}
			>
				<Painel titulo="Etapa comercial" subtitulo="Fluxo do interesse até a entrega do imóvel">
					<LinhaDoTempo passos={props.etapas} />
				</Painel>
			</Colunas>
			{props.sobreposicao}
		</TelaHub>
	)
}
