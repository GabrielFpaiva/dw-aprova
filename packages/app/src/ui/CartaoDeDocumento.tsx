import { CaretRight, CheckCircle, type Icon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { ItemDeDocumento, type TomDoDocumento } from './ItemDeDocumento'

const CARTAO =
	'flex w-full items-center gap-3.25 rounded-2xl bg-surface p-4 text-left outline-2 outline-divider -outline-offset-2'

type Props = {
	nome: string
	situacao: string
	tom: TomDoDocumento
	icone?: Icon
	/** `seta`: a vaga que se toca; `feito`: o resumo da 05F, com o check verde; `nenhum`: cartão só informativo (05E). */
	fim?: 'seta' | 'feito' | 'nenhum'
	/** Com ele, o cartão é o botão que abre a escolha do arquivo. */
	aoTocar?: () => void
	ocupado?: boolean
	/** O que mais vai junto (o `<input type="file">` escondido do envio). */
	children?: ReactNode
}

/**
 * `C2 · Item Documento` (`cX8y8`) inteiro: o cartão branco com a borda `divider` (1,5 no pen, fora da escala: 2, como
 * na 20.1), o `ItemDeDocumento` e, no fim, a seta ou o check. A vaga que falta é o próprio botão de enviar.
 */
export function CartaoDeDocumento({
	nome,
	situacao,
	tom,
	icone,
	fim = 'seta',
	aoTocar,
	ocupado = false,
	children,
}: Props) {
	const conteudo = (
		<>
			<div className="min-w-0 flex-1">
				<ItemDeDocumento nome={nome} situacao={ocupado ? 'Enviando…' : situacao} tom={tom} icone={icone} />
			</div>
			{fim === 'feito' && <CheckCircle size={24} aria-hidden="true" className="shrink-0 text-green" />}
			{fim === 'seta' && (
				<CaretRight
					weight="bold"
					size={24}
					aria-hidden="true"
					className={`shrink-0 ${tom === 'falta' ? 'text-ink-soft' : 'text-ink-mute'}`}
				/>
			)}
			{children}
		</>
	)
	if (!aoTocar) return <div className={CARTAO}>{conteudo}</div>
	return (
		<button
			type="button"
			aria-busy={ocupado || undefined}
			aria-label={`Enviar ${nome}`}
			onClick={() => {
				if (!ocupado) aoTocar()
			}}
			className={`${CARTAO} aria-busy:opacity-70`}
		>
			{conteudo}
		</button>
	)
}
