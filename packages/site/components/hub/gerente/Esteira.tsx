import { CalendarDays, Handshake, type LucideIcon, Megaphone, Store, Tag, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { type CartaoNaTela, COLUNAS_DA_ESTEIRA, type ColunaDaEsteira } from '@/lib/hub/esteira'
import type { MudancaDeFiltros } from '@/lib/hub/filtrosNaUrl'
import { iniciais } from '@/lib/hub/formatar'
import { Avatar } from '../Avatar'
import { BarraDeFiltros, type DimensaoDoFiltro } from '../BarraDeFiltros'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { type OpcaoDoSeletor, Seletor } from '../Seletor'
import { TelaHub } from '../TelaHub'
import { AbasDeLeads } from './AbasDeLeads'
import { acaoNovoLead, NAVBAR_DO_GERENTE } from './navbar'

export interface ColunaDaTela {
	/** Quantas pessoas estão na coluna, contando as do "mais N". */
	agora: number
	/** "148 leads no mês" */
	noMes: string
	cartoes: CartaoNaTela[]
}

interface FiltroDaEsteira {
	escolhido: string | null
	opcoes: readonly OpcaoDoSeletor[]
}

export interface EsteiraProps {
	iniciais: string
	/** `AAAA-MM` e o rótulo dele ("dezembro de 2026"). */
	mes: OpcaoDoSeletor
	meses: readonly OpcaoDoSeletor[]
	/** As chaves são as da URL. */
	filtros: { corretor: FiltroDaEsteira; canal: FiltroDaEsteira }
	contratosNoMes: number
	meta: number | null
	parados: number
	colunas: Record<ColunaDaEsteira, ColunaDaTela>
	aoAbrirMais?: (coluna: ColunaDaEsteira) => void
	aoTrocarMes?: (mes: string) => void
	aoTrocarFiltros?: (mudancas: MudancaDeFiltros) => void
	aoLimparFiltros?: () => void
	aoNovoLead?: () => void
	/** O diálogo do novo lead, por cima da tela. */
	sobreposicao?: ReactNode
}

const TITULO: Record<ColunaDaEsteira, string> = {
	TRIAGEM: 'Triagem',
	CORRETOR: 'Corretor',
	VISITA: 'Visita',
	CREDITO: 'Crédito',
	CONTRATO: 'Contrato',
}

const ICONE_DA_ORIGEM: Record<CartaoNaTela['tipoDaOrigem'], LucideIcon> = {
	ANUNCIO: Megaphone,
	INDICACAO: Handshake,
	PLANTAO_LOJA: Store,
	OUTRA: Tag,
}

const semTroca = () => {}

/**
 * A esteira de leads da Gerente (task 130.1): em que etapa cada pessoa está e quem passou do prazo. O desenho é o
 * esboço aprovado na task, sem nó no pen. O cartão não abre nada até a folha do lead existir (130.3).
 */
export function Esteira(props: EsteiraProps) {
	const { corretor, canal } = props.filtros
	const dimensoes: DimensaoDoFiltro[] = [
		{
			chave: 'corretor',
			nome: 'Corretor',
			icone: Users,
			todos: 'Todos os corretores',
			ausente: 'Fora da equipe',
			...corretor,
		},
		{ chave: 'canal', nome: 'Origem', icone: Megaphone, todos: 'Toda origem', ...canal },
	]
	const filtrada = corretor.escolhido !== null || canal.escolhido !== null
	const semResultado = filtrada && COLUNAS_DA_ESTEIRA.every(coluna => props.colunas[coluna].agora === 0)

	return (
		<TelaHub
			navbar={{
				...NAVBAR_DO_GERENTE,
				ativa: 'leads',
				iniciais: props.iniciais,
				...(props.aoNovoLead ? { acao: acaoNovoLead(props.aoNovoLead) } : {}),
			}}
		>
			<Cabecalho titulo="Leads">
				<AbasDeLeads ativa="esteira" />
				<BarraDeFiltros
					dimensoes={dimensoes}
					aoTrocar={props.aoTrocarFiltros ?? semTroca}
					extra={
						<Seletor
							icone={CalendarDays}
							nome="Escolher o mês"
							rotulo={props.mes.rotulo}
							opcoes={props.meses}
							aoEscolher={id => props.aoTrocarMes?.(id)}
						/>
					}
				/>
			</Cabecalho>
			<dl className="dwhub-esteira-resumo">
				<div>
					<dt>Contratos no mês</dt>
					<dd>
						<strong>{props.contratosNoMes}</strong>
						{props.meta === null ? null : ` meta de ${props.meta}`}
					</dd>
				</div>
				<div>
					<dt>Parados além do prazo</dt>
					<dd>
						<strong data-urgente={props.parados > 0 || undefined}>{props.parados}</strong>
					</dd>
				</div>
			</dl>
			{semResultado ? (
				<div className="dwhub-estado-erro">
					<p className="dwhub-estado">Ninguém na esteira com esse filtro.</p>
					<Botao variante="secundario" aoClicar={props.aoLimparFiltros}>
						Limpar filtros
					</Botao>
				</div>
			) : (
				<section
					className="dwhub-esteira"
					aria-label="Etapas dos leads"
					// biome-ignore lint/a11y/noNoninteractiveTabindex: região rolável precisa receber foco para as setas do teclado
					tabIndex={0}
				>
					{COLUNAS_DA_ESTEIRA.map(coluna => (
						<ColunaNaTela
							key={coluna}
							coluna={coluna}
							dados={props.colunas[coluna]}
							aoAbrirMais={props.aoAbrirMais}
						/>
					))}
				</section>
			)}
			{props.sobreposicao}
		</TelaHub>
	)
}

export function ColunaNaTela({
	coluna,
	dados,
	aoAbrirMais,
}: {
	coluna: ColunaDaEsteira
	dados: ColunaDaTela
	aoAbrirMais?: (coluna: ColunaDaEsteira) => void
}) {
	const escondidos = dados.agora - dados.cartoes.length
	return (
		<section className="dwhub-esteira-coluna" aria-label={TITULO[coluna]}>
			<div className="dwhub-esteira-trilho" aria-hidden="true">
				{coluna === 'CONTRATO' ? <Telhado /> : <span className="dwhub-esteira-ponto" />}
			</div>
			<h2>
				{TITULO[coluna]} <strong>{dados.agora}</strong>
			</h2>
			<p className="dwhub-esteira-no-mes">{dados.noMes}</p>
			{dados.agora === 0 ? (
				<p className="dwhub-esteira-vazia">Ninguém aqui agora</p>
			) : (
				<ul className="dwhub-esteira-cartoes">
					{dados.cartoes.map(cartao => (
						<Cartao key={cartao.id} cartao={cartao} />
					))}
				</ul>
			)}
			{escondidos > 0 ? (
				<button type="button" className="dwhub-esteira-mais" onClick={() => aoAbrirMais?.(coluna)}>
					mais {escondidos}
					<span className="dwhub-sr"> em {TITULO[coluna]}</span>
				</button>
			) : null}
		</section>
	)
}

function Cartao({ cartao }: { cartao: CartaoNaTela }) {
	const Icone = ICONE_DA_ORIGEM[cartao.tipoDaOrigem]
	return (
		<li className="dwhub-esteira-cartao" data-tom={cartao.tom}>
			<h3>{cartao.nome}</h3>
			<p className="dwhub-esteira-situacao">{cartao.situacao}</p>
			<div className="dwhub-esteira-rodape">
				<Icone size={15} aria-hidden />
				<span className="dwhub-esteira-origem">{cartao.origem}</span>
				{cartao.corretor ? (
					<span role="img" aria-label={`Corretor: ${cartao.corretor}`} title={cartao.corretor}>
						<Avatar iniciais={iniciais(cartao.corretor)} tamanho={30} />
					</span>
				) : null}
			</div>
		</li>
	)
}

/** O telhado com a janela no fim da linha: a casa que o contrato entrega. */
function Telhado() {
	return (
		<svg className="dwhub-esteira-telhado" aria-hidden="true" width="86" height="30" viewBox="0 0 86 30">
			<path d="M0 27.5H4L43 3.5L82 27.5H86" />
			<path className="dwhub-esteira-janela" d="M37 16h5v5h-5zM44 16h5v5h-5zM37 23h5v5h-5zM44 23h5v5h-5z" />
		</svg>
	)
}
