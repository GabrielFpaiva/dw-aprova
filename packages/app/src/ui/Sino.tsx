import { Bell, BellRinging } from '@phosphor-icons/react'
import { type RefObject, useEffect, useRef, useState } from 'react'
import { type Aviso, deveBalancar, naoLidos, numeroDoSino, quandoChegou, rotuloDoSino } from '../lib/avisos'
import { iconeDoAviso } from '../lib/iconeDoAviso'
import { useMovimentoReduzido } from '../lib/movimento'

export const ID_DO_PAINEL = 'painel-de-notificacoes'

/**
 * Quantas vezes o sino balançou nesta tela: sobe a cada aviso novo, e a chave nova no ícone recomeça a animação. Com o
 * movimento reduzido, não balança (e o `estilos.css` também desliga a animação, por garantia).
 */
function useBalanco(novas: number): number {
	const reduzido = useMovimentoReduzido()
	const anterior = useRef(novas)
	const [vezes, setVezes] = useState(0)
	useEffect(() => {
		if (deveBalancar(anterior.current, novas) && !reduzido) setVezes(v => v + 1)
		anterior.current = novas
	}, [novas, reduzido])
	return vezes
}

/**
 * `C2 · Sino` (`O184o7`, task 112): o botão de 44 no topo do Explorar. Sem aviso, o sino; com avisos novos, o sino
 * tocando e o número (`A1COVF`); aberto, cheio em `green-dark` e sem número (`K24kbd`). O número muda o nome do botão
 * ("3 notificações novas"), e o aviso que chega é anunciado por uma região `aria-live` fora do botão (sem o papel
 * `status`, que é do aviso da tela: revisar-pr §6).
 */
export function Sino({
	avisos,
	aberto,
	aoAlternar,
	botao,
}: {
	avisos: readonly Aviso[]
	aberto: boolean
	aoAlternar: () => void
	botao?: RefObject<HTMLButtonElement | null>
}) {
	const novasNaCaixa = naoLidos(avisos)
	const novas = aberto ? 0 : novasNaCaixa
	const vezes = useBalanco(novasNaCaixa)
	const Icone = novas > 0 ? BellRinging : Bell
	return (
		<>
			<button
				ref={botao}
				type="button"
				aria-label={rotuloDoSino(novas)}
				aria-expanded={aberto}
				aria-controls={ID_DO_PAINEL}
				onClick={aoAlternar}
				className={`pointer-events-auto relative flex size-11 shrink-0 items-center justify-center rounded-full shadow-busca ${aberto ? 'bg-green-dark text-surface' : 'bg-surface text-green-dark'}`}
			>
				<span key={vezes} aria-hidden="true" className={vezes > 0 ? 'sino-balancando flex' : 'flex'}>
					<Icone size={24} />
				</span>
				{novas > 0 && (
					<span
						aria-hidden="true"
						className="absolute -top-1 left-6.5 h-5 min-w-5 rounded-full bg-navy px-1.5 text-center font-extrabold text-mini text-surface leading-5 ring-2 ring-green-soft"
					>
						{numeroDoSino(novas)}
					</span>
				)}
			</button>
			<span aria-live="polite" className="sr-only">
				{novas > 0 ? rotuloDoSino(novas) : ''}
			</span>
		</>
	)
}

const NOTA = 'Aqui aparecem os avisos das suas visitas.'

/**
 * O painel do sino aberto (`K24kbd`; vazio, `imFw7`): os avisos deste aparelho, o mais novo primeiro, cada um com o ícone
 * do seu tipo (`iconeDoAviso`, só enfeite: o título diz o que é) e a hora contada de quando o painel abriu. O novo leva a
 * marca verde (e "Nova" para o leitor de tela). Tocar num aviso leva à Minha compra, como o toque na notificação (o app
 * não tem tela de visita). O painel encolhe até a barra de baixo, e a lista rola dentro dele (a caixa guarda até 20).
 */
export function PainelDeAvisos({
	avisos,
	agora,
	aoVerAviso,
}: {
	avisos: readonly Aviso[]
	agora: number
	aoVerAviso: () => void
}) {
	const vazio = avisos.length === 0
	return (
		<section
			id={ID_DO_PAINEL}
			aria-labelledby="titulo-do-painel"
			className={`pointer-events-auto flex min-h-0 w-full flex-col rounded-busca bg-surface shadow-busca ${vazio ? 'gap-1.5 p-4.5 pb-5' : 'px-4.5 pt-4.5'}`}
		>
			<h2 id="titulo-do-painel" className="shrink-0 font-extrabold text-campo text-ink">
				Notificações
			</h2>
			{vazio ? (
				<>
					<p className="font-semibold text-corpo text-ink-soft">Nenhuma notificação por enquanto.</p>
					<p className="text-ink-mute text-legenda">{NOTA}</p>
				</>
			) : (
				<>
					<ul className="flex min-h-0 flex-col divide-y divide-divider overflow-y-auto">
						{avisos.map(a => {
							const quando = quandoChegou(a.chegouEm, agora)
							const Icone = iconeDoAviso(a.tipo)
							return (
								<li key={a.id}>
									<button
										type="button"
										onClick={aoVerAviso}
										className="flex w-full items-center gap-3 py-3.5 text-left"
									>
										<span
											aria-hidden="true"
											className="flex size-10 shrink-0 items-center justify-center rounded-full bg-green-soft text-green-dark"
										>
											<Icone size={20} />
										</span>
										<span className="flex min-w-0 flex-1 flex-col gap-0.5">
											<span
												className={`text-corpo ${a.lido ? 'font-semibold text-ink-soft' : 'font-bold text-ink'}`}
											>
												{!a.lido && <span className="sr-only">Nova: </span>}
												{a.titulo}
											</span>
											{a.corpo && <span className="text-ink-soft text-nota">{a.corpo}</span>}
											{quando && <span className="text-ink-mute text-legenda">{quando}</span>}
										</span>
										{!a.lido && (
											<span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-green" />
										)}
									</button>
								</li>
							)
						})}
					</ul>
					<p className="shrink-0 border-divider border-t pt-3 pb-4 text-ink-mute text-legenda">{NOTA}</p>
				</>
			)}
		</section>
	)
}
