import { CaretDown } from '@phosphor-icons/react'
import { useId } from 'react'

type Props<V extends string> = {
	rotulo: string
	/** O valor escolhido, ou `null` enquanto não há escolha: a caixa diz "Escolha". */
	valor: V | null
	opcoes: { valor: V; rotulo: string }[]
	aoMudar: (valor: V) => void
	/** Só leitura durante o envio: `aria-disabled` e a troca ignorada, nunca o `disabled` nativo (tira o foco). */
	somenteLeitura?: boolean
}

/**
 * O campo de escolha da 05B (`t72xN7`) e da 20.1 (`ya6Df`): rótulo 15/600 `ink-soft`, caixa de 60 em `surface-warm` com
 * raio 14, valor 18 (`ink` escolhido, `ink-mute` "Escolha") e o chevron de 22 à direita. É um `select` nativo, que o
 * leitor de tela e o seletor do celular já sabem usar; o chevron do pen vai por cima, sem pegar o toque.
 */
export function CampoDeEscolha<V extends string>({
	rotulo,
	valor,
	opcoes,
	aoMudar,
	somenteLeitura = false,
}: Props<V>) {
	const id = useId()
	return (
		<div className="flex w-full flex-col gap-2">
			<label htmlFor={id} className="font-semibold text-ink-soft text-nota leading-natural">
				{rotulo}
			</label>
			<div className="relative">
				<select
					id={id}
					value={valor ?? ''}
					aria-disabled={somenteLeitura || undefined}
					onChange={e => {
						if (somenteLeitura) return
						const escolhido = opcoes.find(o => o.valor === e.target.value)
						if (escolhido) aoMudar(escolhido.valor)
					}}
					className={`h-15 w-full appearance-none rounded-campo bg-surface-warm pr-12 pl-4 text-campo outline-none focus:border-2 focus:border-navy ${valor ? 'text-ink' : 'text-ink-mute'}`}
				>
					<option value="" disabled>
						Escolha
					</option>
					{opcoes.map(o => (
						<option key={o.valor} value={o.valor} className="text-ink">
							{o.rotulo}
						</option>
					))}
				</select>
				<CaretDown
					weight="bold"
					size={22}
					aria-hidden="true"
					className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-ink-mute"
				/>
			</div>
		</div>
	)
}
