/** Uma linha com título, detalhe e o interruptor (C06; também o rodízio de leads do perfil). */
export function Interruptor(props: {
	titulo: string
	detalhe: string
	ligado: boolean
	desabilitado?: boolean
	aoAlternar?: () => void
}) {
	return (
		<label className="dwhub-interruptor-linha" data-desabilitado={props.desabilitado || undefined}>
			<span className="dwhub-linha-acao-copy">
				<strong>{props.titulo}</strong>
				<span>{props.detalhe}</span>
			</span>
			<input
				type="checkbox"
				role="switch"
				className="dwhub-interruptor"
				data-slot="interruptor"
				aria-checked={props.ligado}
				checked={props.ligado}
				disabled={props.desabilitado}
				onChange={() => props.aoAlternar?.()}
			/>
		</label>
	)
}
