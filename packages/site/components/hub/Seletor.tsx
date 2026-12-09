'use client'

import { ChevronDown, type LucideIcon } from 'lucide-react'
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { indiceAoAbrir, opcaoEscolhida, teclaNoMenu } from '@/lib/hub/teclasDoSeletor'
import { Busca } from './Busca'

export interface OpcaoDoSeletor {
	id: string
	rotulo: string
}

export interface SeletorProps {
	icone: LucideIcon
	rotulo: string
	aoClicar?: () => void
	/**
	 * Com opções, o gatilho abre a lista e `aoEscolher` recebe o id escolhido (B10, 28/09: trocar o
	 * empreendimento; task 20: os filtros das listas). Sem opções, é o gatilho de antes e chama
	 * `aoClicar`.
	 */
	opcoes?: readonly OpcaoDoSeletor[]
	aoEscolher?: (id: string) => void
	/** `chip`: o filtro menor da auditoria (A12 · Filtros, VyoRs) — raio 12, padding 14, texto secundário. */
	variante?: 'padrao' | 'chip'
	/**
	 * O nome do controle para o leitor de tela quando o rótulo é só o valor ("Alto da Serra"): "Filtrar
	 * por empreendimento". Sem ele, o nome é o rótulo.
	 */
	nome?: string
	/** A id da opção escolhida, quando o rótulo da opção não é o do gatilho (a contagem da G02). */
	escolhido?: string
	/**
	 * O filtro está ligado (125-A, D-5): o gatilho leva `data-ativo` (borda, texto e ícone `--navy`) e o
	 * nome acessível passa a dizer "<nome>: <rótulo>, filtro ligado". Prop explícita, nunca deduzida do
	 * rótulo: período e mês não têm "todos". Sem ele, o gatilho é o de sempre.
	 */
	ativo?: boolean
}

/**
 * Gatilho de filtro com seta (A01 · Filtro, XfLGW). O pen desenha só o gatilho; a lista reusa o menu
 * do avatar. Com a lista aberta, Esc fecha e devolve o foco ao gatilho, as setas andam pelas opções,
 * escolher também devolve o foco, e o toque fora fecha (task 46).
 */
export function Seletor({
	icone: Icone,
	rotulo,
	aoClicar,
	opcoes,
	aoEscolher,
	variante = 'padrao',
	nome,
	escolhido,
	ativo,
}: SeletorProps) {
	const chip = variante === 'chip'
	const [aberto, setAberto] = useState(false)
	const raiz = useRef<HTMLDivElement>(null)
	const gatilho = useRef<HTMLButtonElement>(null)
	const itens = useRef<(HTMLButtonElement | null)[]>([])
	const idDaLista = useId()

	// `pointerdown`, como o menu do perfil: cobre o toque, que o `mousedown` deixava de fora (task 46)
	useEffect(() => {
		if (!aberto) return
		const fechar = (e: PointerEvent) => {
			if (!raiz.current?.contains(e.target as Node)) setAberto(false)
		}
		document.addEventListener('pointerdown', fechar)
		return () => document.removeEventListener('pointerdown', fechar)
	}, [aberto])

	/**
	 * Ao abrir, o foco vai à opção do rótulo (ou à primeira): é dali que as setas andam. Só na
	 * abertura — a releitura da tela por trás (a cada 30 s) re-renderiza com opções novas, e o foco
	 * não pode pular de volta enquanto a pessoa anda pela lista.
	 */
	const naAbertura = useRef({ opcoes, rotulo, escolhido })
	naAbertura.current = { opcoes, rotulo, escolhido }
	useEffect(() => {
		const { opcoes: lista, rotulo: atual, escolhido: id } = naAbertura.current
		if (aberto && lista) itens.current[indiceAoAbrir(lista, atual, id)]?.focus()
	}, [aberto])

	const fechar = (devolverFoco: boolean) => {
		setAberto(false)
		if (devolverFoco) gatilho.current?.focus()
	}

	const aoTeclar = (evento: KeyboardEvent<HTMLDivElement>) => {
		if (!opcoes) return
		const atual = itens.current.indexOf(document.activeElement as HTMLButtonElement)
		const acao = teclaNoMenu(evento.key, Math.max(atual, 0), opcoes.length)
		if (acao.tipo === 'nada') return
		if (acao.tipo === 'fechar') {
			// Tab segue o caminho natural do foco; Esc não deixa o navegador fazer mais nada
			if (acao.devolverFoco) evento.preventDefault()
			fechar(acao.devolverFoco)
			return
		}
		evento.preventDefault()
		itens.current[acao.indice]?.focus()
	}

	const nomeDoGatilho = nome ? `${nome}: ${rotulo}` : undefined

	const botao = (
		<button
			ref={gatilho}
			type="button"
			className="dwhub-seletor"
			data-slot="seletor"
			data-variante={variante}
			data-ativo={ativo ? '' : undefined}
			aria-label={ativo ? `${nomeDoGatilho ?? rotulo}, filtro ligado` : nomeDoGatilho}
			aria-haspopup={opcoes ? 'listbox' : undefined}
			aria-expanded={opcoes ? aberto : undefined}
			aria-controls={opcoes && aberto ? idDaLista : undefined}
			onClick={opcoes ? () => setAberto(a => !a) : aoClicar}
			onKeyDown={
				opcoes
					? evento => {
							if (evento.key === 'ArrowDown' && !aberto) {
								evento.preventDefault()
								setAberto(true)
							}
						}
					: undefined
			}
		>
			<Icone className="dwhub-seletor-icone" size={chip ? 16 : 17} />
			{rotulo}
			<ChevronDown className="dwhub-seletor-seta" size={chip ? 15 : 16} />
		</button>
	)
	if (!opcoes) return botao

	return (
		<div ref={raiz} className="dwhub-seletor-raiz" data-variante={variante}>
			{botao}
			{aberto ? (
				<div
					id={idDaLista}
					className="dwhub-perfil-menu dwhub-seletor-menu"
					role="listbox"
					aria-label={nome}
					onKeyDown={aoTeclar}
				>
					{opcoes.map((o, i) => (
						<button
							key={o.id}
							ref={elemento => {
								itens.current[i] = elemento
							}}
							type="button"
							role="option"
							aria-selected={opcaoEscolhida(o, rotulo, escolhido)}
							className="dwhub-perfil-item"
							onClick={() => {
								fechar(true)
								aoEscolher?.(o.id)
							}}
						>
							{o.rotulo}
						</button>
					))}
				</div>
			) : null}
		</div>
	)
}

