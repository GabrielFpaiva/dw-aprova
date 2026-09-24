import { CircleArrowRight, CircleX, Paperclip, Repeat, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import type { EstadoDoBotao } from '@/lib/hub/acoesDaNegociacao'
import { Abas } from '../Abas'
import { Botao } from '../Botao'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { CabecalhoEntidade } from '../CabecalhoEntidade'
import { Colunas } from '../Colunas'
import { LinhaDoTempo, type PassoLinhaDoTempo } from '../LinhaDoTempo'
import { ListaDados } from '../ListaDados'
import { Painel } from '../Painel'
import { Selo, type TomSelo } from '../Selo'
import { TelaHub } from '../TelaHub'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'

export type AbaDaNegociacao = 'JORNADA' | 'DOCUMENTOS' | 'FINANCIAMENTO' | 'VISITAS' | 'HISTORICO'

export interface NegociacaoDoCorretorProps {
	iniciais: string
	cliente: { iniciais: string; nome: string }
	etapa: { rotulo: string; tom: TomSelo }
	/** "Reserva do Vale · T2 · 704  ·  R$ 342.000  ·  negociação iniciada em 18/08" */
	dados: string
	abaAtiva: AbaDaNegociacao
	contagem: { documentos: number; visitas: number }
	passos: PassoLinhaDoTempo[]
	/** O que o correspondente registrou; null enquanto não há processo aberto. */
	financiamento: { rotulo: string; valor: string }[] | null
	/** A pendência aberta com o corretor; null quando não há. */
	pendencia: { subtitulo: string; texto: string } | null
	/** Os botões pela etapa crua (`acoesDaNegociacao`, fase 1E, decisão 13). */
	acoes: { trocar: EstadoDoBotao; cancelar: EstadoDoBotao; avisarDesistencia: boolean }
	/** A dica do botão desligado: há pedido antigo esperando o administrador. */
	dicaDesligado?: string
	/** Completo, para o WhatsApp; sem ele, não há botão. */
	telefone: string | null
	aoTrocarAba?: (aba: AbaDaNegociacao) => void
	aoTrocar?: () => void
	aoCancelar?: () => void
	aoAvisarDesistencia?: () => void
	aoAnexar?: () => void
	/** O diálogo aberto, desenhado por cima da tela (TEUzt, wJ9yy, dpig6). */
	dialogo?: ReactNode
}

const ABAS: { id: AbaDaNegociacao; rotulo: string }[] = [
	{ id: 'JORNADA', rotulo: 'Jornada' },
	{ id: 'DOCUMENTOS', rotulo: 'Documentos' },
	{ id: 'FINANCIAMENTO', rotulo: 'Financiamento' },
	{ id: 'VISITAS', rotulo: 'Visitas' },
	{ id: 'HISTORICO', rotulo: 'Histórico' },
]

/** B08 · Corretor — negociação (P8i5D; em contrato assinado, XHcq3). */
export function NegociacaoDoCorretor(props: NegociacaoDoCorretorProps) {
	return (
		<TelaHub
			navbar={{
				...NAVBAR_DO_CORRETOR,
				ativa: 'negociacoes',
				iniciais: props.iniciais,
				temNotificacao: true,
				acao: { rotulo: 'Atualizar etapa', icone: CircleArrowRight },
			}}
		>
			<CabecalhoEntidade
				iniciais={props.cliente.iniciais}
				nome={props.cliente.nome}
				selo={<Selo tom={props.etapa.tom}>{props.etapa.rotulo}</Selo>}
				dados={props.dados}
			>
				<BotaoWhatsApp telefone={props.telefone} />
				{props.acoes.trocar === 'oculto' ? null : (
					<span title={props.acoes.trocar === 'desligado' ? props.dicaDesligado : undefined}>
						<Botao
							variante="secundario"
							icone={Repeat}
							desabilitado={props.acoes.trocar === 'desligado'}
							aoClicar={props.aoTrocar}
						>
							Trocar unidade
						</Botao>
					</span>
				)}
				{props.acoes.cancelar === 'oculto' ? null : (
					<span title={props.acoes.cancelar === 'desligado' ? props.dicaDesligado : undefined}>
						<Botao
							variante="secundario"
							icone={CircleX}
							desabilitado={props.acoes.cancelar === 'desligado'}
							aoClicar={props.aoCancelar}
						>
							Cancelar negociação
						</Botao>
					</span>
				)}
				{props.acoes.avisarDesistencia ? (
					<Botao variante="secundario" icone={TriangleAlert} aoClicar={props.aoAvisarDesistencia}>
						Avisar o Dono que o cliente quer desistir
					</Botao>
				) : null}
			</CabecalhoEntidade>
			<Abas
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaDaNegociacao)}
				abas={ABAS.map(aba => ({
					...aba,
					contagem:
						aba.id === 'DOCUMENTOS'
							? props.contagem.documentos
							: aba.id === 'VISITAS'
								? props.contagem.visitas
								: undefined,
				}))}
			/>
			<Colunas
				larguraLateral={400}
				lateral={
					<>
						<Painel titulo="Financiamento" subtitulo="O que o correspondente registrou">
							{props.financiamento ? (
								<ListaDados dados={props.financiamento} />
							) : (
								<p className="dwhub-estado" role="status">
									O correspondente ainda não abriu o processo na Caixa.
								</p>
							)}
						</Painel>
						{props.pendencia ? (
							<Painel titulo="Pendência com você" subtitulo={props.pendencia.subtitulo}>
								<div className="dwhub-pendencia">
									<p>{props.pendencia.texto}</p>
									<Botao variante="primario" icone={Paperclip} aoClicar={props.aoAnexar}>
										Anexar documento
									</Botao>
								</div>
							</Painel>
						) : null}
					</>
				}
			>
				<Painel
					titulo="Etapa comercial"
					subtitulo="Você atualiza o lado comercial · a Caixa é com o correspondente"
					preencher
				>
					<LinhaDoTempo passos={props.passos} />
				</Painel>
			</Colunas>
			{props.dialogo}
		</TelaHub>
	)
}
