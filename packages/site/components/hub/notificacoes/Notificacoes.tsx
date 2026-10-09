import { CheckCheck } from 'lucide-react'
import Link from 'next/link'
import { type AbaDaCentral, abasDaCentral } from '@/lib/hub/notificacoes'
import { Abas } from '../Abas'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { LinkDeAcao } from '../LinkDeAcao'
import type { AreaHub } from '../Navbar'
import { Painel } from '../Painel'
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
	/** O aviso sendo marcado agora, e o "Marcar todas". */
	marcando?: string | null
	marcandoTodas?: boolean
	erro?: string
	aoTrocarAba?: (aba: AbaDaCentral) => void
	/** O clique no aviso: marca como lido no caminho para a tela de onde ele veio. */
	aoAbrir?: (id: string) => void
	aoMarcarLida?: (id: string) => void
	aoMarcarTodas?: () => void
	aoVerMais?: () => void
}

/**
 * G02 · Central de notificações (task 23). Sem nó no pen ainda (a task 36 vai desenhá-la): cabeçalho,
 * abas e um painel de linhas, como as listas do catálogo. Marcar como lida mora aqui, e não na auditoria
 * (A12), que é trilha de evento e não caixa de ninguém (decisão de 23/09).
 */
export function Notificacoes(props: NotificacoesProps) {
	return (
		<TelaHub navbar={{ ativa: 'visao-geral', areas: props.areas, iniciais: props.iniciais }}>
			<Cabecalho titulo="Notificações" subtitulo="O que chega na sua caixa. Cada aviso leva ao que o gerou.">
				<Botao
					variante="secundario"
					icone={CheckCheck}
					desabilitado={props.contagem.naoLidas === 0}
					carregando={props.marcandoTodas}
					aoClicar={props.aoMarcarTodas}
				>
					Marcar todas como lidas
				</Botao>
			</Cabecalho>
			<Abas
				abas={abasDaCentral(props.contagem)}
				ativa={props.aba}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaDaCentral)}
			/>
			<Painel
				titulo={props.aba === 'nao-lidas' ? 'Não lidas' : 'Todas'}
				subtitulo="As mais recentes primeiro"
			>
				{props.itens.length === 0 ? (
					<p className="dwhub-vazio">
						{props.aba === 'nao-lidas'
							? 'Nenhuma notificação não lida. As lidas ficam em Todas.'
							: 'Nenhuma notificação ainda.'}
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
		</TelaHub>
	)
}

/**
 * Uma linha: o ponto do não lido, o texto e o quando, que levam à tela de origem, e o "Marcar como lida"
 * ao lado, fora do link (botão dentro de link não é HTML válido).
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
			) : (
				<span className="dwhub-notificacao-abrir">{conteudo}</span>
			)}
			{item.lida ? null : (
				<LinkDeAcao aoClicar={aoMarcarLida} carregando={marcando}>
					Marcar como lida
				</LinkDeAcao>
			)}
		</li>
	)
}
