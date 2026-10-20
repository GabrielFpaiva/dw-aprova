import { Users } from 'lucide-react'
import { ESTADOS_CIVIS, type EstadoCivil } from '@/lib/hub/estadoCivil'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { Dialogo } from '../Dialogo'

export interface DialogoDeEstadoCivilProps {
	estado: EstadoCivil | ''
	/** Troca de um estado civil já declarado: muda só o título. */
	trocando?: boolean
	salvando?: boolean
	erro?: string
	aoMudar?: (estado: EstadoCivil | '') => void
	aoCancelar?: () => void
	aoSalvar?: () => void
}

/**
 * B09 · Declarar estado civil (task 105): ele decide a certidão da segunda leva, e o envio ao banco recusa
 * sem ele. No molde do `DialogoDeRenda`; sem nó no pen ainda, como ele.
 */
export function DialogoDeEstadoCivil(props: DialogoDeEstadoCivilProps) {
	return (
		<Dialogo
			topo={107}
			icone={Users}
			tom="navy"
			titulo={props.trocando ? 'Trocar o estado civil' : 'Declarar estado civil'}
			subtitulo="Ele decide a certidão que a segunda leva de documentos pede"
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			// em voo, nem Esc nem Cancelar fecham, e o botão gira sem perder o foco (review da task 105)
			bloqueado={props.salvando}
			primario={{
				rotulo: props.salvando ? 'Salvando…' : 'Salvar estado civil',
				icone: Users,
				desabilitado: !props.estado,
				carregando: props.salvando,
				aoClicar: props.aoSalvar,
			}}
		>
			<CampoDeEscolha
				rotulo="Estado civil"
				icone={Users}
				vazio="Escolha o estado civil"
				opcoes={ESTADOS_CIVIS}
				value={props.estado}
				onChange={e => props.aoMudar?.(e.target.value as EstadoCivil | '')}
			/>
		</Dialogo>
	)
}
