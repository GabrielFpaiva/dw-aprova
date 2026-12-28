import type { CSSProperties } from 'react'
import { type DesenhoDoEsqueleto, desenhoDoEsqueleto, type FormaDaTela } from '@/lib/hub/esqueleto'

/**
 * O corpo de uma tela do Hub enquanto a leitura não chega — G03, "Carregando": esqueleto em
 * `$border-soft` sobre `$bg`. Com a `forma`, o esqueleto tem a forma da tela que vai chegar
 * (`lib/hub/esqueleto.ts`): o cabeçalho, os indicadores, as abas e as colunas ficam onde a tela os
 * põe, e o dado entra sem a tela pular. As caixas usam as classes da própria tela (`dwhub-indicador`,
 * `dwhub-entidade`, `dwhub-colunas`), para a medida ser a mesma.
 *
 * Sem `forma`, a forma genérica: só antes de saber quem está no Hub (`EstadoSemPerfil`), quando
 * ainda não há tela.
 */
export function Esqueleto({
	forma,
	semNavbar = false,
}: {
	forma?: FormaDaTela | DesenhoDoEsqueleto
	/** Só a genérica: no quadro do layout, o lugar da navbar é do quadro. */
	semNavbar?: boolean
}) {
	if (!forma) return <EsqueletoGenerico semNavbar={semNavbar} />
	const d = desenhoDoEsqueleto(forma)
	const principal = <Principal desenho={d} />
	return (
		<div className="dwhub-esqueleto" data-slot="esqueleto" data-forma={d.forma} aria-hidden="true">
			<Topo topo={d.topo} seletor={d.forma === 'visao-geral' || d.topo === 'capa'} />
			{d.indicadores > 0 ? (
				<div className="dwhub-indicadores">
					{OSSOS.slice(0, d.indicadores).map(osso => (
						<div key={osso} className="dwhub-indicador dwhub-esqueleto-indicador">
							<Texto altura={22} largura="46%" />
							<Texto altura={44} largura="34%" osso={30} />
							<Texto altura={22} largura="62%" />
						</div>
					))}
				</div>
			) : null}
			{d.abas ? (
				<div className="dwhub-abas dwhub-esqueleto-abas">
					{[112, 88, 100, 76].map(largura => (
						<span key={largura} className="dwhub-osso" style={{ width: largura, height: 16 }} />
					))}
				</div>
			) : null}
			{d.lateral > 0 ? (
				<div className="dwhub-colunas" style={{ '--coluna-lateral': `${d.lateral}px` } as CSSProperties}>
					<div className="dwhub-coluna">{principal}</div>
					<div className="dwhub-coluna" data-lateral>
						<PainelDePares acoes={d.forma === 'formulario' || d.forma === 'detalhe'} />
					</div>
				</div>
			) : (
				principal
			)}
		</div>
	)
}

/** As linhas, com chave estável (até 8, mais que qualquer lista cabe na primeira dobra). */
const OSSOS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']

/**
 * Uma linha de texto: a caixa tem a altura da linha de verdade, e o osso, menor, fica no meio dela —
 * um osso da altura da linha inteira ficaria pesado.
 */
function Texto({ altura, largura, osso = 14 }: { altura: number; largura: string | number; osso?: number }) {
	return (
		<span className="dwhub-esqueleto-texto" style={{ height: altura }}>
			<span className="dwhub-osso" style={{ width: largura, height: osso }} />
		</span>
	)
}

