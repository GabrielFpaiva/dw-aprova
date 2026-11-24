import { Bell } from '@phosphor-icons/react'
import { type KeyboardEvent, useEffect, useId, useRef } from 'react'
import type { PreferenciaAndar } from '../api/tipos'
import { OPCOES_DE_ANDAR } from '../lib/interesse'
import { Botao } from '../ui/Botao'
import { LinhaDeErro } from '../ui/LinhaDeErro'

type Props = {
	preferencia: PreferenciaAndar | null
	aoEscolher: (p: PreferenciaAndar) => void
	aoEnviar: () => void
	/** "Agora não" e o Esc: volta ao imóvel. */
	aoDesistir: () => void
	ocupado: boolean
	erro?: string
	/** Depois do 201 (ou do interesse já registrado): o texto embaixo de "Interesse enviado". */
	enviado?: string
	aoVoltarAosImoveis: () => void
	/** A pré-pergunta do aviso de visita (`t31Avs`, task 31): uma vez, depois do interesse enviado. */
	aviso?: { aoQuerer: () => void; aoRecusar: () => void }
}

/**
 * 17 · Confirmar interesse (`Yhmcp`), com a preferência de andar que a API exige (task 93): três opções em lista
 * (Ruling da PR B). São rádios de verdade, estilizados: uma parada só do Tab, setas para trocar (revisar-pr §6, M9).
 *
 * O diálogo é a tela inteira da rota, então não há nada atrás dele para o Tab alcançar; o foco entra nele ao abrir e
 * ao trocar para o "enviado", e o Esc é o "Agora não" (ou o "Voltar aos imóveis", depois de enviado).
 */
export function ConfirmarInteresse({
	preferencia,
	aoEscolher,
	aoEnviar,
	aoDesistir,
	ocupado,
	erro,
	enviado,
	aoVoltarAosImoveis,
	aviso,
}: Props) {
	const ids = useId()
	const dialogo = useRef<HTMLElement>(null)
	const jaEnviado = enviado !== undefined
	const comAviso = aviso !== undefined
	// biome-ignore lint/correctness/useExhaustiveDependencies: o foco volta ao diálogo quando o conteúdo troca (o cartão do aviso some com o foco num botão dele, revisar-pr §6)
	useEffect(() => {
		dialogo.current?.focus()
	}, [jaEnviado, comAviso])
	const aoTeclar = (e: KeyboardEvent) => {
		if (e.key !== 'Escape') return
		e.preventDefault()
		if (jaEnviado) aoVoltarAosImoveis()
		else aoDesistir()
	}
	return (
		// `my-auto` num contêiner que rola, e não `items-center`: na janela baixa (deitada, zoom) o diálogo passa da
		// altura, e o centro cortaria o título fora de alcance (revisar-pr §5, "Diálogo mais alto que a janela")
		<div className="topo-seguro pe-seguro fixed inset-0 flex overflow-y-auto bg-veu px-6">
			<section
				ref={dialogo}
				role="dialog"
				aria-modal="true"
				aria-labelledby={`${ids}-titulo`}
				tabIndex={-1}
				onKeyDown={aoTeclar}
				className="dialogo-da-coluna my-auto flex w-full flex-col gap-3.5 rounded-dialogo bg-bg-warm px-6 pt-6.5 pb-6 outline-none"
			>
				{jaEnviado ? (
					<>
						<h2 id={`${ids}-titulo`} className="font-bold text-ink text-titulo-do-dialogo">
							Interesse enviado
						</h2>
						<p className="text-apoio text-ink-soft">{enviado}</p>
						{aviso ? (
							<>
								<div className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
									<div className="flex gap-2.5">
										<Bell size={22} aria-hidden="true" className="shrink-0 text-green-dark" />
										<div className="flex flex-col gap-0.5">
											<p className="font-bold text-apoio text-ink">Quer aviso das suas visitas?</p>
											<p className="text-ink-soft text-nota">Avisamos um dia antes e duas horas antes.</p>
										</div>
									</div>
									<Botao tamanho="medio" onClick={aviso.aoQuerer}>
										Quero
									</Botao>
									<Botao tamanho="medio" variante="secundario" onClick={aviso.aoRecusar}>
										Agora não
									</Botao>
								</div>
								{/* com o aviso, a ação principal é o cartão; voltar vira link, como no pen */}
								<button
									type="button"
									onClick={aoVoltarAosImoveis}
									className="toque-44 w-full text-center font-semibold text-apoio text-ink-soft"
								>
									Voltar aos imóveis
								</button>
							</>
						) : (
							<Botao onClick={aoVoltarAosImoveis}>Voltar aos imóveis</Botao>
						)}
					</>
				) : (
					<>
						<h2 id={`${ids}-titulo`} className="font-bold text-ink text-titulo-do-dialogo">
							Enviar seu interesse?
						</h2>
						<p className="text-apoio text-ink-soft">
							Vamos avisar a equipe da DW, e um corretor entra em contato com você.
						</p>
						<div
							role="radiogroup"
							aria-labelledby={`${ids}-andar`}
							className="flex flex-col gap-2 pt-1 pb-1.5"
						>
							<p id={`${ids}-andar`} className="font-bold text-apoio text-ink leading-natural">
								Qual andar você prefere?
							</p>
							{OPCOES_DE_ANDAR.map(opcao => {
								const marcada = preferencia === opcao.valor
								return (
									<label
										key={opcao.valor}
										className={`flex h-13 items-center gap-3 rounded-campo px-4 ${
											marcada
												? 'bg-green-soft outline-2 outline-green-dark -outline-offset-2'
												: 'bg-surface outline-1 outline-divider -outline-offset-1'
										}`}
									>
										<input
											type="radio"
											name={`${ids}-andar`}
											value={opcao.valor}
											checked={marcada}
											onChange={() => aoEscolher(opcao.valor)}
											className="size-5 shrink-0 appearance-none rounded-full border-2 border-ink-mute bg-surface checked:border-green-dark checked:bg-green-dark focus-visible:outline-2 focus-visible:outline-navy focus-visible:outline-offset-2"
										/>
										<span
											className={`text-apoio text-ink leading-natural ${marcada ? 'font-bold' : 'font-semibold'}`}
										>
											{opcao.rotulo}
										</span>
									</label>
								)
							})}
						</div>
						{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
						<Botao onClick={aoEnviar} ocupado={ocupado}>
							Enviar interesse
						</Botao>
						<button
							type="button"
							onClick={aoDesistir}
							className="w-full text-center font-semibold text-apoio text-ink-soft leading-natural"
						>
							Agora não
						</button>
					</>
				)}
			</section>
		</div>
	)
}
