import { CheckCircle, FileText, FileX, type Icon, IdentificationCard } from '@phosphor-icons/react'

export type TomDoDocumento = 'falta' | 'devolvido' | 'revisao' | 'aprovado'

const TOM: Record<TomDoDocumento, { caixa: string; cor: string; icone: Icon }> = {
	falta: { caixa: 'bg-surface-warm', cor: 'text-ink-soft', icone: FileText },
	devolvido: { caixa: 'bg-warn-soft', cor: 'text-warn-text', icone: FileX },
	revisao: { caixa: 'bg-navy-soft', cor: 'text-navy', icone: FileText },
	aprovado: { caixa: 'bg-green-soft', cor: 'text-green-dark', icone: CheckCircle },
}

/**
 * `C2 · Item Documento` (`cX8y8`) sem a seta: a caixa do ícone, o nome e a situação, na cor do tom. O pen pede raio
 * 13 na caixa, fora da escala: 12 é o token mais perto (achado contra o pen). A identidade leva o ícone de documento
 * com foto (`id-card`, como na `oIOwy`).
 */
export function ItemDeDocumento({
	nome,
	situacao,
	tom,
	identidade = false,
	icone: iconeProprio,
}: {
	nome: string
	situacao: string
	tom: TomDoDocumento
	identidade?: boolean
	/** O ícone que o desenho pede no lugar do do tom (o resumo da 05F: `id-card`, `file-text`, `house`). */
	icone?: Icon
}) {
	const { caixa, cor, icone } = TOM[tom]
	const Icone = iconeProprio ?? (identidade && tom === 'devolvido' ? IdentificationCard : icone)
	return (
		<div className="flex items-center gap-3.25">
			<span className={`flex size-11.5 shrink-0 items-center justify-center rounded-xl ${caixa}`}>
				<Icone size={22} aria-hidden="true" className={cor} />
			</span>
			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				<p className="font-bold text-apoio text-ink leading-tight">{nome}</p>
				<p className={`font-bold text-nota leading-tight ${cor}`}>{situacao}</p>
			</div>
		</div>
	)
}
