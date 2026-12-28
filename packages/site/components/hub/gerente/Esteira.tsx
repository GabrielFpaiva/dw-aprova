import {
	CalendarDays,
	Handshake,
	type LucideIcon,
	Megaphone,
	MessageCircle,
	Store,
	Tag,
	Users,
} from 'lucide-react'
import Link from 'next/link'
import { type ReactNode, useEffect, useRef } from 'react'
import { tempoDeResposta } from '@/lib/hub/duda'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import {
	CARTOES_DO_MAIS,
	type CartaoNaTela,
	COLUNAS_DA_ESTEIRA,
	type ColunaDaEsteira,
	type EtapaDaEsteira,
	RESPOSTAS_DA_DUDA,
	type TrafegoDaEsteira,
} from '@/lib/hub/esteira'
import type { MudancaDeFiltros } from '@/lib/hub/filtrosNaUrl'
import { iniciais } from '@/lib/hub/formatar'
import { trazerAAbaAVista } from '../Abas'
import { Avatar } from '../Avatar'
import { BarraDeFiltros, type DimensaoDoFiltro } from '../BarraDeFiltros'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { CarregandoARota } from '../Esqueleto'
import { FalhaDaLeitura } from '../EstadoDaTela'
import { type OpcaoDoSeletor, Seletor } from '../Seletor'
import { TelaHub } from '../TelaHub'
import { AbasDeLeads } from './AbasDeLeads'
import { ImagemDaCampanha } from './ImagemDaCampanha'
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

/** O que a tela mostra com ou sem a leitura: o título, as abas, os filtros, o mês e o diálogo. */
export interface MolduraDaEsteira {
	iniciais: string
	/** `AAAA-MM` e o rótulo dele ("dezembro de 2026"). */
	mes: OpcaoDoSeletor
	meses: readonly OpcaoDoSeletor[]
	/** As chaves são as da URL. */
	filtros: { corretor: FiltroDaEsteira; canal: FiltroDaEsteira }
	/** A etapa à vista até 900 px; acima, todas aparecem. */
	etapa: EtapaDaEsteira
	/** Corretor, origem ou mês passado: no celular os filtros ficam escondidos, e a tela avisa. */
	filtroAtivo: boolean
	aoTrocarEtapa?: (etapa: EtapaDaEsteira) => void
	/** Tira o corretor, a origem e o mês. */
	aoLimparTudo?: () => void
	aoTrocarMes?: (mes: string) => void
	aoTrocarFiltros?: (mudancas: MudancaDeFiltros) => void
	aoNovoLead?: () => void
	/** O diálogo do novo lead, por cima da tela. */
	sobreposicao?: ReactNode
}

export interface EsteiraProps extends MolduraDaEsteira {
	/** A primeira resposta no mês, em segundos (task 130.5). */
	dudaRespondeEm: number | null
	contratosNoMes: number
	meta: number | null
	parados: number
	/** As campanhas no ar (task 130.6); sem elas, a tela é só a das pessoas. */
	trafego?: TrafegoDaEsteira | null
	colunas: Record<ColunaDaEsteira, ColunaDaTela>
	aoAbrirMais?: (coluna: ColunaDaEsteira) => void
	aoLimparFiltros?: () => void
	/** Sem ele (ninguém a quem enviar), o botão não aparece. */
	aoEnviar?: (id: string) => void
}

/** Sem leitura: a falha, ou `null` enquanto ela corre. */
export interface EsteiraSemLeituraProps extends MolduraDaEsteira {
	erro: Error | null
}

const TITULO: Record<EtapaDaEsteira, string> = {
	TRAFEGO: 'Tráfego',
	DUDA: 'Duda',
	TRIAGEM: 'Triagem',
	CORRETOR: 'Corretor',
	VISITA: 'Visita',
	CREDITO: 'Crédito',
	CONTRATO: 'Contrato',
}

