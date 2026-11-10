import { Botao } from '../ui/Botao'
import { Tela } from '../ui/Tela'

/** 06 · Resultado — pode continuar (`A96eq`): reação local da 05 ao crédito liberado (plano R4). */
export function ResultadoPodeContinuar({ aoVer }: { aoVer: () => void }) {
	return (
		<Tela acoes={<Botao onClick={aoVer}>Continuar</Botao>}>
			<div className="flex flex-col gap-4.5 px-6 pt-17.5">
				<img
					src="/mascote/corretor-celular.png"
					alt=""
					width={342}
					height={220}
					className="h-55 w-full object-contain"
				/>
				<h1 className="font-bold text-ink text-titulo">Ótima notícia! Você pode continuar</h1>
				<p className="text-apoio text-ink-soft">Você já pode ver os apartamentos disponíveis.</p>
			</div>
		</Tela>
	)
}
