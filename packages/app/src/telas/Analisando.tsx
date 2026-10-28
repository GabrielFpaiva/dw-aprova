/**
 * 05 · Analisando (`BFXIr`), com o título da decisão do Gabriel de 16/10. A tela não sabe do crédito: a rota chama o
 * `POST /jornada/credito` e troca esta tela pela 06 ou pela 07. A barra não mede nada (o pedido não tem progresso):
 * é a do pen, parada, e o leitor de tela ouve só que está preparando.
 */
export function Analisando() {
	return (
		<main className="topo-seguro pe-seguro flex min-h-full flex-col bg-bg-warm">
			<div className="flex flex-1 flex-col justify-center gap-5 px-8">
				<img
					src="/mascote/corretor-notebook.png"
					alt=""
					width={326}
					height={220}
					className="h-55 w-full object-contain"
				/>
				<h1 className="font-bold text-ink text-titulo-menor">
					Só um instante, estamos preparando tudo para você
				</h1>
				<p className="text-apoio text-ink-soft">Leva alguns segundos. Pode deixar o aplicativo aberto.</p>
				<div
					role="progressbar"
					aria-label="Preparando"
					className="h-2 w-full overflow-hidden rounded-full bg-surface-warm"
				>
					<div className="h-2 w-42.5 rounded-full bg-progresso" />
				</div>
			</div>
		</main>
	)
}
