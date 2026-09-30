'use client'

import { Handshake, Landmark, type LucideIcon, Search, UserRound, X } from 'lucide-react'
import { type FocusEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { chamarApi } from '@/lib/hub/api'
import {
	type BuscaGlobalLida,
	caminhoDaBusca,
	criarBuscaSemCorrida,
	type EstadoDaBusca,
	gruposDaBusca,
	type ItemDaBusca,
	moverDestaque,
	type TipoDoResultado,
} from '@/lib/hub/buscaGlobal'
import { navegar } from '@/lib/hub/navegacao'
import type { Perfil } from '@/lib/hub/perfil'
import { Selo } from './Selo'

export type BuscarNaNavbar = (termo: string, sinal: AbortSignal) => Promise<BuscaGlobalLida>

const buscarNaApi: BuscarNaNavbar = (termo, sinal) =>
	chamarApi<BuscaGlobalLida>(caminhoDaBusca(termo), { sinal })

export interface BuscaGlobalProps {
	papel: Perfil['papel']
	/** A API por padrão; as stories passam uma resposta fixa. */
	buscar?: BuscarNaNavbar
	/** Só para as stories: o termo e o resultado já na tela, com a lista aberta. */
	inicial?: { termo: string; estado: EstadoDaBusca<BuscaGlobalLida> }
	/** Depois de escolher um resultado: a navbar fecha a gaveta do celular. */
	aoEscolher?: () => void
}

const ICONE: Record<TipoDoResultado, LucideIcon> = {
	cliente: UserRound,
	negociacao: Handshake,
	processo: Landmark,
}

/** O que o vazio lembra a quem tem recorte: a busca não olha a casa inteira. */
const ALCANCE: Record<Perfil['papel'], string | null> = {
	CORRETOR: 'A busca olha só a sua carteira.',
	CORRESPONDENTE: 'A busca olha só os processos atribuídos a você.',
	GERENTE: null,
	/** Sem busca: a `BuscaGlobal` da API não abre para o financeiro, e a navbar não a mostra (task 69). */
	FINANCEIRO: null,
}

const PLACEHOLDER = 'Buscar por nome ou CPF'

/**
 * G01 · Busca global, na navbar (a instância `g7l2Vp` da C · Busca no b001Qn). O pen desenha a G01
 * como página de resultados (`ysrnR`); aqui ela é a lista que abre sob o campo, com os grupos e as
 * linhas do pen, porque a busca mora na navbar de toda tela e o resultado leva direto à tela certa.
 *
 * É um combobox (padrão da WAI-ARIA com `aria-activedescendant`): o foco fica no campo, as setas
 * andam pelas opções, o Enter abre a destacada, o Esc fecha a lista (e, fechada, limpa o campo).
 * Nada disso tira o foco do campo, então não há foco a devolver; o "Tentar de novo" do erro devolve
 * ao campo depois de clicado.
 */
export function BuscaGlobal({ papel, buscar = buscarNaApi, inicial, aoEscolher }: BuscaGlobalProps) {
	const id = useId()
	const campo = useRef<HTMLInputElement>(null)
	const [termo, setTermo] = useState(inicial?.termo ?? '')
	const [estado, setEstado] = useState<EstadoDaBusca<BuscaGlobalLida>>(
		inicial?.estado ?? { estado: 'ocioso' },
	)
	const [aberta, setAberta] = useState(inicial !== undefined)
	const [destaque, setDestaque] = useState(-1)

	const buscarAgora = useRef(buscar)
	buscarAgora.current = buscar
	const busca = useRef<ReturnType<typeof criarBuscaSemCorrida<BuscaGlobalLida>> | null>(null)
	useEffect(() => {
		const nova = criarBuscaSemCorrida<BuscaGlobalLida>(
			(t, sinal) => buscarAgora.current(t, sinal),
			novo => {
				setEstado(novo)
				setDestaque(-1)
			},
		)
		busca.current = nova
		return () => nova.encerrar()
	}, [])

	const grupos = estado.estado === 'pronto' ? gruposDaBusca(papel, estado.resultado) : []
	const opcoes = grupos.flatMap(g => g.itens)
	const mostrar = aberta && estado.estado !== 'ocioso'
	const idDaOpcao = (item: ItemDaBusca) => `${id}-${item.chave}`
	const ativa = mostrar && destaque >= 0 ? opcoes[destaque] : undefined

	useEffect(() => {
		if (ativa) document.getElementById(idDaOpcao(ativa))?.scrollIntoView?.({ block: 'nearest' })
	})

	function digitar(valor: string) {
		setTermo(valor)
		setAberta(true)
		busca.current?.digitar(valor)
	}

	function escolher(item: ItemDaBusca) {
		setAberta(false)
		aoEscolher?.()
		navegar(item.href)
	}

	function aoTeclar(evento: KeyboardEvent<HTMLInputElement>) {
		const tecla = evento.key
		if (tecla === 'ArrowDown' || tecla === 'ArrowUp') {
			evento.preventDefault()
			if (!mostrar) {
				setAberta(true)
				return
			}
			setDestaque(atual => moverDestaque(atual, opcoes.length, tecla))
		} else if (tecla === 'Enter') {
			if (!ativa) return
			evento.preventDefault()
			escolher(ativa)
		} else if (tecla === 'Escape') {
			// o `preventDefault` avisa a navbar que o Esc foi da busca: a gaveta do celular fica aberta
			if (mostrar) {
				evento.preventDefault()
				setAberta(false)
				setDestaque(-1)
			} else if (termo) {
				evento.preventDefault()
				digitar('')
			}
		}
	}

	function aoSair(evento: FocusEvent<HTMLDivElement>) {
		if (!evento.currentTarget.contains(evento.relatedTarget as Node | null)) {
			setAberta(false)
			setDestaque(-1)
		}
	}

	return (
		// o `onBlur` é o `focusout` do campo e dos botões de dentro: fecha a lista quando o foco sai de tudo
		// biome-ignore lint/a11y/noStaticElementInteractions: não é um controle, só ouve o foco dos filhos
		<div className="dwhub-busca-global" data-slot="busca-global" onBlur={aoSair}>
			<label className="dwhub-busca">
				<Search size={18} />
				<input
					ref={campo}
					type="text"
					role="combobox"
					inputMode="search"
					autoComplete="off"
					spellCheck={false}
					placeholder={PLACEHOLDER}
					aria-label={PLACEHOLDER}
					aria-autocomplete="list"
					aria-expanded={mostrar}
					aria-controls={`${id}-lista`}
					aria-activedescendant={ativa ? idDaOpcao(ativa) : undefined}
					value={termo}
					onChange={evento => digitar(evento.target.value)}
					onFocus={() => setAberta(true)}
					onKeyDown={aoTeclar}
				/>
				{termo ? (
					<button
						type="button"
						className="dwhub-busca-global-limpar"
						aria-label="Limpar a busca"
						// o clique não tira o foco do campo
						onMouseDown={evento => evento.preventDefault()}
						onClick={() => {
							digitar('')
							campo.current?.focus()
						}}
					>
						<X size={16} />
					</button>
				) : null}
			</label>
			{/* anuncia sem ser `role="status"`: a navbar está em toda tela, e o aviso de cada tela (o
			    "Documento anexado.") é achado por esse papel */}
			<p className="dwhub-sr" aria-live="polite" aria-atomic="true">
				{mostrar ? textoDoEstado(estado, opcoes.length) : ''}
			</p>
			<div className="dwhub-busca-global-painel" hidden={!mostrar}>
				{estado.estado === 'buscando' ? <p className="dwhub-busca-global-aviso">Buscando…</p> : null}
				{estado.estado === 'erro' ? (
					<div className="dwhub-busca-global-aviso" data-tom="erro">
						<p>Não foi possível buscar agora.</p>
						<button
							type="button"
							className="dwhub-link"
							onMouseDown={evento => evento.preventDefault()}
							onClick={() => {
								busca.current?.repetir()
								campo.current?.focus()
							}}
						>
							Tentar de novo
						</button>
					</div>
				) : null}
				{estado.estado === 'pronto' && opcoes.length === 0 ? (
					<div className="dwhub-busca-global-aviso">
						<p>Nenhum resultado para “{estado.termo}”.</p>
						{ALCANCE[papel] ? <p className="dwhub-busca-global-dica">{ALCANCE[papel]}</p> : null}
					</div>
				) : null}
				<div id={`${id}-lista`} role="listbox" aria-label="Resultados da busca" hidden={opcoes.length === 0}>
					{grupos.map(grupo => (
						// biome-ignore lint/a11y/useSemanticElements: `fieldset` não cabe num listbox; o grupo de opções é `role="group"`
						<div
							key={grupo.id}
							role="group"
							aria-labelledby={`${id}-${grupo.id}`}
							className="dwhub-busca-global-grupo"
						>
							<div className="dwhub-busca-global-cabecalho" id={`${id}-${grupo.id}`}>
								<span className="dwhub-busca-global-titulo">{grupo.titulo}</span>
								<span className="dwhub-busca-global-contagem">
									{grupo.temMais
										? `os ${grupo.itens.length} primeiros · refine a busca`
										: grupo.itens.length === 1
											? '1 resultado'
											: `${grupo.itens.length} resultados`}
								</span>
							</div>
							{grupo.itens.map(item => {
								const Icone = ICONE[item.tipo]
								return (
									// o foco fica no campo (`aria-activedescendant`): a opção não entra no Tab
									// biome-ignore lint/a11y/useKeyWithClickEvents: o teclado é o do combobox, no campo
									<div
										key={item.chave}
										id={idDaOpcao(item)}
										role="option"
										tabIndex={-1}
										aria-selected={item === ativa}
										className="dwhub-busca-global-opcao"
										data-tipo={item.tipo}
										onMouseDown={evento => evento.preventDefault()}
										onMouseMove={() => setDestaque(opcoes.indexOf(item))}
										onClick={() => escolher(item)}
									>
										<span className="dwhub-busca-global-icone" aria-hidden="true">
											<Icone size={18} />
										</span>
										<span className="dwhub-busca-global-texto">
											<span className="dwhub-busca-global-nome">{item.titulo}</span>
											<span className="dwhub-busca-global-detalhe">{item.detalhe}</span>
										</span>
										{item.etapa ? <Selo tom={item.etapa.tom}>{item.etapa.rotulo}</Selo> : null}
									</div>
								)
							})}
						</div>
					))}
				</div>
			</div>
		</div>
	)
}

function textoDoEstado(estado: EstadoDaBusca<BuscaGlobalLida>, total: number): string {
	if (estado.estado === 'buscando') return 'Buscando…'
	if (estado.estado === 'erro') return 'Não foi possível buscar agora.'
	if (estado.estado === 'pronto')
		return total === 0 ? 'Nenhum resultado.' : total === 1 ? '1 resultado.' : `${total} resultados.`
	return ''
}
