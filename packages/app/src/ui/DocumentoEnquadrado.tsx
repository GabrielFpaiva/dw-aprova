import { Check, User } from '@phosphor-icons/react'

/** Os oito cantos verdes de 46 × 5 (`mEBSb`): dois em cada quina, um deitado e um em pé. */
const CANTOS = [
	'top-0 left-0 h-1.25 w-11.5',
	'top-0 left-0 h-11.5 w-1.25',
	'top-0 right-0 h-1.25 w-11.5',
	'top-0 right-0 h-11.5 w-1.25',
	'bottom-0 left-0 h-1.25 w-11.5',
	'bottom-0 left-0 h-11.5 w-1.25',
	'bottom-0 right-0 h-1.25 w-11.5',
	'bottom-0 right-0 h-11.5 w-1.25',
]

/**
 * `C2 · Documento Enquadrado` (`mEBSb`): a moldura de cantos com o cartão de exemplo (04B) ou a foto tirada (04C), e o
 * selo verde quando o rosto foi achado.
 */
export function DocumentoEnquadrado({ foto, aprovado = false }: { foto?: string; aprovado?: boolean }) {
	return (
		<div className="relative mx-auto h-57.5 w-85.5 shrink-0">
			{CANTOS.map(c => (
				<span key={c} className={`absolute rounded-full bg-green ${c}`} />
			))}
			<div className="absolute top-6.25 left-5.25 h-45 w-75 overflow-hidden rounded-documento bg-navy">
				{foto ? (
					<img src={foto} alt="A foto do documento" className="size-full object-cover" />
				) : (
					<div className="flex gap-4 p-4.5">
						<span className="flex h-25 w-19.5 shrink-0 items-center justify-center rounded-retrato bg-cartao-retrato">
							<User size={38} weight="fill" aria-hidden="true" className="text-cartao-icone" />
						</span>
						<span className="flex flex-1 flex-col gap-2.75 pt-1.5">
							<span className="h-3.25 rounded-full bg-cartao-linha" />
							<span className="h-2.5 w-28 rounded-full bg-cartao-retrato" />
							<span className="h-2.5 rounded-full bg-cartao-retrato" />
							<span className="h-2.5 w-21 rounded-full bg-cartao-retrato" />
						</span>
					</div>
				)}
			</div>
			{aprovado && (
				<span className="absolute top-36.75 left-65.75 flex size-15 items-center justify-center rounded-full border-4 border-bg-warm bg-green">
					<Check size={30} weight="bold" aria-hidden="true" className="text-white" />
				</span>
			)}
		</div>
	)
}
