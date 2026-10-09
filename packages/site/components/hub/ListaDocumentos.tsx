import { Check, FilePlus, Hourglass, type LucideIcon, X } from 'lucide-react'
import Link from 'next/link'
import { LinkDeAcao } from './LinkDeAcao'

/**
 * Os estados de `SituacaoDocumento` (packages/api/src/documento) que a checklist mostra, e o `PEDIDO`: o
 * documento personalizado que alguém pediu e ninguém anexou ainda (task 89).
 */
export type SituacaoDocumentoLista = 'APROVADO' | 'AGUARDANDO_REVISAO' | 'DEVOLVIDO' | 'PEDIDO'

const SITUACAO: Record<
	SituacaoDocumentoLista,
	{ rotulo: string; icone: LucideIcon; tom: 'green' | 'warn' | 'danger' }
> = {
	APROVADO: { rotulo: 'Aprovado', icone: Check, tom: 'green' },
	AGUARDANDO_REVISAO: { rotulo: 'Em revisão', icone: Hourglass, tom: 'warn' },
	DEVOLVIDO: { rotulo: 'Correção', icone: X, tom: 'danger' },
	PEDIDO: { rotulo: 'Pedido', icone: FilePlus, tom: 'warn' },
}

/** Checklist de documentos (A08 · Itens, F47qj). */
export function ListaDocumentos({
	documentos,
}: {
	documentos: {
		id: string
		nome: string
		situacao: SituacaoDocumentoLista
		href?: string
		/** Task 97: o pedido que quem lê pode cancelar; a API diz quando (`podeCancelar`). */
		aoCancelar?: () => void
	}[]
}) {
	return (
		<ul className="dwhub-lista dwhub-documentos">
			{documentos.map(doc => {
				const s = SITUACAO[doc.situacao]
				return (
					<li key={doc.id} className="dwhub-documento" data-tom={s.tom}>
						<span className="dwhub-documento-marca">
							<s.icone size={12} />
						</span>
						{doc.href ? (
							<Link className="dwhub-documento-nome dwhub-celula-link" href={doc.href}>
								{doc.nome}
							</Link>
						) : (
							<span className="dwhub-documento-nome">{doc.nome}</span>
						)}
						<strong>{s.rotulo}</strong>
						{doc.aoCancelar ? (
							<LinkDeAcao tom="danger" rotulo={`Cancelar pedido: ${doc.nome}`} aoClicar={doc.aoCancelar}>
								Cancelar pedido
							</LinkDeAcao>
						) : null}
					</li>
				)
			})}
		</ul>
	)
}
