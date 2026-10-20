import type { LinhaDaFila } from '@/lib/hub/preAprovacao'
import { subtituloDasPreAprovacoes } from '@/lib/hub/preAprovacao'
import { Cabecalho } from '../Cabecalho'
import { NAVBAR_DO_GERENTE } from '../gerente/navbar'
import { LinhaDeLista } from '../LinhaDeLista'
import { TelaHub } from '../TelaHub'
import { acaoNovoLead, NAVBAR_DO_CORRETOR } from './conectadas/navbar'

export interface FilaDePreAprovacoesProps {
	iniciais: string
	papel: 'CORRETOR' | 'GERENTE'
	linhas: LinhaDaFila[]
	/** O "Novo lead" do corretor na navbar (como na B01). */
	aoNovoLead?: () => void
}

/**
 * A fila "Pré-aprovações" (`UDoEj`; task 29, frente 4): os clientes do app em análise, do mais antigo ao mais novo;
 * a linha leva à ficha, onde fica o bloco da revisão. O corretor vê a carteira dele; o Gerente vê todas, inclusive a
 * do cliente sem corretor (J1). Abre pelo cartão da Visão geral (P18), por isso a navbar marca a Visão geral.
 */
export function FilaDePreAprovacoes({ iniciais, papel, linhas, aoNovoLead }: FilaDePreAprovacoesProps) {
	const navbar =
		papel === 'CORRETOR'
			? { ...NAVBAR_DO_CORRETOR, acao: acaoNovoLead(aoNovoLead) }
			: { ...NAVBAR_DO_GERENTE }
	return (
		<TelaHub navbar={{ ...navbar, ativa: 'visao-geral', iniciais }}>
			<Cabecalho titulo="Pré-aprovações" subtitulo={subtituloDasPreAprovacoes(linhas.length, papel)} />
			<section className="dwhub-painel dwhub-fila-pre-aprovacoes" aria-label="Pré-aprovações">
				<div className="dwhub-fila-pre-aprovacoes-colunas" aria-hidden>
					<span>Cliente</span>
					<span>Enviada em</span>
					<span>Documentos aguardando</span>
				</div>
				<div className="dwhub-lista">
					{linhas.length === 0 ? <p className="dwhub-vazio">Nenhuma pré-aprovação para revisar.</p> : null}
					{linhas.map(linha => (
						<LinhaDeLista
							key={linha.id}
							iniciais={linha.iniciais}
							titulo={linha.titulo}
							quando={linha.quando}
							selo={linha.selo}
							href={linha.href}
						/>
					))}
				</div>
			</section>
		</TelaHub>
	)
}
