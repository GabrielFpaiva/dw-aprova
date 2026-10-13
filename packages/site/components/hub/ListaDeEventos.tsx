import {
	Download,
	FilePlus,
	Handshake,
	KeyRound,
	Landmark,
	type LucideIcon,
	Repeat,
	ShieldAlert,
	UserRoundCog,
} from 'lucide-react'

/**
 * Os tipos de evento que a auditoria desenha. Não é o enum da API — é o que a tela sabe pintar;
 * quem liga a tela à API traduz a ação de lá (`lib/hub/leituraDaAuditoria`).
 */
export type TipoEventoAuditoria =
	| 'DOCUMENTO_BAIXADO'
	| 'ACESSO_NEGADO'
	| 'RETORNO_CAIXA'
	| 'DOCUMENTO_ANEXADO'
	| 'TROCA_APROVADA'
	| 'LEAD_LIBERADO'
	| 'CORRESPONDENTE_ATRIBUIDO'
	| 'NEGOCIACAO_INICIADA'

export const TIPO_DO_EVENTO: Record<
	TipoEventoAuditoria,
	{ icone: LucideIcon; tom: 'info' | 'danger' | 'warn' | 'green' | 'neutro' }
> = {
	DOCUMENTO_BAIXADO: { icone: Download, tom: 'info' },
	ACESSO_NEGADO: { icone: ShieldAlert, tom: 'danger' },
	RETORNO_CAIXA: { icone: Landmark, tom: 'warn' },
	DOCUMENTO_ANEXADO: { icone: FilePlus, tom: 'info' },
	TROCA_APROVADA: { icone: Repeat, tom: 'green' },
	LEAD_LIBERADO: { icone: KeyRound, tom: 'warn' },
	CORRESPONDENTE_ATRIBUIDO: { icone: UserRoundCog, tom: 'neutro' },
	NEGOCIACAO_INICIADA: { icone: Handshake, tom: 'info' },
}

export interface EventoAuditado {
	id: string
	/** "09:51" */
	hora: string
	/** "20/08", acima da hora: nas abas Histórico os eventos atravessam dias; a A12 é de um dia. */
	dia?: string
	tipo: TipoEventoAuditoria
	titulo: string
	/** Sobre o quê: "Ana Paula Santos · comprovante de residência · …" */
	alvo: string
	/** "Sistema" quando não foi uma pessoa; perfil null vira travessão. */
	autor: { nome: string; perfil: string | null }
}

/**
 * As linhas de evento da A12 (s8Vq40), dentro de um `Painel`. Sem `aoVerDetalhe`, a linha não tem
 * o "Ver detalhe" — as abas Histórico não levam a uma tela que ainda não existe.
 */
export function ListaDeEventos({
	eventos,
	aoVerDetalhe,
}: {
	eventos: EventoAuditado[]
	aoVerDetalhe?: (id: string) => void
}) {
	return eventos.map(evento => {
		const tipo = TIPO_DO_EVENTO[evento.tipo]
		return (
			<div key={evento.id} className="dwhub-evento">
				{evento.dia ? (
					<span className="dwhub-evento-hora" data-com-dia>
						<span>{evento.dia}</span>
						<span>{evento.hora}</span>
					</span>
				) : (
					<span className="dwhub-evento-hora">{evento.hora}</span>
				)}
				<span className="dwhub-icone-tonal" data-tom={tipo.tom} data-tamanho="34">
					<tipo.icone size={17} />
				</span>
				<span className="dwhub-evento-copy">
					<strong>{evento.titulo}</strong>
					<span>{evento.alvo}</span>
				</span>
				<span className="dwhub-evento-quem">
					<strong>{evento.autor.nome}</strong>
					<span>{evento.autor.perfil ?? '—'}</span>
				</span>
				{aoVerDetalhe ? (
					<button
						type="button"
						className="dwhub-link"
						data-slot="link"
						onClick={() => aoVerDetalhe(evento.id)}
					>
						Ver detalhe
					</button>
				) : null}
			</div>
		)
	})
}