function Topo({ topo, seletor }: { topo: DesenhoDoEsqueleto['topo']; seletor: boolean }) {
	if (topo === 'nenhum') return null
	if (topo === 'entidade')
		return (
			<div className="dwhub-entidade dwhub-esqueleto-entidade">
				<span className="dwhub-osso" style={{ width: 56, height: 56, borderRadius: 16 }} />
				<div className="dwhub-entidade-copy">
					<Texto altura={35} largura="34%" osso={22} />
					<Texto altura={22} largura="52%" />
				</div>
				<span className="dwhub-osso" style={{ width: 150, height: 44, borderRadius: 14 }} />
			</div>
		)
	return (
		<>
			<div className="dwhub-cabecalho">
				<div className="dwhub-cabecalho-copy">
					<Texto altura={40} largura="30%" osso={26} />
					<Texto altura={23} largura="46%" />
				</div>
				{seletor ? (
					<span className="dwhub-osso" style={{ width: 220, height: 44, borderRadius: 14 }} />
				) : null}
			</div>
			{/* a B10: o seletor de empreendimento no cabeçalho e a capa de 180 embaixo dele */}
			{topo === 'capa' ? <span className="dwhub-osso dwhub-esqueleto-capa" /> : null}
		</>
	)
}

function Principal({ desenho: d }: { desenho: DesenhoDoEsqueleto }) {
	const linhas = OSSOS.slice(0, d.linhas)
	switch (d.principal) {
		case 'tabela':
			return (
				<div
					className={`${d.semPainel ? 'dwhub-lista-da-tela-cartao' : 'dwhub-painel'} dwhub-esqueleto-tabela`}
				>
					<div className="dwhub-esqueleto-tabela-colunas">
						{COLUNAS.map(({ id, largura }) => (
							<span key={id} className="dwhub-osso" style={{ flex: largura, height: 12 }} />
						))}
					</div>
					{linhas.map(osso => (
						<div key={osso} className="dwhub-esqueleto-tabela-linha">
							<span className="dwhub-osso" style={{ width: 34, height: 34, borderRadius: 999 }} />
							{COLUNAS.map(({ id, largura }) => (
								<span key={id} className="dwhub-osso" style={{ flex: largura, height: 14 }} />
							))}
							<span className="dwhub-osso" style={{ width: 96, height: 26, borderRadius: 999 }} />
						</div>
					))}
				</div>
			)
		case 'grade':
			return (
				<div className="dwhub-esqueleto-grade">
					{linhas.map(osso => (
						<span key={osso} className="dwhub-osso dwhub-esqueleto-cartao" />
					))}
				</div>
			)
		case 'esteira':
			return (
				<>
					<div className="dwhub-esteira-etapas">
						{OSSOS.slice(0, 6).map(osso => (
							<span key={osso} className="dwhub-osso" />
						))}
					</div>
					<div className="dwhub-esteira-resumo">
						{OSSOS.slice(0, 3).map(osso => (
							<div key={osso}>
								<Texto altura={22} largura="38%" />
								<Texto altura={32} largura="18%" osso={24} />
							</div>
						))}
					</div>
					<div className="dwhub-esteira">
						{OSSOS.slice(0, 6).map((coluna, i) => (
							// no celular, só a escolhida aparece: a Triagem, que vem depois da Duda
							<div key={coluna} className="dwhub-esteira-coluna" data-escolhida={i === 1 || undefined}>
								<Texto altura={72} largura="54%" osso={24} />
								<div className="dwhub-esteira-cartoes">
									{OSSOS.slice(0, 3).map(osso => (
										<span key={osso} className="dwhub-osso dwhub-esqueleto-cartao-da-esteira" />
									))}
								</div>
							</div>
						))}
					</div>
				</>
			)
		case 'campos':
			return (
				<div className="dwhub-painel dwhub-esqueleto-formulario">
					<TituloDoPainel />
					<div className="dwhub-esqueleto-formulario-corpo">
						{linhas.map(osso => (
							<div key={osso} className="dwhub-esqueleto-campos">
								<Campo />
								<Campo />
							</div>
						))}
					</div>
				</div>
			)
		case 'folha':
			return (
				<div className="dwhub-painel dwhub-esqueleto-folha">
					<span className="dwhub-osso" />
				</div>
			)
		default:
			return (
				<div className="dwhub-painel">
					<TituloDoPainel />
					<div className="dwhub-painel-corpo">
						{linhas.map(osso => (
							<div key={osso} className="dwhub-esqueleto-linha dwhub-esqueleto-linha-painel">
								<span className="dwhub-osso" style={{ width: 40, height: 40, borderRadius: 12 }} />
								<span className="dwhub-esqueleto-duas">
									<Texto altura={22} largura="58%" />
									<Texto altura={20} largura="36%" osso={12} />
								</span>
								<span className="dwhub-osso" style={{ width: 96, height: 26, borderRadius: 999 }} />
							</div>
						))}
					</div>
				</div>
			)
	}
}

