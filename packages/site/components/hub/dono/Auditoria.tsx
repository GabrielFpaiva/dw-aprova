import {
	Calendar,
	Download,
	FilePlus,
	Handshake,
	KeyRound,
	Landmark,
	List,
	type LucideIcon,
	Repeat,
	ScanSearch,
	Search,
	Shield,
	ShieldAlert,
	User,
	UserRoundCog,
} from 'lucide-react'
import { pendente } from '@/lib/hub/pendencias'
import { Cabecalho } from '../Cabecalho'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { TelaHub } from '../TelaHub'

/**
 * Os tipos de evento que a auditoria desenha. Não é o enum da API — o `EventoAuditoria` ainda
 * está sendo feito — é o que a tela sabe pintar; quem liga a tela à API traduz o tipo de lá.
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

const TIPO: Record<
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
	tipo: TipoEventoAuditoria
	titulo: string
	/** Sobre o quê: "Ana Paula Santos · comprovante de residência · …" */
	alvo: string
	/** "Sistema" quando não foi uma pessoa; perfil null vira travessão. */
	autor: { nome: string; perfil: string | null }
}

export interface AuditoriaProps {
	iniciais: string
	periodo: string
	/** "1.284 eventos no período" */
	contagem: string
	eventos: EventoAuditado[]
	aoVerDetalhe?: (id: string) => void
}

/** A12 · Admin — auditoria (s8Vq40). */
export function Auditoria(props: AuditoriaProps) {
	return (
		// O pen destaca "Visão geral" e põe "Ver detalhe" como ação da navbar nesta tela — achados
		// contra o pen, espelhados até o desenho decidir.
		<TelaHub
			navbar={{
				ativa: 'visao-geral',
				iniciais: props.iniciais,
				temNotificacao: true,
				acao: {
					rotulo: 'Ver detalhe',
					icone: ScanSearch,
					aoClicar: pendente('detalhe-do-evento-de-auditoria'),
				},
			}}
		>
			<Cabecalho
				titulo="Auditoria"
				subtitulo="Registro imutável de quem fez o quê, quando e sobre qual cliente ou unidade"
			>
				<Seletor icone={Calendar} rotulo={props.periodo} aoClicar={pendente('filtros-das-listas')} />
			</Cabecalho>
			<div className="dwhub-filtros">
				<Seletor
					variante="chip"
					icone={List}
					rotulo="Todos os eventos"
					aoClicar={pendente('filtros-das-listas')}
				/>
				<Seletor
					variante="chip"
					icone={User}
					rotulo="Todas as pessoas"
					aoClicar={pendente('filtros-das-listas')}
				/>
				<Seletor
					variante="chip"
					icone={Shield}
					rotulo="Todos os perfis"
					aoClicar={pendente('filtros-das-listas')}
				/>
				<Seletor
					variante="chip"
					icone={Search}
					rotulo="Cliente ou unidade"
					aoClicar={pendente('filtros-das-listas')}
				/>
				<div className="dwhub-navbar-espaco" />
				<span className="dwhub-filtros-contagem">{props.contagem}</span>
			</div>
			<Painel titulo="Eventos" subtitulo="Nenhum registro pode ser editado ou apagado">
				{props.eventos.map(evento => {
					const tipo = TIPO[evento.tipo]
					return (
						<div key={evento.id} className="dwhub-evento">
							<span className="dwhub-evento-hora">{evento.hora}</span>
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
							<button
								type="button"
								className="dwhub-link"
								data-slot="link"
								onClick={() => props.aoVerDetalhe?.(evento.id)}
							>
								Ver detalhe
							</button>
						</div>
					)
				})}
			</Painel>
		</TelaHub>
	)
}
