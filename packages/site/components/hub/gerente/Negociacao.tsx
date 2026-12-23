import {
	CircleArrowLeft,
	CircleArrowRight,
	CircleCheck,
	CircleX,
	Landmark,
	TriangleAlert,
	Wrench,
} from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import type { ReactNode } from 'react'
import type { FinanceiroLido } from '@/lib/hub/financeiro'
import { navegar } from '@/lib/hub/navegacao'
import { Botao } from '../Botao'
import { CabecalhoEntidade } from '../CabecalhoEntidade'
import { Colunas } from '../Colunas'
import { rotuloNoCabecalho, type SituacaoNegociacao, situacaoDaNegociacao } from '../etapas'
import { LinhaDoTempo, type PassoLinhaDoTempo } from '../LinhaDoTempo'
import { ListaDados } from '../ListaDados'
import { Painel } from '../Painel'
import { PainelDoFinanceiro } from '../PainelDoFinanceiro'
import { Selo } from '../Selo'
import { TelaHub } from '../TelaHub'
import { NAVBAR_DO_GERENTE } from './navbar'

export interface NegociacaoProps {
	iniciaisUsuario: string
	negociacao: { titulo: string; iniciais: string; dados: string; situacao: SituacaoNegociacao }
	etapas: PassoLinhaDoTempo[]
	/** `semUnidade` (task 93): a negociação só tem o empreendimento e a preferência de andar. */
	unidade: { href: string; dados: { rotulo: string; valor: string }[]; semUnidade?: boolean }
	/**
	 * A venda congelada no contrato (task 70): VGV, data e comissão, já formatados. Ausente antes do
	 * contrato (e com a API de antes): o painel não aparece. O pen ainda não o desenha.
	 */
	venda?: { rotulo: string; valor: string }[]
	/** O Gerente só cancela em `CONTRATO_ASSINADO` (decisão 7a); nas outras etapas é do corretor. */
	podeCancelar?: boolean
	aoCancelar?: () => void
	/**
	 * Task 35: o aviso de desistência que o Gerente ainda não tratou, já em texto ("Marina Souza avisou em
	 * 22/09 que o cliente quer desistir: …"), acima da linha do tempo. Nulo sem aviso pendente.
	 */
	avisoDeDesistencia?: string | null
	/** Com o aviso pendente, "Manter venda" ao lado do "Cancelar negociação" (D06, D06.2). */
	podeManter?: boolean
	aoManter?: () => void
	/**
	 * O pós-conformidade (task 69), abaixo da unidade; sem ele (antes da conformidade, ou a API de antes),
	 * nada. A `acao` é o registro da próxima etapa, quando a API a oferece (`REGISTRAR_FINANCEIRO`).
	 */
	financeiro?: { lido: FinanceiroLido; acao?: { rotulo: string; aoClicar: () => void } } | null
	/**
	 * O "Avançar para…" e o "Voltar para…" da gerente (pedido da Jhulyenne, 21/12): cada um só com destino que a API
	 * oferece (`forcar` da leitura). Sem eles, os botões não aparecem.
	 */
	aoAvancarPara?: () => void
	aoVoltarPara?: () => void
	/**
	 * A correção aberta com o corretor no processo (segunda revisão da #441): o porquê do contrato que saiu do "Avançar
	 * para…", acima da linha do tempo, e o "Corrigido" que a fecha no lugar dele. Sem ela, nada.
	 */
	correcaoAberta?: { texto: string; aoMarcarCorrigido?: () => void; marcando?: boolean }
	/** O processo da Caixa desta negociação, que a gerente abre na C02 desde 21/12. */
	processoHref?: string
	/** O diálogo de cancelamento e o aviso de erro, por cima da tela. */
	sobreposicao?: ReactNode
	/** O aviso verde e o erro de uma ação, fora da animação dos diálogos. */
	avisos?: ReactNode
}

/**
 * O título do painel da unidade. "Unidade bloqueada" é o do pen, com a negociação em andamento;
 * cancelada, a unidade voltou ao estoque, e entregue, foi vendida (anexo B, P2 do N6).
 */