/** A proporção das colunas de texto numa linha de tabela (as outras duas são o avatar e o selo). */
const COLUNAS = [
	{ id: 'nome', largura: 3 },
	{ id: 'doc', largura: 2 },
	{ id: 'quem', largura: 2 },
	{ id: 'quando', largura: 1.5 },
]

function TituloDoPainel() {
	return (
		<div className="dwhub-painel-cabecalho">
			<Texto altura={26} largura="38%" osso={16} />
		</div>
	)
}

function Campo() {
	return (
		<span className="dwhub-esqueleto-campo">
			<Texto altura={20} largura="40%" osso={12} />
			<span className="dwhub-osso" style={{ height: 48, borderRadius: 14 }} />
		</span>
	)
}

/** A coluna da direita: um painel com pares de rótulo e valor e, se a tela age ali, os botões. */
function PainelDePares({ acoes }: { acoes: boolean }) {
	return (
		<div className="dwhub-painel">
			<TituloDoPainel />
			<div className="dwhub-esqueleto-pares">
				{OSSOS.slice(0, 4).map(osso => (
					<div key={osso} className="dwhub-esqueleto-par">
						<Texto altura={20} largura="30%" osso={12} />
						<Texto altura={20} largura="38%" osso={12} />
					</div>
				))}
				{acoes ? (
					<>
						<span className="dwhub-osso" style={{ height: 48, borderRadius: 14 }} />
						<span className="dwhub-osso" style={{ height: 48, borderRadius: 14, opacity: 0.6 }} />
					</>
				) : null}
			</div>
		</div>
	)
}

/**
 * Antes do perfil: a navbar ainda não existe (sem o papel, ela cairia no menu do administrador), mas
 * o lugar dela fica guardado — sem isto, o corpo pulava 64 px quando a navbar chegava.
 */
function EsqueletoGenerico({ semNavbar }: { semNavbar: boolean }) {
	return (
		<div className="dwhub-esqueleto" data-slot="esqueleto" data-forma="generica" aria-hidden="true">
			{semNavbar ? null : <span className="dwhub-osso dwhub-esqueleto-navbar" />}
			<div className="dwhub-esqueleto-cabecalho">
				<span className="dwhub-osso" style={{ width: '32%', height: 30 }} />
				<span className="dwhub-osso" style={{ width: '48%', height: 18 }} />
			</div>
			<EsqueletoDePainel />
		</div>
	)
}

/**
 * Só o painel com as linhas: o carregando de um conteúdo dentro de uma aba (B16 · Negociação,
 * Documentos), que antes era o texto "Carregando…" parado.
 */
export function EsqueletoDePainel({ linhas = 5 }: { linhas?: number }) {
	return (
		<div className="dwhub-esqueleto-painel" data-slot="esqueleto" aria-hidden="true">
			{OSSOS.slice(0, linhas).map(osso => (
				<div key={osso} className="dwhub-esqueleto-linha">
					<span className="dwhub-osso" style={{ width: 40, height: 40, borderRadius: 12 }} />
					<span className="dwhub-osso" style={{ flex: 1, height: 16 }} />
					<span className="dwhub-osso" style={{ width: 96, height: 26, borderRadius: 999 }} />
				</div>
			))}
		</div>
	)
}

/**
 * O `loading.tsx` das rotas com `[id]` do Hub (anexo B, item 62): enquanto a rota nova carrega, o
 * esqueleto da tela que vem, em vez da tela anterior parada depois do clique.
 */
export function CarregandoARota({ forma }: { forma: FormaDaTela | DesenhoDoEsqueleto }) {
	return (
		<div role="status">
			<span className="dwhub-sr">Carregando…</span>
			<Esqueleto forma={forma} />
		</div>
	)
}