export interface SeletorDeBuscaProps {
	icone: LucideIcon
	/** O rótulo do gatilho sem texto, que é também o placeholder do campo: "Cliente ou unidade". */
	rotulo: string
	/** O texto da busca; com ele, o gatilho mostra o texto no lugar do rótulo. */
	valor: string
	aoMudar: (valor: string) => void
	variante?: 'padrao' | 'chip'
}

/**
 * O chip "Cliente ou unidade" da A12 (TUDRW): o pen desenha um gatilho com lupa e seta, como os
 * outros filtros da barra, e o que ele abre é um campo de busca em vez de uma lista (task 20). Esc ou
 * Enter fecham e devolvem o foco ao gatilho; o texto continua valendo.
 */
export function SeletorDeBusca({
	icone: Icone,
	rotulo,
	valor,
	aoMudar,
	variante = 'padrao',
}: SeletorDeBuscaProps) {
	const chip = variante === 'chip'
	const [aberto, setAberto] = useState(false)
	const raiz = useRef<HTMLDivElement>(null)
	const gatilho = useRef<HTMLButtonElement>(null)
	const idDoCampo = useId()

	useEffect(() => {
		if (!aberto) return
		const fechar = (e: PointerEvent) => {
			if (!raiz.current?.contains(e.target as Node)) setAberto(false)
		}
		document.addEventListener('pointerdown', fechar)
		return () => document.removeEventListener('pointerdown', fechar)
	}, [aberto])

	const aoTeclar = (evento: KeyboardEvent<HTMLInputElement>) => {
		if (!aberto) return
		// no campo `search`, o Esc do navegador apagaria o texto: aqui ele só fecha
		if (evento.key === 'Escape' || evento.key === 'Enter') {
			evento.preventDefault()
			setAberto(false)
			gatilho.current?.focus()
		} else if (evento.key === 'Tab') setAberto(false)
	}

	const texto = valor.trim()
	return (
		<div ref={raiz} className="dwhub-seletor-raiz" data-variante={variante}>
			<button
				ref={gatilho}
				type="button"
				className="dwhub-seletor"
				data-slot="seletor"
				data-variante={variante}
				data-preenchido={texto ? '' : undefined}
				aria-label={texto ? `${rotulo}: ${texto}` : rotulo}
				aria-expanded={aberto}
				aria-controls={aberto ? idDoCampo : undefined}
				onClick={() => setAberto(a => !a)}
			>
				<Icone className="dwhub-seletor-icone" size={chip ? 16 : 17} />
				{texto || rotulo}
				<ChevronDown className="dwhub-seletor-seta" size={chip ? 15 : 16} />
			</button>
			{aberto ? (
				<div id={idDoCampo} className="dwhub-perfil-menu dwhub-seletor-menu">
					<Busca
						placeholder={rotulo}
						largura={300}
						valor={valor}
						aoMudar={aoMudar}
						aoTeclar={aoTeclar}
						autoFoco
					/>
				</div>
			) : null}
		</div>
	)
}
