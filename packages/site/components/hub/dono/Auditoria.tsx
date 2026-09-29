import { Calendar, ScanSearch } from 'lucide-react'
import { pendente } from '@/lib/hub/pendencias'
import { Cabecalho } from '../Cabecalho'
import { type EventoAuditado, ListaDeEventos } from '../ListaDeEventos'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'

export type { EventoAuditado, TipoEventoAuditoria } from '../ListaDeEventos'

export interface AuditoriaProps {
	iniciais: string
	/**
	 * O recorte da leitura, em rótulo fixo: "Últimos 7 dias". O seletor do pen saiu com os filtros
	 * sem estado, e a contagem "no período" precisa dizer qual período é.
	 */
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
				<span className="dwhub-filtros-periodo">
					<Calendar size={16} aria-hidden />
					{props.periodo}
				</span>
				<div className="dwhub-navbar-espaco" />
				<span className="dwhub-filtros-contagem">{props.contagem}</span>
			</div>
			<Painel titulo="Eventos" subtitulo="Nenhum registro pode ser editado ou apagado">
				{props.eventos.length === 0 ? <p className="dwhub-vazio">Nenhum evento registrado ainda.</p> : null}
				<ListaDeEventos eventos={props.eventos} aoVerDetalhe={id => props.aoVerDetalhe?.(id)} />
			</Painel>
		</TelaHub>
	)
}
