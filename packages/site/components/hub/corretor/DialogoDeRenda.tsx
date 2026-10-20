import { Banknote, Wallet } from 'lucide-react'
import { TIPOS_DE_RENDA, type TipoRenda } from '@/lib/hub/rendaDeclarada'
import { Campo } from '../Campo'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { Dialogo } from '../Dialogo'

export interface DialogoDeRendaProps {
	tipo: TipoRenda | ''
	/** Já mascarado ("R$ 2.500,50"): quem liga passa pelo `mascararDinheiro`. Opcional. */
	valor: string
	/** Troca de uma renda já declarada: muda só o título e o botão. */
	trocando?: boolean
	salvando?: boolean
	erro?: string
	aoMudarTipo?: (tipo: TipoRenda | '') => void
	aoMudarValor?: (valor: string) => void
	aoCancelar?: () => void
	aoSalvar?: () => void
}

/**
 * B09 · Declarar renda (spec 2026-09-28-documentos-em-duas-levas): o tipo decide se a primeira leva
 * pede contracheque, e a sinalização recusa sem ele. Sem nó no pen ainda — entra no passo 1 da task 7.
 */
export function DialogoDeRenda(props: DialogoDeRendaProps) {
	return (
		<Dialogo
			topo={107}
			icone={Wallet}
			tom="navy"
			titulo={props.trocando ? 'Trocar a renda' : 'Declarar renda'}
			subtitulo="Formal pede dois contracheques, e informal, o extrato bancário, na primeira leva"
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			// em voo, nem Esc nem Cancelar fecham, e o botão gira sem perder o foco (review da task 105)
			bloqueado={props.salvando}
			primario={{
				rotulo: props.salvando ? 'Salvando…' : 'Salvar renda',
				icone: Wallet,
				desabilitado: !props.tipo,
				carregando: props.salvando,
				aoClicar: props.aoSalvar,
			}}
		>
			<CampoDeEscolha
				rotulo="Tipo de renda"
				icone={Wallet}
				vazio="Escolha o tipo"
				opcoes={TIPOS_DE_RENDA}
				value={props.tipo}
				onChange={e => props.aoMudarTipo?.(e.target.value as TipoRenda | '')}
			/>
			<Campo
				rotulo="Renda mensal (opcional)"
				icone={Banknote}
				inputMode="decimal"
				placeholder="R$ 3.500"
				value={props.valor}
				onChange={e => props.aoMudarValor?.(e.target.value)}
			/>
		</Dialogo>
	)
}
