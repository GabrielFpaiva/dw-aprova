import { Calculator, FileText } from 'lucide-react'
import { DialogoDeEscolha, type DialogoDeEscolhaProps } from '../DialogoDeEscolha'

export type NovaSimulacaoProps = Omit<
	DialogoDeEscolhaProps,
	'icone' | 'titulo' | 'subtitulo' | 'campo' | 'semOpcoes' | 'primario' | 'aviso'
> & {
	/** Quantos processos o limite de linhas da fila deixou de fora (`processosParaSimular`). */
	deFora?: number
}

/**
 * O "Nova simulação" do verde da navbar do correspondente (A03, A07; a C01 perdeu o dela na task 55). A simulação é sempre de
 * um processo: escolhe o processo e abre a C04 dele. O pen não desenha este diálogo; ele usa a casca
 * dos outros (supertask de 29/09, A6).
 */
export function DialogoNovaSimulacao({ deFora = 0, ...props }: NovaSimulacaoProps) {
	return (
		<DialogoDeEscolha
			{...props}
			aviso={
				deFora > 0
					? `${deFora === 1 ? 'Mais 1 processo aceita' : `Mais ${deFora} processos aceitam`} simulação e não ${deFora === 1 ? 'coube' : 'couberam'} nesta lista, que traz os parados há mais tempo de cada etapa.`
					: undefined
			}
			icone={Calculator}
			titulo="Nova simulação"
			subtitulo="Escolha o processo. Só aparecem os que ainda aceitam simulação, antes do aceite do cliente"
			campo={{ rotulo: 'Processo', icone: FileText, vazio: 'Escolha o processo' }}
			semOpcoes="Nenhum processo seu espera simulação agora. Quando o corretor sinalizar a documentação de um cliente, o processo aparece aqui."
			primario={{ rotulo: 'Abrir simulação', icone: Calculator }}
		/>
	)
}
