import type { CSSProperties } from 'react'
import { espaco } from '@/lib/hub/escala'

/** Pares rótulo → valor com divisória (A04 · Dados, yrRIK; A08 · Valores, NwaqO; C03 · Dados, f0prbl). */
export function ListaDados({
	dados,
	respiro = 11,
	peso = 700,
	rotuloFixo = false,
}: {
	/** `tom`: o valor em $danger (o prazo vencendo da A16) ou $text-muted (o que ainda falta). */
	dados: { rotulo: string; valor: string; tom?: 'danger' | 'apagado' }[]
	respiro?: 8 | 11
	/** Peso do valor: 700 no A04/A08, 600 na C03 ("Sobre o arquivo"). */
	peso?: 600 | 700
	/**
	 * C03: o rótulo tem 130 fixos e o valor ocupa o resto, alinhado à direita — valor longo quebra
	 * linha em vez de empurrar o rótulo. No A04/A08 é o contrário: o rótulo estica.
	 */
	rotuloFixo?: boolean
}) {
	return (
		<dl
			className="dwhub-lista dwhub-dados"
			data-rotulo-fixo={rotuloFixo || undefined}
			style={{ '--dado-respiro': espaco(respiro), '--dado-peso': peso } as CSSProperties}
		>
			{dados.map(dado => (
				<div key={dado.rotulo} className="dwhub-dado">
					<dt>{dado.rotulo}</dt>
					<dd data-tom={dado.tom}>{dado.valor}</dd>
				</div>
			))}
		</dl>
	)
}
