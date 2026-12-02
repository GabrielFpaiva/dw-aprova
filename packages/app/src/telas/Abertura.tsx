import { type FocusEvent, type PointerEvent, type TouchEvent, useRef } from 'react'
import { gestoDoPonteiro, useCarrossel } from '../lib/carrossel'
import { Aviso } from '../ui/Aviso'
import { Botao } from '../ui/Botao'

/**
 * As páginas do carrossel da 01 (task 113). As frases da 2 e da 3 esperam a confirmação da DW. O personagem é o mesmo
 * nas três, o corretor do conjunto de mascotes de 08/10 (o do Instagram), em três poses; cada PNG tem o dobro da caixa
 * de 342×300 em altura e cabe nela inteiro.
 */
export const PAGINAS_DA_ABERTURA = [
	{
		imagem: '/mascote/corretor-pasta.png',
		frase: 'Sua casa começa aqui',
		apoio: 'Apartamentos do Minha Casa Minha Vida em João Pessoa, com apoio dos programas do governo.',
	},
	{
		imagem: '/mascote/corretor-celular.png',
		frase: 'Tudo pelo celular',
		apoio: 'Envie seus documentos e acompanhe cada etapa da compra direto pelo app.',
	},
	{
		imagem: '/mascote/corretor-notebook.png',
		frase: 'Corretor ao seu lado',
		apoio: 'Um corretor da DW acompanha você do primeiro contato até a entrega das chaves.',
	},
] as const

type Props = {
	aoComecar: () => void
	aoEntrar?: () => void
	aviso?: string
	/** O login do DW Hub, para o corretor ou o correspondente que caiu no app do cliente. */
	urlDoHub?: string
	/** A página que abre; as stories medidas na régua abrem cada uma. */
	paginaInicial?: number
	/** Falso, a página fica parada: a story medida não pode trocar no meio da captura. */
	girar?: boolean
}

/**
 * Só o foco de teclado segura o carrossel: o toque no pontinho também dá foco ao botão, e pelo foco puro o carrossel
 * parava para sempre depois do primeiro toque (o mesmo da landing, no `revisar-pr`).
 */
function focoDeTeclado(evento: FocusEvent<HTMLElement>): boolean {
	try {
		return (evento.target as Element).matches(':focus-visible')
	} catch {
		return true
	}
}

/**
 * 01 · Abertura (`vHulV`, e as páginas 2 e 3 do carrossel, `pRSFT` e `w6Bdw`) e a variante com o aviso da sessão que
 * terminou (`qBToN`). "Já tenho conta? Entrar" leva ao
 * mesmo caminho: desde a frente 1 quem já tem cadastro também entra pelo CPF e pelo código.
 *
 * Os três pontinhos são o carrossel da task 113: a página troca sozinha a cada 3 s, o pontinho acompanha, o toque nele
 * vai à página, e o dedo na tela (ou o foco do teclado dentro) segura a troca. Na task 119 o toque na imagem passa para
 * a próxima e o arrasto passa (esquerda) ou volta (direita); depois de qualquer gesto a contagem recomeça do zero. Com o movimento reduzido, nada anda sozinho e
 * a troca não tem fade. As páginas ficam empilhadas no mesmo lugar, e a altura não pula de uma para outra.
 */