export function tituloDaUnidade(situacao: SituacaoNegociacao): string {
	if (situacao === 'CANCELADA') return 'Unidade devolvida ao estoque'
	if (situacao === 'ENTREGUE') return 'Unidade vendida'
	return 'Unidade bloqueada'
}

/**
 * A06 · Negociação vista pelo Gerente (D06, xU4S6; D06.1, R3Y4K): só leitura. Sem "Avançar etapa", que a
 * API recusa a ele, e "Cancelar negociação" só aparece quando `podeCancelar` (decisão 7a).
 */
export function Negociacao(props: NegociacaoProps) {
	const { negociacao } = props
	const situacao = rotuloNoCabecalho(negociacao.situacao, situacaoDaNegociacao(negociacao.situacao))
	return (
		<TelaHub navbar={{ ...NAVBAR_DO_GERENTE, ativa: 'clientes', iniciais: props.iniciaisUsuario }}>
			<CabecalhoEntidade
				iniciais={negociacao.iniciais}
				nome={negociacao.titulo}
				dados={negociacao.dados}
				selo={<Selo tom={situacao.tom}>{situacao.rotulo}</Selo>}
			>
				{props.processoHref ? (
					<Botao
						variante="secundario"
						icone={Landmark}
						aoClicar={() => navegar(props.processoHref as string)}
					>
						Ver processo de financiamento
					</Botao>
				) : null}
				{props.correcaoAberta?.aoMarcarCorrigido ? (
					<Botao
						variante="secundario"
						icone={Wrench}
						carregando={props.correcaoAberta.marcando}
						aoClicar={props.correcaoAberta.aoMarcarCorrigido}
					>
						Corrigido
					</Botao>
				) : null}
				{props.aoVoltarPara ? (
					<Botao variante="secundario" icone={CircleArrowLeft} aoClicar={props.aoVoltarPara}>
						Voltar para…
					</Botao>
				) : null}
				{props.aoAvancarPara ? (
					<Botao variante="secundario" icone={CircleArrowRight} aoClicar={props.aoAvancarPara}>
						Avançar para…
					</Botao>
				) : null}
				{props.podeManter ? (
					<Botao variante="secundario" icone={CircleCheck} aoClicar={props.aoManter}>
						Manter venda
					</Botao>
				) : null}
				{props.podeCancelar ? (
					<Botao variante="secundario" icone={CircleX} aoClicar={props.aoCancelar}>
						Cancelar negociação
					</Botao>
				) : null}
			</CabecalhoEntidade>
			<Colunas
				larguraLateral={420}
				lateral={
					<>
						<Painel
							titulo={
								props.unidade.semUnidade ? 'Imóvel da negociação' : tituloDaUnidade(negociacao.situacao)
							}
							acao={{ rotulo: 'Ver imóvel', href: props.unidade.href }}
						>
							<ListaDados dados={props.unidade.dados} />
						</Painel>
						{props.venda ? (
							<Painel titulo="Venda" subtitulo="Gravada na assinatura do contrato">
								<ListaDados dados={props.venda} />
							</Painel>
						) : null}
						{props.financeiro ? (
							<PainelDoFinanceiro financeiro={props.financeiro.lido} acao={props.financeiro.acao} />
						) : null}
					</>
				}
			>
				{props.avisoDeDesistencia ? (
					<p className="dwhub-regra" data-tom="warn">
						<TriangleAlert size={19} />
						<span>{props.avisoDeDesistencia}</span>
					</p>
				) : null}
				{props.correcaoAberta ? (
					<p className="dwhub-regra" data-tom="warn">
						<TriangleAlert size={19} />
						<span>{props.correcaoAberta.texto}</span>
					</p>
				) : null}
				<Painel titulo="Etapa comercial" subtitulo="Fluxo do interesse até a entrega do imóvel">
					<LinhaDoTempo passos={props.etapas} />
				</Painel>
			</Colunas>
			<AnimatePresence>{props.sobreposicao}</AnimatePresence>
			{props.avisos}
		</TelaHub>
	)
}
