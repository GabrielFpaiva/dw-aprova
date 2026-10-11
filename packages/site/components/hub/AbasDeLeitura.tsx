import { type EventoAuditado, ListaDeEventos } from './ListaDeEventos'
import { Painel } from './Painel'
import { Selo, type TomSelo } from './Selo'
import { Tabela } from './Tabela'

/**
 * As abas de leitura do cliente (D05, B16) e da negociação (B08): Interesses, Visitas e Histórico.
 * Os interesses (FZBr5) e os documentos da negociação (LigPx) foram desenhados na task 36.
 * As outras abas são montadas com o catálogo — `Painel` com `Tabela`, e a lista de eventos da A12. Só leitura para os dois papéis:
 * o atendimento do interesse e da visita é na B05.
 */

export interface InteresseNaAba {
	id: string
	/** "Reserva do Vale · T2 · 704" */
	unidade: string
	/** "78 m² · R$ 342.000" */
	detalhe: string
	situacao: { rotulo: string; tom: TomSelo }
	/** "12/08/2026" */
	desde: string
	corretor: string
}

export function AbaInteresses({ interesses }: { interesses: InteresseNaAba[] }) {
	return (
		<Painel titulo="Interesses" subtitulo="Os imóveis em que o cliente manifestou interesse, do mais recente">
			{interesses.length === 0 ? (
				<p className="dwhub-estado">O cliente ainda não manifestou interesse em nenhum imóvel.</p>
			) : (
				<Tabela
					colunas={[
						{ rotulo: 'UNIDADE', destaque: true },
						{ rotulo: 'METRAGEM E VALOR', largura: 200 },
						{ rotulo: 'SITUAÇÃO', largura: 180 },
						{ rotulo: 'DESDE', largura: 120 },
						{ rotulo: 'ATENDIDO POR', largura: 180 },
					]}
					linhas={interesses.map(i => ({
						id: i.id,
						celulas: [
							i.unidade,
							i.detalhe,
							<Selo key="situacao" tom={i.situacao.tom}>
								{i.situacao.rotulo}
							</Selo>,
							i.desde,
							i.corretor,
						],
					}))}
				/>
			)}
		</Painel>
	)
}

export interface VisitaNaAba {
	id: string
	/** "16/08/2026 · 15:00–16:00" */
	quando: string
	unidade: string
	local: string
	situacao: { rotulo: string; tom: TomSelo }
	/** O motivo do cancelamento e as remarcações: "Cliente viajou · remarcada 1 vez". */
	observacao: string
	corretor: string
}

export function AbaVisitas({ visitas, subtitulo }: { visitas: VisitaNaAba[]; subtitulo: string }) {
	return (
		<Painel titulo="Visitas" subtitulo={subtitulo}>
			{visitas.length === 0 ? (
				<p className="dwhub-estado">Nenhuma visita marcada até agora.</p>
			) : (
				<Tabela
					colunas={[
						{ rotulo: 'QUANDO', largura: 200, destaque: true },
						{ rotulo: 'UNIDADE' },
						{ rotulo: 'LOCAL', largura: 180 },
						{ rotulo: 'SITUAÇÃO', largura: 160 },
						{ rotulo: 'OBSERVAÇÃO', largura: 200 },
						{ rotulo: 'CORRETOR', largura: 160 },
					]}
					linhas={visitas.map(v => ({
						id: v.id,
						celulas: [
							v.quando,
							v.unidade,
							v.local,
							<Selo key="situacao" tom={v.situacao.tom}>
								{v.situacao.rotulo}
							</Selo>,
							v.observacao,
							v.corretor,
						],
					}))}
				/>
			)}
		</Painel>
	)
}

export function AbaHistorico({
	eventos,
	total,
	subtitulo,
}: {
	eventos: EventoAuditado[]
	total: number
	subtitulo: string
}) {
	const mostrando =
		total > eventos.length ? ` · mostrando os ${eventos.length} mais recentes de ${total}` : ''
	return (
		<Painel titulo="Histórico" subtitulo={`${subtitulo}${mostrando}`}>
			{eventos.length === 0 ? (
				<p className="dwhub-estado">Nada registrado ainda.</p>
			) : (
				<ListaDeEventos eventos={eventos} />
			)}
		</Painel>
	)
}
