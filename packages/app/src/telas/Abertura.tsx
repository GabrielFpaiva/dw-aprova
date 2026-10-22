import type { FocusEvent } from 'react'
import { useCarrossel } from '../lib/carrossel'
import { Aviso } from '../ui/Aviso'
import { Botao } from '../ui/Botao'

/**
 * As páginas do carrossel da 01 (task 113). As frases da 2 e da 3 esperam a confirmação da DW. Cada ilustração tem o
 * tamanho de desenho dela (o PNG é o dobro), o mesmo das telas que já a usam (05 e 06), centrada na caixa da página 1.
 */
export const PAGINAS_DA_ABERTURA = [
	{
		imagem: '/mascote/abertura.png',
		tamanho: 'h-75 w-85.5',
		frase: 'Sua casa começa aqui',
		apoio: 'Apartamentos do Minha Casa Minha Vida em João Pessoa, com apoio dos programas do governo.',
	},
	{
		imagem: '/mascote/analise.png',
		tamanho: 'h-55 w-81.5',
		frase: 'Tudo pelo celular',
		apoio: 'Envie seus documentos e acompanhe cada etapa da compra direto pelo app.',
	},
	{
		imagem: '/mascote/pode-continuar.png',
		tamanho: 'h-55 w-85.5',
		frase: 'Corretor ao seu lado',
		apoio: 'Um corretor da DW acompanha você do primeiro contato até a entrega das chaves.',
	},
] as const

type Props = {
	aoComecar: () => void
	aviso?: string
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
 * 01 · Abertura (`vHulV`, e as páginas 2 e 3 do carrossel, `bdOz1` e `NO70V`) e a variante com o aviso da sessão que
 * terminou (`qBToN`). "Já tenho conta — Entrar" leva ao
 * mesmo caminho: desde a frente 1 quem já tem cadastro também entra pelo CPF e pelo código.
 *
 * Os três pontinhos são o carrossel da task 113: a página troca sozinha, o pontinho acompanha, o toque nele vai à
 * página, e o dedo na tela (ou o foco do teclado dentro) segura a troca. Com o movimento reduzido, nada anda sozinho e
 * a troca não tem fade. As páginas ficam empilhadas no mesmo lugar, e a altura não pula de uma para outra.
 */
export function Abertura({ aoComecar, aviso, paginaInicial = 0, girar = true }: Props) {
	const total = PAGINAS_DA_ABERTURA.length
	const carrossel = useCarrossel(total, { paginaInicial, girar })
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
			<img src="/marca/monograma-cores.png" alt="DW Imóveis" className="h-19.25 w-21.25 object-contain" />
			<section
				aria-roledescription="carrossel"
				aria-label="Conheça a DW"
				className="w-full"
				onPointerDown={() => carrossel.enviar({ tipo: 'SEGURAR', por: 'dedo' })}
				onPointerUp={() => carrossel.enviar({ tipo: 'SOLTAR', por: 'dedo' })}
				onPointerCancel={() => carrossel.enviar({ tipo: 'SOLTAR', por: 'dedo' })}
				onPointerLeave={() => carrossel.enviar({ tipo: 'SOLTAR', por: 'dedo' })}
				onFocus={evento => {
					if (focoDeTeclado(evento)) carrossel.enviar({ tipo: 'SEGURAR', por: 'foco' })
				}}
				onBlur={soltarFoco}
			>
				<div className="grid" aria-live={carrossel.girando ? 'off' : 'polite'}>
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
									<div className="flex h-75 w-85.5 items-center justify-center">
										<img src={pagina.imagem} alt="" className={pagina.tamanho} />
									</div>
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
			<div className="flex w-full flex-col items-center gap-4 px-6 pb-7">
				<Botao onClick={aoComecar}>Encontrar meu imóvel</Botao>
				<button type="button" onClick={aoComecar} className="font-bold text-corpo text-ink leading-natural">
					Já tenho conta — Entrar
				</button>
			</div>
		</main>
	)
}
