'use client'

import { ChevronDown, type LucideIcon } from 'lucide-react'
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { indiceAoAbrir, teclaNoMenu } from '@/lib/hub/teclasDoSeletor'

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
}

/**
 * Gatilho de filtro com seta (A01 · Filtro, XfLGW). O pen desenha só o gatilho; a lista reusa o menu
 * do avatar. Com a lista aberta, Esc fecha e devolve o foco ao gatilho, as setas andam pelas opções e
 * escolher também devolve o foco (task 46, parcial).
 */
export function Seletor({
	icone: Icone,
	rotulo,
	aoClicar,
	opcoes,
	aoEscolher,
	variante = 'padrao',
	nome,
}: SeletorProps) {
	const chip = variante === 'chip'
	const [aberto, setAberto] = useState(false)
	const raiz = useRef<HTMLDivElement>(null)
	const gatilho = useRef<HTMLButtonElement>(null)
	const itens = useRef<(HTMLButtonElement | null)[]>([])
	const idDaLista = useId()

	useEffect(() => {
		if (!aberto) return
		const fechar = (e: MouseEvent) => {
			if (!raiz.current?.contains(e.target as Node)) setAberto(false)
		}
		document.addEventListener('mousedown', fechar)
		return () => document.removeEventListener('mousedown', fechar)
	}, [aberto])

	/**
	 * Ao abrir, o foco vai à opção do rótulo (ou à primeira): é dali que as setas andam. Só na
	 * abertura — a releitura da tela por trás (a cada 30 s) re-renderiza com opções novas, e o foco
	 * não pode pular de volta enquanto a pessoa anda pela lista.
	 */
	const naAbertura = useRef({ opcoes, rotulo })
	naAbertura.current = { opcoes, rotulo }
	useEffect(() => {
		const { opcoes: lista, rotulo: atual } = naAbertura.current
		if (aberto && lista) itens.current[indiceAoAbrir(lista, atual)]?.focus()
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

	const botao = (
		<button
			ref={gatilho}
			type="button"
			className="dwhub-seletor"
			data-slot="seletor"
			data-variante={variante}
			aria-label={nome ? `${nome}: ${rotulo}` : undefined}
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
		<div ref={raiz} className="dwhub-seletor-raiz" data-variante={variante} onKeyDown={aoTeclar}>
			{botao}
			{aberto ? (
				<div id={idDaLista} className="dwhub-perfil-menu dwhub-seletor-menu" role="listbox" aria-label={nome}>
					{opcoes.map((o, i) => (
						<button
							key={o.id}
							ref={elemento => {
								itens.current[i] = elemento
							}}
							type="button"
							role="option"
							aria-selected={o.rotulo === rotulo}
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
