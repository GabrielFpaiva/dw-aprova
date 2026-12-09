import { CheckCheck, Layers, List, UserCheck } from 'lucide-react'
import Link from 'next/link'
import { useRef } from 'react'
import { GuardaDoFoco } from '@/lib/hub/guardaDoFoco'
import {
	type AbaDaCentral,
	abasDaCentral,
	type ChaveDoFiltro,
	type SeletorDaCentral,
} from '@/lib/hub/notificacoes'
import { Abas } from '../Abas'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { LinkDeAcao } from '../LinkDeAcao'
import type { AreaHub } from '../Navbar'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { TelaHub } from '../TelaHub'

/** Um aviso como a tela o mostra: o texto que a API gravou, o "há 3 h" e para onde o clique leva. */
export interface ItemDaCentral {
	id: string
	titulo: string
	descricao: string
	/** "há 3 h" */
	quando: string
	lida: boolean
	/** A tela de onde o aviso veio; `null` é aviso sem tela para o papel, que só se marca como lido. */
	href: string | null
}

export interface NotificacoesProps {
	iniciais: string
	/** O menu de quem abre: a G02 é de todo papel interno. */
	areas?: AreaHub[]
	aba: AbaDaCentral
	/** A contagem da API, que ignora a aba: cada aba mostra o próprio total. */
	contagem: { total: number; naoLidas: number }
	itens: ItemDaCentral[]
	/** Há mais na aba do que a lista mostra. */
	verMais?: boolean
	/** Os seletores da barra (filtros de 20/10); vazio ou ausente, a barra não aparece. */
	seletores?: SeletorDaCentral[]
	/** Com filtro, o botão vira "Marcar estas como lidas" e marca só o que o filtro mostra. */
	filtrando?: boolean
	/** As não lidas do filtro; `null` com a API antiga, que marcaria todas: o botão desliga. */
	naoLidasNoFiltro?: number | null
	/** O vazio quando o filtro não achou nada (o N3 das listas). */
	vazio?: string | null
	/**
	 * A leitura do recorte novo a caminho: a lista à vista ainda é a do anterior, e o "Marcar estas" marcaria os tipos
	 * do novo (lista §3, "Lista velha à vista com ação ligada").
	 */
	recarregando?: boolean
	/** O aviso sem destino sendo marcado agora (o clique na linha dele). */
	marcando?: string | null
	/** O "Marcar todas" (ou "Marcar estas") a caminho. */
	marcandoTodas?: boolean
	erro?: string
	aoTrocarAba?: (aba: AbaDaCentral) => void
	/** `null` tira o filtro. */
	aoFiltrar?: (chave: ChaveDoFiltro, id: string | null) => void
	/** O clique no aviso: marca como lido no caminho para a tela de onde ele veio. */
	aoAbrir?: (id: string) => void
	/** O clique no aviso sem destino: só marca como lido (decisão 9 da spec de 20/10). */
	aoMarcarLida?: (id: string) => void
	aoMarcarTodas?: () => void
	aoVerMais?: () => void
}

const ICONE_DO_FILTRO = { assunto: Layers, tipo: List, quem: UserCheck } as const

/**
 * G02 · Central de notificações (task 23). Sem nó no pen ainda (a task 36 vai desenhá-la): cabeçalho,
 * abas e um painel de linhas, como as listas do catálogo. Marcar como lida mora aqui, e não na auditoria
 * (A12), que é trilha de evento e não caixa de ninguém (decisão de 23/09).
 */
