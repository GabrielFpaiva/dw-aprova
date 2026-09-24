import { db } from '@shared/db/drizzle'
import { simulacaoProponente as proponentes, simulacao as tabela } from '@shared/db/drizzle/schema'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { asc, desc, eq, inArray, type SQL } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type PerguntasDaSimulacao, Simulacao, type SimulacaoProps } from '../entities'
import { SimulacaoRepository } from './SimulacaoRepository'

type Linha = typeof tabela.$inferSelect

/** A simulação como a linha de `simulacao`: `perguntas` e `pdf` viram colunas; os proponentes, outra tabela. */
export function paraLinha(s: Simulacao): typeof tabela.$inferInsert {
	const { perguntas, pdf, proponentes: _proponentes, ...resto } = s.toProps()
	return {
		...resto,
		fgtsTresAnos: perguntas?.fgtsTresAnos ?? null,
		subsidioAnterior: perguntas?.subsidioAnterior ?? null,
		relacionamentoCaixa: perguntas?.relacionamentoCaixa ?? null,
		servidorPublico: perguntas?.servidorPublico ?? null,
		creditoSalarioOuPrevidencia: perguntas?.creditoSalarioOuPrevidencia ?? null,
		maisDeUmComprador: perguntas?.maisDeUmComprador ?? null,
		loteAlienado: perguntas?.loteAlienado ?? null,
		pdfChave: pdf?.chave ?? null,
		pdfTipo: pdf?.tipo ?? null,
		pdfTamanhoBytes: pdf?.tamanhoBytes ?? null,
	}
}

function daLinha(l: Linha, dela: SimulacaoProps['proponentes']): Simulacao {
	const {
		// A coluna ainda existe só para a versão anterior da API durante o deploy (schema/financiamento.ts):
		// não é campo do modelo e não pode voltar para a entidade.
		fgts: _fgtsEmDesuso,
		fgtsTresAnos,
		subsidioAnterior,
		relacionamentoCaixa,
		servidorPublico,
		creditoSalarioOuPrevidencia,
		maisDeUmComprador,
		loteAlienado,
		pdfChave,
		pdfTipo,
		pdfTamanhoBytes,
		...resto
	} = l
	const perguntas =
		fgtsTresAnos === null
			? null
			: ({
					fgtsTresAnos,
					subsidioAnterior,
					relacionamentoCaixa,
					servidorPublico,
					creditoSalarioOuPrevidencia,
					maisDeUmComprador,
					loteAlienado,
				} as PerguntasDaSimulacao)
	return Simulacao.restore({
		...resto,
		proponentes: dela,
		perguntas,
		pdf:
			pdfChave === null
				? null
				: { chave: pdfChave, tipo: pdfTipo as 'application/pdf', tamanhoBytes: pdfTamanhoBytes as number },
	})
}

@injectable()
export class DrizzleSimulacaoRepository extends SimulacaoRepository {
	async anexar(s: Simulacao, tx?: Transaction) {
		const escrever = async (t: Transaction) => {
			await t.insert(tabela).values(paraLinha(s))
			const lista = s.toProps().proponentes
			if (lista.length)
				await t
					.insert(proponentes)
					.values(lista.map((p, i) => ({ simulacaoId: s.id.value, ordem: i + 1, ...p })))
		}
		try {
			// Linha e proponentes juntos: sem transação de fora, abre a própria.
			await (tx ? escrever(tx) : db.transaction(escrever))
		} catch (erro) {
			// Um arquivo, uma simulação: o "Salvar" repetido perde aqui, não num 500.
			if (ehViolacaoDeUnicidade(erro, CONSTRAINT.SIMULACAO_PDF_CHAVE_UNICO))
				throw new BaseError('PDF_JA_USADO')
			throw erro
		}
	}
	async findById(id: string, tx?: Transaction) {
		return (await this.ler(eq(tabela.id, id), tx))[0] ?? null
	}
	async listarDoProcesso(id: string, tx?: Transaction) {
		return this.ler(eq(tabela.processoId, id), tx)
	}
	async vigenteDoProcesso(id: string, tx?: Transaction) {
		return (await this.ler(eq(tabela.processoId, id), tx, 1))[0] ?? null
	}
	private async ler(onde: SQL, tx?: Transaction, limite?: number): Promise<Simulacao[]> {
		const conexao = tx ?? db
		const consulta = conexao
			.select()
			.from(tabela)
			.where(onde)
			.orderBy(desc(tabela.registradaEm), desc(tabela.id))
		const linhas = limite ? await consulta.limit(limite) : await consulta
		if (linhas.length === 0) return []
		const dos = await conexao
			.select()
			.from(proponentes)
			.where(
				inArray(
					proponentes.simulacaoId,
					linhas.map(l => l.id),
				),
			)
			.orderBy(asc(proponentes.simulacaoId), asc(proponentes.ordem))
		return linhas.map(l =>
			daLinha(
				l,
				dos
					.filter(p => p.simulacaoId === l.id)
					.map(p => ({ nascimento: p.nascimento, renda: p.renda, participacaoPct: p.participacaoPct })),
			),
		)
	}
}
