import { describe, expect, it } from 'bun:test'
import { FileText, Plus } from 'lucide-react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DialogoDeEscolha, type DialogoDeEscolhaProps } from './DialogoDeEscolha'

const base: DialogoDeEscolhaProps = {
	icone: Plus,
	titulo: 'Nova simulação',
	subtitulo: 'Escolha o processo.',
	campo: { rotulo: 'Processo', icone: FileText, vazio: 'Escolha um processo' },
	opcoes: [{ valor: 'p1', rotulo: 'Processo 1' }],
	escolhido: 'p1',
	semOpcoes: 'Nenhum processo.',
	primario: { rotulo: 'Abrir simulação', icone: Plus },
}

/** Os dois botões do rodapé, na ordem: Cancelar e o primário. */
function botoes(html: string): string[] {
	return [...html.matchAll(/<button[^>]*>/g)].map(m => m[0])
}

describe('hub · DialogoDeEscolha', () => {
	/** #134: com o destino lento, Cancelar seguia ativo e o router.push navegava depois de fechar. */
	it('indo, bloqueia o diálogo: Cancelar desliga', () => {
		const [cancelar] = botoes(renderToStaticMarkup(<DialogoDeEscolha {...base} indo />))
		expect(cancelar).toContain('disabled=""')
	})
	/** #134: `disabled` nativo tirava o foco do primário no meio da ida; só o `carregando`. */
	it('indo, o primário gira com aria-disabled e continua focável', () => {
		const [, primario] = botoes(renderToStaticMarkup(<DialogoDeEscolha {...base} indo />))
		expect(primario).toContain('aria-disabled="true"')
		expect(primario).not.toContain('disabled=""')
	})
	it('nada escolhido, o primário desliga de verdade e Cancelar segue ativo', () => {
		const [cancelar, primario] = botoes(renderToStaticMarkup(<DialogoDeEscolha {...base} escolhido="" />))
		expect(primario).toContain('disabled=""')
		expect(cancelar).not.toContain('disabled=""')
	})
})
