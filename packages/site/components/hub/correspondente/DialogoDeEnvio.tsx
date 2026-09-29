import { Calendar, Hash, Send } from 'lucide-react'
import { PROTOCOLO_MAXIMO } from '@/lib/hub/envioAoBanco'
import { Campo } from '../Campo'
import { Dialogo } from '../Dialogo'

export interface DialogoDeEnvioProps {
	protocolo: string
	/** "29/09/2026"; quem liga passa pelo `mascararData`. */
	data: string
	salvando?: boolean
	/** O erro da validação, no campo que ele aponta. */
	erroNoCampo?: { campo: 'protocolo' | 'data'; texto: string }
	/** O erro da API, acima do rodapé; o diálogo continua aberto. */
	erro?: string
	aoMudarProtocolo?: (protocolo: string) => void
	aoMudarData?: (data: string) => void
	aoCancelar?: () => void
	aoSalvar?: () => void
}

/**
 * C02 · Registrar envio ao banco: o protocolo que o banco deu e o dia do envio (padrão hoje, nunca
 * no futuro). Substitui os dois `window.prompt` (task 11 do backlog). Sem nó no pen: o formulário é
 * a lacuna 8 da spec da C02, e a casca é a do `Dialogo` compartilhado, como o `DialogoDeRenda`.
 */
export function DialogoDeEnvio(props: DialogoDeEnvioProps) {
	const erroDe = (campo: 'protocolo' | 'data') =>
		props.erroNoCampo?.campo === campo ? props.erroNoCampo.texto : undefined
	return (
		<Dialogo
			topo={107}
			icone={Send}
			tom="navy"
			titulo="Registrar envio ao banco"
			subtitulo="O processo passa para documentação enviada"
			erro={props.erro}
			bloqueado={props.salvando}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: 'Registrar envio',
				icone: Send,
				carregando: props.salvando,
				aoClicar: props.aoSalvar,
			}}
		>
			<Campo
				rotulo="Protocolo"
				icone={Hash}
				placeholder="O número que o banco deu ao envio"
				maxLength={PROTOCOLO_MAXIMO}
				autoComplete="off"
				erro={erroDe('protocolo')}
				value={props.protocolo}
				onChange={e => props.aoMudarProtocolo?.(e.target.value)}
			/>
			<Campo
				rotulo="Data do envio"
				icone={Calendar}
				inputMode="numeric"
				placeholder="dd/mm/aaaa"
				maxLength={10}
				ajuda="Hoje ou qualquer dia antes; nunca depois de hoje"
				erro={erroDe('data')}
				value={props.data}
				onChange={e => props.aoMudarData?.(e.target.value)}
			/>
		</Dialogo>
	)
}
