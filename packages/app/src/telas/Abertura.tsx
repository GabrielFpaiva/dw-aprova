import { Aviso } from '../ui/Aviso'
import { Botao } from '../ui/Botao'

type Props = { aoComecar: () => void; aviso?: string }

/**
 * 01 · Abertura (`vHulV`) e a variante com o aviso da sessão que terminou (`qBToN`). "Já tenho conta — Entrar" leva ao
 * mesmo caminho: desde a frente 1 quem já tem cadastro também entra pelo CPF e pelo código.
 */
export function Abertura({ aoComecar, aviso }: Props) {
	return (
		<main className="topo-seguro pe-seguro flex min-h-full flex-col items-center bg-bg-warm">
			{aviso && (
				<div className="w-full px-6 pt-2">
					<Aviso>{aviso}</Aviso>
				</div>
			)}
			<img src="/marca/monograma-cores.png" alt="DW Imóveis" className="h-19.25 w-21.25 object-contain" />
			<div className="flex w-full justify-center px-6 pt-4.5">
				<img src="/mascote/abertura.png" alt="" className="h-75 w-85.5" />
			</div>
			<div className="flex w-full flex-col gap-2.5 px-6 pt-6.5">
				<h1 className="font-bold text-display text-ink">Sua casa começa aqui</h1>
				<p className="text-apoio text-ink-soft">
					Apartamentos do Minha Casa Minha Vida em João Pessoa, com apoio dos programas do governo.
				</p>
				<div className="flex items-center gap-1.75 pt-1.5" aria-hidden="true">
					<span className="size-2.25 rounded-full bg-ink" />
					<span className="size-1.75 rounded-full bg-divider" />
					<span className="size-1.75 rounded-full bg-divider" />
				</div>
			</div>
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
