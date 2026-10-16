import { createHash } from 'node:crypto'
import { ContadorDeJanelas } from '@shared/http/middlewares/RateLimit'
import { injectable } from 'tsyringe-neo'

const HORA_MS = 60 * 60 * 1000
const POR_CPF_PADRAO = 5
const CLIENTES_NOVOS_PADRAO = 100
/** O mapa por CPF tem teto, como o do `RateLimit`: um laço de CPFs não pode virar o vazamento de memória. */
const MAX_CPFS = 50_000
const CHAVE_GLOBAL = 'clientes-novos'

function numeroDoAmbiente(nome: string, padrao: number): number {
	const bruto = Number(process.env[nome])
	return Number.isFinite(bruto) && bruto >= 1 ? Math.floor(bruto) : padrao
}

export type ResultadoDoLimite = 'segue' | 'excesso'

/**
 * Task 52, camada 2: o atrito da identificação do app que vale também com o app no ar. Fica em memória,
 * como o `RateLimit` (uma instância no Render; reinício zera), e é singleton no container.
 *
 * - **Por CPF:** no máximo 5 identificações por CPF por hora (`IDENTIFICACOES_POR_CPF_POR_HORA`). Segura o
 *   ataque a uma pessoa; a chave é o hash do CPF, nunca o CPF.
 * - **Clientes novos no total:** acima de 100 por hora (`CLIENTES_NOVOS_POR_HORA`), a criação para e o log
 *   dá o alarme, uma vez por janela. Identificar quem já é cliente segue. É o que transforma um laço
 *   distribuído (que o limite por IP não segura) num incidente visível, em vez de milhares de clientes falsos.
 */
export interface OpcoesDoLimite {
	limitePorCpf?: number
	limiteDeNovos?: number
	agora?: () => number
	alarme?: (mensagem: string) => void
}

@injectable()
export class LimiteDeIdentificacao {
	private porCpf = new ContadorDeJanelas(HORA_MS, MAX_CPFS)
	private novos = new ContadorDeJanelas(HORA_MS, 10)
	private alarmeAte = 0
	private limitePorCpf = numeroDoAmbiente('IDENTIFICACOES_POR_CPF_POR_HORA', POR_CPF_PADRAO)
	private limiteDeNovos = numeroDoAmbiente('CLIENTES_NOVOS_POR_HORA', CLIENTES_NOVOS_PADRAO)
	private agora: () => number = Date.now
	private alarme: (mensagem: string) => void = mensagem => console.error(mensagem)

	/** O teste troca os limites, o relógio e o alarme; o container usa o construtor sem argumento. */
	static com(opcoes: OpcoesDoLimite): LimiteDeIdentificacao {
		return new LimiteDeIdentificacao().configurar(opcoes)
	}

	/**
	 * Para o teste que pega o singleton do container: troca o que vier e zera as contagens. Em produção ninguém
	 * chama: os limites vêm do ambiente.
	 */
	configurar(opcoes: OpcoesDoLimite = {}): this {
		if (opcoes.limitePorCpf !== undefined) this.limitePorCpf = opcoes.limitePorCpf
		if (opcoes.limiteDeNovos !== undefined) this.limiteDeNovos = opcoes.limiteDeNovos
		if (opcoes.agora) this.agora = opcoes.agora
		if (opcoes.alarme) this.alarme = opcoes.alarme
		this.porCpf = new ContadorDeJanelas(HORA_MS, MAX_CPFS)
		this.novos = new ContadorDeJanelas(HORA_MS, 10)
		this.alarmeAte = 0
		return this
	}

	/** Conta a identificação deste CPF; `excesso` passou do limite da hora. */
	tentativa(cpf: string): ResultadoDoLimite {
		const chave = createHash('sha256').update(cpf).digest('hex')
		return this.porCpf.registrar(chave, this.agora()).contagem > this.limitePorCpf ? 'excesso' : 'segue'
	}

	/**
	 * Reserva a vaga de um cliente novo criado pelo app; `excesso` passou do teto da hora, com o alarme no log. Quem
	 * reserva e acaba não criando (achou um cliente que já existia, ou a transação desfez) chama `devolverClienteNovo`.
	 */
	clienteNovo(): ResultadoDoLimite {
		const momento = this.agora()
		const janela = this.novos.registrar(CHAVE_GLOBAL, momento)
		if (janela.contagem <= this.limiteDeNovos) return 'segue'
		if (momento >= this.alarmeAte) {
			this.alarmeAte = janela.expiraEm
			this.alarme(
				`[api] alarme: mais de ${this.limiteDeNovos} clientes novos pelo app na última hora; a criação parou até a janela virar`,
			)
		}
		return 'excesso'
	}

	/** Devolve a vaga reservada por `clienteNovo` que não virou cliente (review do Codex na #269). */
	devolverClienteNovo(): void {
		this.novos.devolver(CHAVE_GLOBAL, this.agora())
	}
}
