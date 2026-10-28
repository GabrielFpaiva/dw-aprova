import { Botao } from '../ui/Botao'
import { Tela } from '../ui/Tela'

/**
 * 07 · Resultado — precisa avaliar (`LFONu`), sem o card do corretor (I5): a jornada parada no corretor desde antes da
 * task 58. Hoje o crédito sempre libera, então ela só aparece quando o bureau voltar (plano R4).
 */
export function ResultadoPrecisaAvaliar({ aoVer }: { aoVer: () => void }) {
	return (
		<Tela
			acoes={
				<>
					<p className="w-full text-center text-ink-mute text-legenda">
						Enquanto isso, você já pode ver os apartamentos.
					</p>
					<Botao onClick={aoVer}>Continuar</Botao>
				</>
			}
		>
			<div className="flex flex-col gap-4.5 px-6 pt-14.5">
				<img
					src="/mascote/correspondente-papeis.png"
					alt=""
					width={342}
					height={220}
					className="h-55 w-full object-contain"
				/>
				<h1 className="font-bold text-ink text-titulo">Vamos olhar seu caso com carinho</h1>
				<p className="text-apoio text-ink-soft">
					Sua análise precisa de uma olhada mais atenta. Isso não é um não: muita gente consegue comprar com
					outras condições.
				</p>
			</div>
		</Tela>
	)
}
