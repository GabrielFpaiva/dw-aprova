import { Calculator, FileText } from 'lucide-react'
import { DialogoDeEscolha, type DialogoDeEscolhaProps } from '../DialogoDeEscolha'

export type NovaSimulacaoProps = Omit<
	DialogoDeEscolhaProps,
	'icone' | 'titulo' | 'subtitulo' | 'campo' | 'semOpcoes' | 'primario'
>

/**
 * O "Nova simulação" do verde da navbar do correspondente (C01, A03, A07). A simulação é sempre de
 * um processo: escolhe o processo e abre a C04 dele. O pen não desenha este diálogo; ele usa a casca
 * dos outros (supertask de 29/09, A6).
 */
export function DialogoNovaSimulacao(props: NovaSimulacaoProps) {
	return (
		<DialogoDeEscolha
			{...props}
			icone={Calculator}
			titulo="Nova simulação"
			subtitulo="Escolha o processo. Só aparecem os que ainda aceitam simulação, antes do aceite do cliente"
			campo={{ rotulo: 'Processo', icone: FileText, vazio: 'Escolha o processo' }}
			semOpcoes="Nenhum processo seu espera simulação agora. Quando o corretor sinalizar a documentação de um cliente, o processo aparece aqui."
			primario={{ rotulo: 'Abrir simulação', icone: Calculator }}
		/>
	)
}