export function Abertura({
	aoComecar,
	aoEntrar = aoComecar,
	aviso,
	urlDoHub,
	paginaInicial = 0,
	girar = true,
}: Props) {
	const total = PAGINAS_DA_ABERTURA.length
	const carrossel = useCarrossel(total, { paginaInicial, girar })
	/**
	 * Onde, quando e com qual ponteiro o dedo pousou; o `pointerup` mede o gesto contra isto. Com um pouso aberto, os
	 * eventos de outro ponteiro (o segundo dedo) são ignorados: o que sobe não solta o relógio com o primeiro ainda na
	 * tela, e não mede o gesto contra o pouso do outro.
	 */
	const pouso = useRef<{ x: number; y: number; id: number; instante: number } | null>(null)
	const eDoPouso = (evento: PointerEvent<HTMLElement>) => pouso.current?.id === evento.pointerId
	const soltarDedo = (evento: PointerEvent<HTMLElement>) => {
		if (!eDoPouso(evento)) return
		pouso.current = null
		carrossel.enviar({ tipo: 'SOLTAR', por: 'dedo' })
	}
	/**
	 * O pouso do dedo que o navegador cancelou. No iPhone, o arrasto que sai um pouco na diagonal vira rolagem: o WebKit
	 * manda `pointercancel` e nunca o `pointerup`, e o arrasto se perdia (queixa de 24/11). Os eventos de toque seguem
	 * até o fim: o `touchend` mede o gesto contra este pouso. Pinça (dois dedos) não vale.
	 */
	const pousoCancelado = useRef<{ x: number; y: number; instante: number } | null>(null)
	const dedoDoToque = useRef<number | null>(null)
	const variosDedos = useRef(false)
	const cancelarDedo = (evento: PointerEvent<HTMLElement>) => {
		const inicio = pouso.current
		if (inicio && eDoPouso(evento) && evento.pointerType === 'touch' && !variosDedos.current)
			pousoCancelado.current = { x: inicio.x, y: inicio.y, instante: inicio.instante }
		soltarDedo(evento)
	}
	const tocar = (evento: TouchEvent<HTMLElement>) => {
		if (evento.touches.length > 1) {
			variosDedos.current = true
			pousoCancelado.current = null
			return
		}
		dedoDoToque.current = evento.changedTouches[0]?.identifier ?? null
	}
	const tirarODedo = (evento: TouchEvent<HTMLElement>) => {
		const inicio = pousoCancelado.current
		const dedo = Array.from(evento.changedTouches).find(t => t.identifier === dedoDoToque.current)
		if (evento.touches.length === 0) {
			pousoCancelado.current = null
			dedoDoToque.current = null
		}
		if (variosDedos.current) {
			if (evento.touches.length === 0) variosDedos.current = false
			return
		}
		if (!inicio || !dedo) return
		const gesto = gestoDoPonteiro(inicio, { x: dedo.clientX, y: dedo.clientY }, Date.now() - inicio.instante)
		if (gesto === 'proxima' || gesto === 'anterior') carrossel.enviar({ tipo: 'ARRASTAR', para: gesto })
	}
	const soltarFoco = (evento: FocusEvent<HTMLElement>) => {
		if (!evento.currentTarget.contains(evento.relatedTarget as Node | null))
			carrossel.enviar({ tipo: 'SOLTAR', por: 'foco' })
	}
	return (
		<main className="topo-seguro pe-seguro flex min-h-full flex-col items-center bg-bg-warm">
			{aviso && (
				<div className="w-full px-6 pt-2">
					<Aviso>{aviso}</Aviso>
				</div>
			)}
			{/* mt-4: a folga sob a barra de status; no iPhone de 47 px a logo cai nos 63 px (47 + 16) que o pen desenha (task 119). `mt` no filho: o `.topo-seguro` do pai vence um `pt` da utility. */}
			<img
				src="/marca/dw-aprova-vertical-cores.png"
				alt="DW Aprova"
				className="mt-4 size-24 object-contain"
			/>
			<section
				aria-roledescription="carrossel"
				aria-label="Conheça a DW"
				className="w-full touch-pan-y touch-pinch-zoom"
				onPointerDown={evento => {
					// só o botão principal do mouse (o clique direito abre o menu); toque e caneta têm `button` 0
					if (pouso.current || evento.button !== 0) return
					pousoCancelado.current = null
					pouso.current = {
						x: evento.clientX,
						y: evento.clientY,
						id: evento.pointerId,
						instante: Date.now(),
					}
					carrossel.enviar({ tipo: 'SEGURAR', por: 'dedo' })
				}}
				onPointerUp={evento => {
					const inicio = pouso.current
					if (!inicio || !eDoPouso(evento)) return
					pouso.current = null
					carrossel.enviar({ tipo: 'SOLTAR', por: 'dedo' })
					const gesto = gestoDoPonteiro(
						inicio,
						{ x: evento.clientX, y: evento.clientY },
						Date.now() - inicio.instante,
					)
					if (gesto === 'toque') carrossel.enviar({ tipo: 'TOCAR' })
					else if (gesto) carrossel.enviar({ tipo: 'ARRASTAR', para: gesto })
				}}
				onPointerCancel={cancelarDedo}
				onPointerLeave={soltarDedo}
				onTouchStart={tocar}
				onTouchEnd={tirarODedo}
				onTouchCancel={() => {
					pousoCancelado.current = null
				}}
				onFocus={evento => {
					if (focoDeTeclado(evento)) carrossel.enviar({ tipo: 'SEGURAR', por: 'foco' })
				}}
				onBlur={soltarFoco}
			>
				<div className="grid" aria-live={carrossel.girando && !carrossel.porGesto ? 'off' : 'polite'}>
					{PAGINAS_DA_ABERTURA.map((pagina, indice) => {
						const atual = indice === carrossel.pagina
						return (
							// biome-ignore lint/a11y/useSemanticElements: a página do carrossel é `role="group"` com `aria-roledescription` (WAI-ARIA); `fieldset` é de formulário
							<div
								key={pagina.frase}
								role="group"
								aria-roledescription="página"
								aria-label={`${indice + 1} de ${total}`}
								aria-hidden={!atual}
								inert={!atual}
								className={`col-start-1 row-start-1 transition-opacity duration-500 motion-reduce:transition-none ${atual ? 'opacity-100' : 'opacity-0'}`}
							>
								<div className="flex w-full justify-center px-6 pt-4.5">
									<img src={pagina.imagem} alt="" className="h-75 w-85.5 object-contain" />
								</div>
								<div className="flex w-full flex-col gap-2.5 px-6 pt-6.5">
									<h1 className="font-bold text-display text-ink">{pagina.frase}</h1>
									<p className="text-apoio text-ink-soft">{pagina.apoio}</p>
								</div>
							</div>
						)
					})}
				</div>
				{/* centrados; o pontinho fica com 24 px de toque (WCAG 2.5.8), e a margem negativa devolve a altura do desenho */}
				<div className="px-6 pt-4">
					<div className="flex items-center justify-center">
						{PAGINAS_DA_ABERTURA.map((pagina, indice) => {
							const atual = indice === carrossel.pagina
							return (
								<button
									key={pagina.frase}
									type="button"
									aria-label={`Página ${indice + 1} de ${total}`}
									aria-current={atual ? 'true' : undefined}
									onPointerDown={evento => evento.stopPropagation()}
									onClick={() => carrossel.enviar({ tipo: 'IR', pagina: indice })}
									className="-my-2 flex size-6 items-center justify-center"
								>
									<span
										className={atual ? 'size-2.25 rounded-full bg-ink' : 'size-1.75 rounded-full bg-divider'}
									/>
								</button>
							)
						})}
					</div>
				</div>
			</section>
			<div className="flex-1" />
			<div className="flex w-full flex-col items-center gap-4 px-6 pt-8 pb-7">
				<Botao onClick={aoComecar}>Encontrar meu imóvel</Botao>
				<button type="button" onClick={aoEntrar} className="font-bold text-corpo text-ink leading-natural">
					Já tenho conta? Entrar
				</button>
				{urlDoHub && (
					<a
						href={urlDoHub}
						target="_blank"
						rel="noopener noreferrer"
						className="text-center text-ink-soft text-nota leading-natural"
					>
						Olá! Você é corretor ou correspondente e gostaria de acessar o DW Hub? Clique aqui
					</a>
				)}
			</div>
		</main>
	)
}
