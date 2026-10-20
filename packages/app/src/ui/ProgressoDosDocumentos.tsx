/**
 * `C2 · Etapa Jornada` (`R5uqyx`) nas telas dos documentos: "Documentos" e "N de M enviados" a 15/700, e a trilha de 8
 * com o preenchido no degradê da barra (`bg-progresso`), na proporção do que já foi.
 */
export function ProgressoDosDocumentos({ enviados, total }: { enviados: number; total: number }) {
	const parte = total > 0 ? Math.min(enviados / total, 1) : 0
	return (
		<div className="flex flex-col gap-2.25 px-6 pt-2.5">
			<div className="flex items-center justify-between font-bold text-nota leading-natural">
				<span className="text-ink-soft">Documentos</span>
				<span className="text-ink">
					{enviados} de {total} enviados
				</span>
			</div>
			<div
				role="progressbar"
				aria-label="Documentos enviados"
				aria-valuemin={0}
				aria-valuemax={total}
				aria-valuenow={enviados}
				className="h-2 w-full overflow-hidden rounded-full bg-surface-warm"
			>
				<div className="h-2 rounded-full bg-progresso" style={{ width: `${parte * 100}%` }} />
			</div>
		</div>
	)
}
