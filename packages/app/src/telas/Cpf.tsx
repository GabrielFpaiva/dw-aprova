import { Lock } from '@phosphor-icons/react'
import { formatarCpf, limparCpf } from '../lib/mascaras'
import { Botao } from '../ui/Botao'
import { Campo } from '../ui/Campo'
import { Apoio, Tela, Titulo } from '../ui/Tela'

type Props = {
	valor: string
	aoMudar: (digitos: string) => void
	aoContinuar: () => void
	aoVoltar: () => void
	rotuloDoBotao?: string
	ocupado: boolean
	erro?: string
}

/** 04 · CPF (`cRRk4`) e o campo em erro (`Jojj8`). O CPF colado com pontos vira só dígitos antes de qualquer coisa. */
export function Cpf({
	valor,
	aoMudar,
	aoContinuar,
	aoVoltar,
	ocupado,
	erro,
	rotuloDoBotao = 'Iniciar análise',
}: Props) {
	return (
		<Tela
			voltar={aoVoltar}
			acoes={
				<Botao ocupado={ocupado} onClick={aoContinuar}>
					{rotuloDoBotao}
				</Botao>
			}
		>
			<div className="flex flex-col gap-4 px-6 pt-4">
				<Titulo>Vamos começar pelo seu CPF</Titulo>
				<Apoio>Em poucos segundos você já sabe se pode seguir com a compra.</Apoio>
				<Campo
					rotulo="CPF"
					inputMode="numeric"
					autoComplete="off"
					placeholder="000.000.000-00"
					value={formatarCpf(valor)}
					onChange={e => aoMudar(limparCpf(e.target.value))}
					readOnly={ocupado}
					erro={erro}
				/>
				<p className="flex items-center gap-2.25 text-ink-mute text-nota">
					<Lock size={20} aria-hidden="true" className="shrink-0" />
					Usamos o seu CPF para identificar você e mostrar os imóveis da DW.
				</p>
			</div>
		</Tela>
	)
}
