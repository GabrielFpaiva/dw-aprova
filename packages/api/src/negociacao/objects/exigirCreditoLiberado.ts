import type { ClienteRepository } from '@cliente/repositories'
import { EstadoJornada } from '@jornada/enums'
import type { JornadaRepository } from '@jornada/repositories'
import type { ApplicationErrors } from '@negociacao/errors'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { type SQL, sql } from 'drizzle-orm'

/**
 * A jornada bloqueada pelo bureau (`BLOQUEADO_CORRETOR`, de antes da task 58) não abre negociação,
 * porque pularia a regra do `LiberarContinuacao`; o lead dela é a saída. A jornada em
 * `CPF_INFORMADO` não trava mais: desde a task 58 (o Serasa saiu do fluxo) não há consulta a esperar,
 * e o cliente parado ali antes disso ficaria travado sem saída.
 */
const CREDITO_PENDENTE: ReadonlySet<EstadoJornada> = new Set([EstadoJornada.BLOQUEADO_CORRETOR])

/**
 * A trava de crédito de toda negociação que nasce: vale para o `IniciarNegociacao` (B07, pela fila
 * de interesses) e para o `AbrirNegociacaoDireta` (B16), que o compõe. Antes só o segundo a tinha
 * (review do Codex na #97; anexo B da supertask de 29/09, item 19).
 *
 * **O lead não trava mais** (task 60). Da task 18 à 60 o lead vivo esperava a liberação com motivo
 * (`LiberarContinuacao`): era o acompanhamento de um bloqueio, e o "Novo lead" da B01 criava cliente
 * sem jornada que passaria pela trava da jornada. Desde a task 60 o lead é a porta de entrada de todo
 * cliente (decisão 4 da supertask de 29/09): travar o lead vivo travaria toda negociação. O cliente
 * bloqueado pelo bureau continua preso pela jornada, e o lead dele segue sendo a saída. O nome da função
 * e o código `CREDITO_NAO_LIBERADO` ficam pelo contrato com o site.
 *
 * **A linha do cliente fica travada** até o commit (review do Codex na #151). Abrir o lead e iniciar
 * a negociação do mesmo cliente eram leituras simples dos dois lados: cada um via "sem lead" / "sem
 * negociação". O `AbrirLead` trava a mesma linha e confere a negociação ativa (cliente que já negocia
 * não ganha lead); quem chega segundo espera e vê o que o primeiro gravou. A ordem é a
 * das outras travas do cliente (a transferência de carteira também começa por ele).
 *
 * **A pré-aprovação do app** (task 29, frente 4, decisão 4): desde a frente 4, o cliente do app (`origem = 'APP'`)
 * também espera a pré-aprovação, com o mesmo código e `publicDetails.motivo = 'PRE_APROVACAO'` (plano P5), quando a
 * identidade existe (a identidade ligada, R2). O cliente cadastrado pelo Hub segue como hoje.
 */
export async function exigirCreditoLiberado(
	clientes: ClienteRepository,
	jornadas: JornadaRepository,
	clienteId: string,
	tx: Transaction,
	/** A identidade existe (a identidade ligada): sem ela, a trava do app prenderia todo mundo (R2). */
	travaDoApp: boolean,
): Promise<void> {
	await clientes.travar(clienteId, tx)
	const jornada = await jornadas.findByClienteId(clienteId, tx)
	if (jornada && CREDITO_PENDENTE.has(jornada.estado)) {
		throw new BaseError<ApplicationErrors>('CREDITO_NAO_LIBERADO', { estado: jornada.estado })
	}
	if (!travaDoApp || !jornada || LIBERAM_O_APP.has(jornada.estado)) return
	const cliente = await clientes.findById(clienteId, tx)
	// o cliente cadastrado pelo Hub segue como hoje, mesmo que tenha aberto o app (decisão 4)
	if (cliente?.origem === 'APP') {
		throw new BaseError<ApplicationErrors>(
			'CREDITO_NAO_LIBERADO',
			{ estado: jornada.estado },
			{ motivo: 'PRE_APROVACAO' },
		)
	}
}

/** Os estados em que o cliente do app já passou da pré-aprovação (task 29, frente 4, decisão 4). */
export const LIBERAM_O_APP: ReadonlySet<EstadoJornada> = new Set([
	EstadoJornada.APROVADA,
	EstadoJornada.CONTA_LIBERADA,
	EstadoJornada.CONTA_CRIADA,
])

/**
 * A mesma regra em SQL, para as leituras do Hub não oferecerem o que a escrita recusa. `colunaDoCliente` é o id do
 * cliente na consulta de quem chama (`c.id`, `carteira.id`): texto fixo do código, nunca entrada.
 *
 * Na ordem da escrita: a jornada bloqueada pelo bureau cai antes na trava do bureau, sem o motivo da pré-aprovação, e
 * não conta aqui (review do Codex na #299: a B07 mandava revisar a pré-aprovação de quem precisa do lead liberado).
 */
export function preAprovacaoPendenteSql(colunaDoCliente: string, travaDoApp: boolean): SQL {
	if (!travaDoApp) return sql`false`
	const liberam = sql.join(
		[...LIBERAM_O_APP, ...CREDITO_PENDENTE].map(e => sql`${e}`),
		sql`, `,
	)
	return sql`exists (
		select 1 from cliente cp join jornada jp on jp.cliente_id = cp.id
		where cp.id = ${sql.raw(colunaDoCliente)} and cp.origem = 'APP'
			and jp.estado not in (${liberam})
	)`
}