export function Notificacoes(props: NotificacoesProps) {
	/**
	 * A lista recebe o foco quando a ação tira da página, ou desliga, o controle que o tinha: a linha marcada, o
	 * botão do cabeçalho com zero não lidas, a barra ou um seletor que some, o "Ver mais" da última página.
	 */
	const lista = useRef<HTMLDivElement>(null)
	return (
		<TelaHub navbar={{ areas: props.areas, iniciais: props.iniciais }}>
			<GuardaDoFoco destino={() => lista.current}>
				<Cabecalho
					titulo="Notificações"
					subtitulo="O que chega na sua caixa. Cada aviso leva ao que o gerou."
				>
					<Botao
						variante="secundario"
						icone={CheckCheck}
						// no meio da própria ação, o andamento é só o `carregando` (#134): o `disabled` tiraria o foco
						desabilitado={
							!props.marcandoTodas &&
							(props.filtrando
								? !props.naoLidasNoFiltro || props.recarregando
								: props.contagem.naoLidas === 0)
						}
						carregando={props.marcandoTodas}
						aoClicar={props.aoMarcarTodas}
					>
						{props.filtrando ? 'Marcar estas como lidas' : 'Marcar todas como lidas'}
					</Botao>
				</Cabecalho>
				<Abas
					abas={abasDaCentral(props.contagem)}
					ativa={props.aba}
					aoTrocar={aba => props.aoTrocarAba?.(aba as AbaDaCentral)}
				/>
				{props.seletores?.length ? (
					<div className="dwhub-filtros">
						{props.seletores.map(seletor => (
							<Seletor
								key={seletor.chave}
								variante="chip"
								icone={ICONE_DO_FILTRO[seletor.chave]}
								nome={seletor.nome}
								rotulo={seletor.rotulo}
								escolhido={seletor.escolhido}
								// `escolhido` vazio é o "todos"; o rótulo leva só o nome da opção, nunca o número (125-A, D-5)
								ativo={seletor.escolhido !== ''}
								opcoes={seletor.opcoes}
								aoEscolher={id => props.aoFiltrar?.(seletor.chave, id || null)}
							/>
						))}
					</div>
				) : null}
				<Painel
					titulo={props.aba === 'nao-lidas' ? 'Não lidas' : 'Todas'}
					subtitulo="As mais recentes primeiro"
				>
					<div ref={lista} tabIndex={-1}>
						{props.itens.length === 0 ? (
							<p className="dwhub-vazio">
								{props.vazio ??
									(props.aba === 'nao-lidas'
										? 'Nenhuma notificação não lida. As lidas ficam em Todas.'
										: 'Nenhuma notificação ainda.')}
							</p>
						) : (
							<ul className="dwhub-lista dwhub-notificacoes-lista">
								{props.itens.map(item => (
									<LinhaDaNotificacao
										key={item.id}
										item={item}
										marcando={props.marcando === item.id}
										aoAbrir={() => props.aoAbrir?.(item.id)}
										aoMarcarLida={() => props.aoMarcarLida?.(item.id)}
									/>
								))}
							</ul>
						)}
					</div>
					{props.erro ? (
						<p className="dwhub-erro" role="alert">
							{props.erro}
						</p>
					) : null}
					{props.verMais ? (
						<div className="dwhub-notificacoes-mais">
							<LinkDeAcao aoClicar={props.aoVerMais}>Ver mais</LinkDeAcao>
						</div>
					) : null}
				</Painel>
			</GuardaDoFoco>
		</TelaHub>
	)
}

/**
 * Uma linha: o ponto do não lido, o texto e o quando. Com destino, leva à tela de origem e marca como lido no
 * caminho; sem destino e não lida, o clique só marca como lido; lida e sem destino, não é clicável. Marcar em lote
 * mora no botão do cabeçalho (decisão 9 da spec de 20/10).
 */
function LinhaDaNotificacao({
	item,
	marcando,
	aoAbrir,
	aoMarcarLida,
}: {
	item: ItemDaCentral
	marcando: boolean
	aoAbrir: () => void
	aoMarcarLida: () => void
}) {
	const conteudo = (
		<>
			<span className="dwhub-notificacao-ponto" aria-hidden="true" />
			<span className="dwhub-linha-acao-copy">
				<strong>
					{item.lida ? null : <span className="dwhub-sr">Não lida: </span>}
					{item.titulo}
				</strong>
				<span>{item.descricao}</span>
			</span>
			<span className="dwhub-decisao-meta">{item.quando}</span>
		</>
	)
	return (
		<li className="dwhub-linha-acao dwhub-notificacao" data-respiro="14" data-lida={item.lida || undefined}>
			{item.href ? (
				<Link className="dwhub-notificacao-abrir" data-slot="linha" href={item.href} onClick={aoAbrir}>
					{conteudo}
				</Link>
			) : item.lida ? (
				<span className="dwhub-notificacao-abrir">{conteudo}</span>
			) : (
				<button
					type="button"
					className="dwhub-notificacao-abrir"
					aria-busy={marcando || undefined}
					onClick={aoMarcarLida}
				>
					{conteudo}
					<span className="dwhub-sr">, marcar como lida</span>
				</button>
			)}
		</li>
	)
}
