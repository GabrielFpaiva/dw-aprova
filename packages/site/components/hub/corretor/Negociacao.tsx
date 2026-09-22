import { CircleArrowRight, CircleX, Paperclip, Repeat } from 'lucide-react'
import { Abas } from '../Abas'
import { Botao } from '../Botao'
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
	/** Desligado quando já existe pedido pendente — o domínio recusaria o segundo. */
	podePedir: boolean
	aoTrocarAba?: (aba: AbaDaNegociacao) => void
	aoPedirCancelamento?: () => void
	aoPedirTroca?: () => void
	aoAnexar?: () => void
}

const ABAS: { id: AbaDaNegociacao; rotulo: string }[] = [
	{ id: 'JORNADA', rotulo: 'Jornada' },
	{ id: 'DOCUMENTOS', rotulo: 'Documentos' },
	{ id: 'FINANCIAMENTO', rotulo: 'Financiamento' },
	{ id: 'VISITAS', rotulo: 'Visitas' },
	{ id: 'HISTORICO', rotulo: 'Histórico' },
]

/** B08 · Corretor — negociação (P8i5D). */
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
				<Botao
					variante="secundario"
					icone={CircleX}
					desabilitado={!props.podePedir}
					aoClicar={props.aoPedirCancelamento}
				>
					Pedir cancelamento
				</Botao>
				<Botao
					variante="secundario"
					icone={Repeat}
					desabilitado={!props.podePedir}
					aoClicar={props.aoPedirTroca}
				>
					Pedir troca de unidade
				</Botao>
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
		</TelaHub>
	)
}
