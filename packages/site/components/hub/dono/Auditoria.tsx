import { ScanSearch } from 'lucide-react'
import { pendente } from '@/lib/hub/pendencias'
import { Cabecalho } from '../Cabecalho'
import { type EventoAuditado, ListaDeEventos } from '../ListaDeEventos'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'

export type { EventoAuditado, TipoEventoAuditoria } from '../ListaDeEventos'

export interface AuditoriaProps {
	iniciais: string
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
			/>
			<div className="dwhub-filtros">
				<div className="dwhub-navbar-espaco" />
				<span className="dwhub-filtros-contagem">{props.contagem}</span>
			</div>
			<Painel titulo="Eventos" subtitulo="Nenhum registro pode ser editado ou apagado">
				<ListaDeEventos eventos={props.eventos} aoVerDetalhe={id => props.aoVerDetalhe?.(id)} />
			</Painel>
		</TelaHub>
	)
}
