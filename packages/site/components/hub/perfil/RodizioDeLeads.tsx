import { Interruptor } from '../Interruptor'
import { Painel } from '../Painel'

export interface PessoaDoRodizio {
	id: string
	nome: string
	recebeLeads: boolean
}

export interface RodizioDeLeadsProps {
	/** A esteira automática está ligada (a gerente liga; nasce desligada). */
	ligada: boolean
	prazoDoAceiteMinutos: number
	abreAs: number
	fechaAs: number
	/** A chave de quem abre a tela; nula para quem não pode estar no rodízio. */
	eu: PessoaDoRodizio | null
	/** Só da gerente: o botão da esteira e a chave de cada um. */
	gerente?: { equipe: PessoaDoRodizio[] }
	/** O id cuja chave está sendo salva ('esteira' para o botão da gerente). */
	salvando?: string | null
	erro?: string
	aoAlternarEsteira?: () => void
	aoAlternarPessoa?: (id: string, recebeLeads: boolean) => void
}

/**
 * O rodízio da esteira automática dos leads (08/12/2026), no perfil: o corretor liga e desliga a própria chave; a
 * gerente liga e desliga a esteira e a chave de qualquer um. Sem desenho no pen: o bloco reaproveita o `Painel` e o
 * interruptor da C06, e fica fora das telas de Leads (que a supertask 130 está redesenhando).
 */
export function RodizioDeLeads(props: RodizioDeLeadsProps) {
	const horario = `das ${props.abreAs}h às ${props.fechaAs}h`
	return (
		<Painel
			titulo="Rodízio de leads"
			subtitulo={
				props.ligada
					? `Esteira automática ligada: cada lead novo vai a quem está no rodízio, ${horario}`
					: 'Esteira automática desligada: todo lead novo fica na fila da gerente'
			}
		>
			<div className="dwhub-lista">
				{props.gerente ? (
					<Interruptor
						titulo="Esteira automática"
						detalhe={
							props.ligada
								? 'Ligada, cada lead novo sai sozinho; os que já estavam na fila continuam com você'
								: 'Desligada, nenhum lead sai sozinho; os que já estão na fila nunca saem sozinhos'
						}
						ligado={props.ligada}
						desabilitado={props.salvando === 'esteira'}
						aoAlternar={props.aoAlternarEsteira}
					/>
				) : null}
				{props.eu ? (
					<Interruptor
						titulo="Receber leads do rodízio"
						detalhe={`Cada lead chega para você aceitar em ${props.prazoDoAceiteMinutos} minutos, ${horario}`}
						ligado={props.eu.recebeLeads}
						desabilitado={props.salvando === props.eu.id}
						aoAlternar={() => props.eu && props.aoAlternarPessoa?.(props.eu.id, !props.eu.recebeLeads)}
					/>
				) : null}
				{props.gerente?.equipe
					.filter(p => p.id !== props.eu?.id)
					.map(p => (
						<Interruptor
							key={p.id}
							titulo={p.nome}
							detalhe={p.recebeLeads ? 'No rodízio' : 'Fora do rodízio'}
							ligado={p.recebeLeads}
							desabilitado={props.salvando === p.id}
							aoAlternar={() => props.aoAlternarPessoa?.(p.id, !p.recebeLeads)}
						/>
					))}
			</div>
			{props.erro ? (
				<p className="dwhub-erro" role="alert">
					{props.erro}
				</p>
			) : null}
		</Painel>
	)
}