const ICONE_DA_ORIGEM: Record<CartaoNaTela['tipoDaOrigem'], LucideIcon> = {
	CONVERSA: MessageCircle,
	ANUNCIO: Megaphone,
	INDICACAO: Handshake,
	PLANTAO_LOJA: Store,
	OUTRA: Tag,
}

const semTroca = () => {}

/**
 * A esteira de leads da Gerente (task 130.1): em que etapa cada pessoa está e quem passou do prazo. O desenho é o
 * esboço aprovado na task, sem nó no pen. O cartão não abre nada até a folha do lead existir (130.3).
 * No celular, o da Triagem e o que está com a distribuição automática têm o "Enviar ao corretor" (130.2).
 * Sem leitura, só o miolo muda: a barra não remonta, e o filtro que falhou se desfaz ali.
 * Até 900 px (task 130.2), o CSS mostra uma etapa por vez, com a barra de etapas no lugar das abas e dos filtros.
 */
export function Esteira(props: EsteiraProps | EsteiraSemLeituraProps) {
	const { corretor, canal } = props.filtros
	const semLeitura = 'erro' in props
	const dimensoes: DimensaoDoFiltro[] = [
		{
			chave: 'corretor',
			nome: 'Corretor',
			icone: Users,
			todos: 'Todos os corretores',
			// sem leitura não há a equipe para comparar
			ausente: semLeitura ? 'Corretor escolhido' : 'Fora da equipe',
			...corretor,
		},
		{ chave: 'canal', nome: 'Origem', icone: Megaphone, todos: 'Toda origem', ...canal },
	]
	const acao = props.aoNovoLead && acaoNovoLead(props.aoNovoLead)

	return (
		<TelaHub
			navbar={{
				...NAVBAR_DO_GERENTE,
				ativa: 'leads',
				iniciais: props.iniciais,
				// sem leitura, a ação aparece desabilitada, como no `EstadoDaTela`
				acao: acao && semLeitura ? { ...acao, aoClicar: undefined, desabilitado: true } : acao,
			}}
		>
			<Cabecalho titulo="Leads" tituloFocavel>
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
			{props.filtroAtivo ? (
				<div className="dwhub-esteira-filtro">
					<p>Filtro ativo</p>
					<button
						type="button"
						className="dwhub-link"
						onClick={e => {
							// a linha some com o foco nela, que cairia no `body`; sem leitura não há etapas, e vai ao título
							const conteudo = e.currentTarget.closest('.dwhub-tela-conteudo')
							const alvo =
								conteudo?.querySelector<HTMLElement>('.dwhub-esteira-etapas > [aria-current]') ??
								conteudo?.querySelector<HTMLElement>('h1')
							alvo?.focus({ preventScroll: true })
							props.aoLimparTudo?.()
						}}
					>
						Limpar
					</button>
				</div>
			) : null}
			{!semLeitura ? (
				quadro(props)
			) : props.erro ? (
				<FalhaDaLeitura erro={props.erro} />
			) : (
				<CarregandoARota forma={ESQUELETO_DA_TELA.ESTEIRA} />
			)}
			{props.sobreposicao}
		</TelaHub>
	)
}

