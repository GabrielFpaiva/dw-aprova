import { CalendarDays, Megaphone } from 'lucide-react'
import type { CSSProperties } from 'react'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { comTodos, rotuloDoFiltro } from '@/lib/hub/filtrosNaUrl'
import { eixo, type TrafegoNaTela } from '@/lib/hub/trafego'
import { Aviso } from '../Aviso'
import { Cabecalho } from '../Cabecalho'
import { CarregandoARota } from '../Esqueleto'
import { FalhaDaLeitura } from '../EstadoDaTela'
import { Painel } from '../Painel'
import { type OpcaoDoSeletor, Seletor } from '../Seletor'
import { type Coluna, Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import { AbasDeLeads } from './AbasDeLeads'
import { ImagemDaCampanha } from './ImagemDaCampanha'
import { NAVBAR_DO_GERENTE } from './navbar'

export interface TrafegoProps {
	iniciais: string
	/** `AAAA-MM` e o rótulo dele ("1 a 28 de dezembro"). */
	mes: OpcaoDoSeletor
	meses: readonly OpcaoDoSeletor[]
	campanha: { escolhida: string | null; opcoes: readonly OpcaoDoSeletor[] }
	/** Sem eles, a leitura corre ou, com `erro`, falhou. */
	dados?: TrafegoNaTela
	erro?: Error
	aoTrocarMes?: (mes: string) => void
	/** Vazio: todas. */
	aoTrocarCampanha?: (id: string) => void
}

const TODAS = 'Todas as campanhas'

const COLUNAS: Coluna[] = [
	{ rotulo: 'Campanha', destaque: true },
	{ rotulo: 'Investido', largura: 104, alinhar: 'right' },
	{ rotulo: 'Contatos', largura: 84, alinhar: 'right' },
	{ rotulo: 'Leads', largura: 64, alinhar: 'right' },
	{ rotulo: 'Custo por lead', largura: 128, alinhar: 'right' },
	{ rotulo: 'Visitas', largura: 72, alinhar: 'right' },
	{ rotulo: 'Contratos', largura: 92, alinhar: 'right' },
	{ rotulo: 'Custo por contrato', largura: 156, alinhar: 'right' },
]

/**
 * A aba Tráfego da Gerente (task 130.6): quanto se gastou em anúncio, e o que virou lead, visita e contrato. O desenho é
 * o esboço aprovado na task, sem nó no pen. Sem leitura, só o miolo muda: os filtros ficam à vista para se desfazerem.
 */
export function Trafego(props: TrafegoProps) {
	const { mes, meses, campanha, dados, erro } = props
	return (
		<TelaHub navbar={{ ...NAVBAR_DO_GERENTE, ativa: 'leads', iniciais: props.iniciais }}>
			<Cabecalho titulo="Leads">
				<AbasDeLeads ativa="trafego" />
				<div className="dwhub-trafego-filtros">
					<Seletor
						icone={Megaphone}
						nome="Filtrar por campanha"
						rotulo={rotuloDoFiltro(campanha.opcoes, campanha.escolhida, TODAS, 'Campanha escolhida')}
						opcoes={comTodos(TODAS, campanha.opcoes)}
						escolhido={campanha.escolhida ?? ''}
						ativo={campanha.escolhida !== null}
						aoEscolher={id => props.aoTrocarCampanha?.(id)}
					/>
					<Seletor
						icone={CalendarDays}
						nome="Escolher o mês"
						rotulo={mes.rotulo}
						opcoes={meses}
						escolhido={mes.id}
						aoEscolher={id => props.aoTrocarMes?.(id)}
					/>
				</div>
			</Cabecalho>
			{dados ? (
				quadro(dados, campanha.escolhida !== null)
			) : erro ? (
				<FalhaDaLeitura erro={erro} />
			) : (
				<CarregandoARota forma={ESQUELETO_DA_TELA.TRAFEGO} />
			)}
		</TelaHub>
	)
}

function quadro({ meta, numeros, campanhas, dias, funil, nota }: TrafegoNaTela, filtrada: boolean) {
	return (
		<>
			{meta.velho ? <Aviso>{meta.texto}</Aviso> : null}
			<dl className="dwhub-trafego-numeros">
				{numeros.map(n => (
					<div key={n.rotulo}>
						<dt>{n.rotulo}</dt>
						<dd>
							<strong>{n.valor}</strong>
						</dd>
						<dd>{n.detalhe}</dd>
					</div>
				))}
			</dl>
			<Painel titulo="Campanhas" subtitulo={nota}>
				<Tabela
					colunas={COLUNAS}
					respiro={10}
					vazio={filtrada ? 'Essa campanha não tem números neste mês.' : 'Nenhuma campanha neste mês.'}
					linhas={campanhas.map(c => ({
						id: c.id,
						celulas: [
							<span key="nome" className="dwhub-trafego-campanha" title={c.nomeInteiro}>
								<ImagemDaCampanha src={c.imagem} />
								{c.nome}
							</span>,
							c.investido,
							c.contatos,
							c.leads,
							c.custoPorLead,
							c.visitas,
							c.contratos,
							<strong key="custo">{c.custoPorContrato}</strong>,
						],
					}))}
				/>
			</Painel>
			<div className="dwhub-trafego-graficos">
				<Painel titulo="Leads por dia" preencher>
					<LeadsPorDia dias={dias} />
				</Painel>
				<Painel titulo="Do contato ao contrato" subtitulo="Só quem veio de anúncio" preencher>
					<Funil passos={funil} />
				</Painel>
			</div>
			{meta.velho ? null : <p className="dwhub-trafego-meta">{meta.texto}</p>}
		</>
	)
}

const altura = (n: number, teto: number) => ({ height: `${(n / teto) * 100}%` })

/** Barras empilhadas. O desenho é só da vista: os números de cada dia estão na tabela para o leitor de tela. */
function LeadsPorDia({ dias: { duda, pagina, barras } }: { dias: TrafegoNaTela['dias'] }) {
	if (duda + pagina === 0)
		return <p className="dwhub-estado dwhub-trafego-vazio">Nenhum lead de anúncio neste mês.</p>
	const marcas = eixo(Math.max(...barras.map(b => b.duda + b.pagina)))
	const teto = marcas.at(-1) as number
	// até seis datas embaixo: no celular mais que isso se encosta
	const passo = Math.max(1, Math.ceil(barras.length / 6))
	return (
		<div className="dwhub-trafego-dias">
			<p className="dwhub-trafego-legenda">
				<span data-porta="duda">Duda, {duda}</span>
				<span data-porta="pagina">Página do anúncio, {pagina}</span>
			</p>
			<div className="dwhub-trafego-barras" aria-hidden="true">
				{marcas.map(m => (
					<span key={m} className="dwhub-trafego-marca" style={{ bottom: `${(m / teto) * 100}%` }}>
						{m}
					</span>
				))}
				{barras.map((b, i) => (
					<div key={b.rotulo} className="dwhub-trafego-dia">
						<span className="dwhub-trafego-dica">
							<strong>{b.rotulo}</strong>
							<span data-porta="duda">Duda, {b.duda}</span>
							<span data-porta="pagina">Página, {b.pagina}</span>
						</span>
						{b.duda > 0 ? <span data-porta="duda" style={altura(b.duda, teto)} /> : null}
						{b.pagina > 0 ? <span data-porta="pagina" style={altura(b.pagina, teto)} /> : null}
						{i % passo === 0 ? <small>{b.rotulo}</small> : null}
					</div>
				))}
			</div>
			<table className="dwhub-sr">
				<caption>Leads por dia</caption>
				<thead>
					<tr>
						<th>Dia</th>
						<th>Duda</th>
						<th>Página do anúncio</th>
					</tr>
				</thead>
				<tbody>
					{barras.map(b => (
						<tr key={b.rotulo}>
							<th>{b.rotulo}</th>
							<td>{b.duda}</td>
							<td>{b.pagina}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	)
}

function Funil({ passos }: { passos: TrafegoNaTela['funil'] }) {
	const maior = Math.max(...passos.map(p => p.n), 1)
	return (
		<dl className="dwhub-trafego-funil">
			{passos.map(({ rotulo, n }) => (
				<div key={rotulo}>
					<dt>{rotulo}</dt>
					<dd style={{ '--parte': n / maior } as CSSProperties}>{n}</dd>
				</div>
			))}
		</dl>
	)
}
