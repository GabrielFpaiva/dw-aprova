/** O carregando das telas: o anel girando com o texto embaixo (o anel não é lido; o texto, sim). */
export function Carregando({ texto, className = '' }: { texto: string; className?: string }) {
	return (
		<div aria-busy="true" role="status" className={`flex flex-col items-center gap-3 py-8 ${className}`}>
			<span
				aria-hidden="true"
				className="size-10 animate-spin rounded-full border-4 border-green-soft border-t-green motion-reduce:animate-none"
			/>
			<p className="font-medium text-ink-mute text-nota">{texto}</p>
		</div>
	)
}