/** O resumo e as colunas. Sem hook: a `Esteira` a chama como função. */
function quadro(props: EsteiraProps) {
	const { corretor, canal } = props.filtros
	const filtrada = corretor.escolhido !== null || canal.escolhido !== null
	const semResultado = filtrada && COLUNAS_DA_ESTEIRA.every(coluna => props.colunas[coluna].agora === 0)
	return (
		<>
			<EtapasNaTela
				etapa={props.etapa}
				colunas={props.colunas}
				trafego={props.trafego}
				aoTrocar={props.aoTrocarEtapa}
			/>
			<dl className="dwhub-esteira-resumo">
				{props.trafego ? (
					<>
						<div>
							<dt>Investido em anúncios</dt>
							<dd>
								<strong>{props.trafego.investido}</strong>
							</dd>
						</div>
						<div>
							<dt>Custo por lead</dt>
							<dd>
								<strong>{props.trafego.custoPorLead}</strong>
							</dd>
						</div>
					</>
				) : null}
				<div>
					<dt>Duda responde em</dt>
					<dd>
						<strong>{tempoDeResposta(props.dudaRespondeEm)}</strong>
					</dd>
				</div>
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
				<div className="dwhub-estado-erro dwhub-esteira-ninguem">
					<p className="dwhub-estado">Ninguém na esteira com esse filtro.</p>
					<Botao variante="secundario" aoClicar={props.aoLimparFiltros}>
						Limpar filtros
					</Botao>
				</div>
			) : (
				<section
					className="dwhub-esteira"
					aria-label="Etapas dos leads"
					data-com-trafego={props.trafego ? '' : undefined}
					// biome-ignore lint/a11y/noNoninteractiveTabindex: região rolável precisa receber foco para as setas do teclado
					tabIndex={0}
				>
					{props.trafego ? (
						<ColunaDoTrafego trafego={props.trafego} escolhida={props.etapa === 'TRAFEGO'} />
					) : null}
					{COLUNAS_DA_ESTEIRA.map(coluna => (
						<ColunaNaTela
							key={coluna}
							coluna={coluna}
							dados={props.colunas[coluna]}
							escolhida={coluna === props.etapa}
							aoAbrirMais={props.aoAbrirMais}
							aoEnviar={coluna === 'TRIAGEM' || coluna === 'CORRETOR' ? props.aoEnviar : undefined}
						/>
					))}
				</section>
			)}
		</>
	)
}

/** A barra de etapas do celular: rola de lado dentro dela até a escolhida, sem rolar a página. */
export function EtapasNaTela({
	etapa,
	colunas,
	trafego,
	aoTrocar,
}: {
	etapa: EtapaDaEsteira
	colunas: EsteiraProps['colunas']
	trafego?: EsteiraProps['trafego']
	aoTrocar?: (etapa: EtapaDaEsteira) => void
}) {
	const barra = useRef<HTMLElement>(null)

	// biome-ignore lint/correctness/useExhaustiveDependencies: a etapa nova muda o `aria-current`, que o efeito lê do DOM
	useEffect(() => {
		const el = barra.current
		if (!el) return
		// o observador avisa ao começar e quando a largura muda (o aparelho gira)
		const observador = new ResizeObserver(() => {
			const atual = el.querySelector<HTMLElement>('[aria-current]')
			if (atual) trazerAAbaAVista(el, atual)
		})
		observador.observe(el)
		return () => observador.disconnect()
	}, [etapa])

	return (
		<nav ref={barra} className="dwhub-esteira-etapas" aria-label="Etapa à vista">
			{[...(trafego ? (['TRAFEGO'] as const) : []), ...COLUNAS_DA_ESTEIRA].map(coluna => (
				<button
					key={coluna}
					type="button"
					aria-current={coluna === etapa || undefined}
					onClick={() => aoTrocar?.(coluna)}
				>
					{TITULO[coluna]} {coluna === 'TRAFEGO' ? trafego?.campanhas.length : colunas[coluna].agora}
				</button>
			))}
		</nav>
	)
}

/** As campanhas no ar (task 130.6). Não são pessoas: não contam nos parados e não abrem nada. */
function ColunaDoTrafego({ trafego, escolhida }: { trafego: TrafegoDaEsteira; escolhida: boolean }) {
	return (
		<section
			className="dwhub-esteira-coluna"
			aria-label={TITULO.TRAFEGO}
			data-escolhida={escolhida || undefined}
		>
			<div className="dwhub-esteira-trilho" aria-hidden="true">
				<span className="dwhub-esteira-ponto" />
			</div>
			<h2>
				{TITULO.TRAFEGO} <strong>{trafego.campanhas.length}</strong>
			</h2>
			<p className="dwhub-esteira-no-mes">{trafego.investido} no mês</p>
			{trafego.campanhas.length === 0 ? (
				<p className="dwhub-esteira-vazia">Nenhuma campanha no ar</p>
			) : (
				<ul className="dwhub-esteira-cartoes">
					{trafego.campanhas.map(campanha => (
						<li key={campanha.id} className="dwhub-esteira-campanha">
							<ImagemDaCampanha src={campanha.imagem} />
							<h3>{campanha.nome}</h3>
							<p>{campanha.gasto}</p>
							<p>
								<strong>{campanha.custo}</strong>
							</p>
						</li>
					))}
				</ul>
			)}
		</section>
	)
}

