import { Check } from 'lucide-react'
import { Aviso } from '../ui/Aviso'
import { Botao } from '../ui/Botao'
import { LinhaDeErro } from '../ui/LinhaDeErro'
import { Apoio, Tela, Titulo } from '../ui/Tela'

type Props = {
	marcado: boolean
	aoMarcar: (marcado: boolean) => void
	aoAutorizar: () => void
	aoVoltar: () => void
	urlDosTermos: string
	/** "Os termos mudaram…" (`TERMOS_DESATUALIZADOS`, variante `q8S1BS`): o aviso toma o lugar da intro. */
	aviso?: string
	erro?: string
}

const ITENS = [
	['O que pedimos', 'Seu CPF e o seu e-mail.'],
	['Para que serve', 'Confirmar que é você e mostrar os imóveis da DW.'],
	['Seus dados', 'Ficam protegidos. Não vendemos nem repassamos suas informações.'],
] as const

/** 03 · Consentimento (`oG4QT`). O aceite vai à API com a versão dos termos, na identificação. */
export function Consentimento({
	marcado,
	aoMarcar,
	aoAutorizar,
	aoVoltar,
	urlDosTermos,
	aviso,
	erro,
}: Props) {
	return (
		<Tela
			voltar={aoVoltar}
			topo={
				aviso && (
					<div className="px-6 py-1">
						<Aviso>{aviso}</Aviso>
					</div>
				)
			}
			gapDasAcoes="gap-3.5"
			acoes={
				<>
					<Botao onClick={aoAutorizar}>Autorizar e continuar</Botao>
					<a
						href={urlDosTermos}
						target="_blank"
						rel="noopener noreferrer"
						className="font-semibold text-corpo text-ink-soft leading-natural"
					>
						Ler os termos completos
					</a>
				</>
			}
		>
			<div className="flex flex-col gap-3.5 px-6 pt-3">
				<Titulo menor>Precisamos da sua autorização</Titulo>
				{!aviso && <Apoio>Antes de começar, veja o que pedimos e para que serve.</Apoio>}
				<dl className="flex flex-col pt-2">
					{ITENS.map(([titulo, descricao], i) => (
						<div
							key={titulo}
							className={`flex flex-col gap-1 py-4 ${i > 0 ? 'border-divider border-t' : ''}`}
						>
							<dt className="font-bold text-campo text-ink">{titulo}</dt>
							<dd className="text-corpo text-ink-soft">{descricao}</dd>
						</div>
					))}
				</dl>
				<div className="h-px bg-divider" />
				<label className="flex gap-3.25 pt-1.5">
					{/* o campo de verdade cobre a caixa desenhada: tocável e clicável, e o leitor de tela o anuncia */}
					<span className="relative size-6.5 shrink-0">
						<input
							type="checkbox"
							checked={marcado}
							onChange={e => aoMarcar(e.target.checked)}
							className="peer absolute inset-0 size-full cursor-pointer opacity-0"
						/>
						<span
							aria-hidden="true"
							className={`flex size-full items-center justify-center rounded-marca border-2 border-ink peer-focus-visible:outline-2 peer-focus-visible:outline-navy ${marcado ? 'bg-ink text-surface' : 'bg-bg-warm'}`}
						>
							{marcado && <Check size={18} strokeWidth={3} />}
						</span>
					</span>
					<span className="text-apoio text-ink">
						Autorizo o uso do meu CPF para me identificar e mostrar os imóveis da DW.
					</span>
				</label>
				{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
			</div>
		</Tela>
	)
}
