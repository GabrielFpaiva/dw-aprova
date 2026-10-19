import { limparCodigo } from '../lib/mascaras'

type Props = { valor: string; aoMudar: (codigo: string) => void; erro?: boolean; readOnly?: boolean }

/**
 * Seis `C2 · Caixa do código` (`a2gvrA`: 48 × 56, raio 14, dígito 24/700) sobre um único campo invisível, que recebe
 * a digitação e a colagem. **Sem `maxLength`**: quem limita é o `limparCodigo`, senão "123 456" colado viraria
 * "12345" (I14 da revisão do plano). A próxima caixa a preencher tem a borda de 2; no erro, todas em `warn-text`.
 */
export function CaixasDoCodigo({ valor, aoMudar, erro = false, readOnly }: Props) {
	const digitos = limparCodigo(valor)
	return (
		<div className="relative flex w-full justify-between pt-2">
			{Array.from({ length: 6 }, (_, i) => {
				const ativa = !erro && i === digitos.length
				const borda = erro ? 'border-2 border-warn-text' : ativa ? 'border-2 border-ink' : ''
				return (
					<span
						// biome-ignore lint/suspicious/noArrayIndexKey: as seis caixas são posições fixas
						key={i}
						aria-hidden="true"
						className={`flex h-14 w-12 items-center justify-center rounded-campo bg-surface-warm font-bold text-digito text-ink ${borda}`}
					>
						{digitos[i] ?? ''}
					</span>
				)
			})}
			<input
				aria-label="Código de 6 números"
				inputMode="numeric"
				autoComplete="one-time-code"
				value={digitos}
				readOnly={readOnly}
				onChange={e => aoMudar(limparCodigo(e.target.value))}
				className="absolute inset-0 h-full w-full cursor-text opacity-0"
			/>
		</div>
	)
}