export function ColunaNaTela({
	coluna,
	dados,
	escolhida,
	aoAbrirMais,
	aoEnviar,
}: {
	coluna: ColunaDaEsteira
	dados: ColunaDaTela
	escolhida?: boolean
	aoAbrirMais?: (coluna: ColunaDaEsteira) => void
	aoEnviar?: (id: string) => void
}) {
	const escondidos = dados.agora - dados.cartoes.length
	return (
		<section
			className="dwhub-esteira-coluna"
			aria-label={TITULO[coluna]}
			tabIndex={-1}
			data-escolhida={escolhida || undefined}
		>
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
						<Cartao key={cartao.id} cartao={cartao} aoEnviar={aoEnviar} />
					))}
				</ul>
			)}
			{escondidos > 0 ? (
				<button
					type="button"
					className="dwhub-esteira-mais"
					onClick={e => {
						aoAbrirMais?.(coluna)
						// o último "mais N" some com o foco nele, que cairia no `body`
						if (escondidos <= CARTOES_DO_MAIS)
							e.currentTarget.closest('section')?.focus({ preventScroll: true })
					}}
				>
					mais {escondidos}
					<span className="dwhub-sr"> em {TITULO[coluna]}</span>
				</button>
			) : null}
			{/* só no celular, onde as abas ficam escondidas */}
			{coluna === 'DUDA' ? (
				<Link className="dwhub-link dwhub-esteira-ver-aba" href="/dwhub/leads/duda">
					Ver a aba Duda
				</Link>
			) : null}
		</section>
	)
}

export function Cartao({ cartao, aoEnviar }: { cartao: CartaoNaTela; aoEnviar?: (id: string) => void }) {
	const Icone = ICONE_DA_ORIGEM[cartao.tipoDaOrigem]
	return (
		<li className="dwhub-esteira-cartao" data-tom={cartao.tom}>
			<h3>{cartao.nome}</h3>
			<p className="dwhub-esteira-situacao">{cartao.situacao}</p>
			{cartao.respostas === undefined ? null : <Respostas dadas={cartao.respostas} />}
			<div className="dwhub-esteira-rodape">
				<Icone size={15} aria-hidden />
				<span className="dwhub-esteira-origem">{cartao.origem}</span>
				{cartao.corretor ? (
					<span role="img" aria-label={`Corretor: ${cartao.corretor}`} title={cartao.corretor}>
						<Avatar iniciais={iniciais(cartao.corretor)} tamanho={30} />
					</span>
				) : null}
			</div>
			{cartao.podeEnviar && aoEnviar ? (
				<Botao variante="primario" compacto aoClicar={() => aoEnviar(cartao.id)}>
					Enviar ao corretor
					<span className="dwhub-sr"> o lead {cartao.nome}</span>
				</Botao>
			) : null}
		</li>
	)
}

/** Quanto a pessoa já respondeu à Duda. */
function Respostas({ dadas }: { dadas: number }) {
	return (
		<div
			className="dwhub-esteira-respostas"
			role="img"
			aria-label={`${dadas} de ${RESPOSTAS_DA_DUDA} respostas`}
		>
			{Array.from({ length: RESPOSTAS_DA_DUDA }, (_, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: o índice é a posição da resposta
				<span key={i} data-dada={i < dadas || undefined} />
			))}
		</div>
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
