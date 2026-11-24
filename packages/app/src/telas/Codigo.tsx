import { limparCodigo } from '../lib/mascaras'
import { Botao } from '../ui/Botao'
import { CaixasDoCodigo } from '../ui/CaixasDoCodigo'
import { LinhaDeErro } from '../ui/LinhaDeErro'
import { Apoio, Tela, Titulo } from '../ui/Tela'

type Props = {
	destino: string
	valor: string
	aoMudar: (codigo: string) => void
	aoEntrar: () => void
	aoReenviar: () => void
	aoVoltar: () => void
	segundosParaReenviar: number
	ocupado: boolean
	reenviando?: boolean
	erro?: string
}

const relogio = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/**
 * 04.2 · Código (`sdlnV`) e com erro (`aUzdz`). "Entrar" fica bloqueado até os 6 números; "Reenviar código" aparece
 * depois de 30 s (antes, "Reenviar em 0:SS"). O campo fica só leitura com o pedido em voo, e um pedido por vez: com o
 * "Entrar" em voo o "Reenviar" fica sem ação, e o contrário (review da #285; a rota usa uma trava só para os dois).
 */
export function Codigo({
	destino,
	valor,
	aoMudar,
	aoEntrar,
	aoReenviar,
	aoVoltar,
	segundosParaReenviar,
	ocupado,
	reenviando = false,
	erro,
}: Props) {
	const completo = valor.length === 6
	return (
		<Tela
			voltar={aoVoltar}
			acoes={
				<Botao
					variante={completo ? 'primario' : 'bloqueado'}
					ocupado={ocupado}
					aria-disabled={!completo || reenviando || undefined}
					onClick={() => !reenviando && aoEntrar()}
				>
					Entrar
				</Botao>
			}
		>
			<div className="flex flex-col gap-4 px-6 pt-4">
				<Titulo>Digite o código</Titulo>
				<Apoio>Mandamos 6 números para {destino}. Ele vale por 10 minutos.</Apoio>
				<CaixasDoCodigo valor={valor} aoMudar={aoMudar} erro={erro !== undefined} readOnly={ocupado} />
				{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
				<button
					type="button"
					aria-disabled={ocupado || undefined}
					onClick={async () => {
						if (ocupado) return
						// shortcut: o iOS pede "Colar" a cada leitura; sem permissão, o campo segue aceitando a digitação
						try {
							aoMudar(limparCodigo(await navigator.clipboard.readText()))
						} catch {}
					}}
					className="toque-44 self-start font-bold text-corpo text-green-dark leading-natural underline"
				>
					Colar código
				</button>
				{segundosParaReenviar > 0 ? (
					<p className="font-semibold text-corpo text-ink-mute leading-natural">
						Reenviar em {relogio(segundosParaReenviar)}
					</p>
				) : (
					<button
						type="button"
						aria-busy={reenviando || undefined}
						aria-disabled={ocupado || undefined}
						onClick={() => !reenviando && !ocupado && aoReenviar()}
						className="toque-44 self-start font-bold text-corpo text-green-dark leading-natural underline"
					>
						Reenviar código
					</button>
				)}
			</div>
		</Tela>
	)
}
