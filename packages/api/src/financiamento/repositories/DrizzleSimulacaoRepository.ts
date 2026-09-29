import { db } from '@shared/db/drizzle'
import { simulacao as tabela } from '@shared/db/drizzle/schema'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { desc, eq, type SQL } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type PerguntasDaSimulacao, Simulacao } from '../entities'
import { SimulacaoRepository } from './SimulacaoRepository'

type Linha = typeof tabela.$inferSelect

/** A simulação como a linha de `simulacao`: `perguntas` e `pdf` viram colunas. */
export function paraLinha(s: Simulacao): typeof tabela.$inferInsert {
	const { perguntas, pdf, ...resto } = s.toProps()
	return {
		...resto,
		fgtsTresAnos: perguntas.fgtsTresAnos,
		subsidioAnterior: perguntas.subsidioAnterior,
		relacionamentoCaixa: perguntas.relacionamentoCaixa,
		servidorPublico: perguntas.servidorPublico,
		creditoSalarioOuPrevidencia: perguntas.creditoSalarioOuPrevidencia,
		maisDeUmComprador: perguntas.maisDeUmComprador,
		loteAlienado: perguntas.loteAlienado,
		pdfChave: pdf?.chave ?? null,
		pdfTipo: pdf?.tipo ?? null,
		pdfTamanhoBytes: pdf?.tamanhoBytes ?? null,
	}
}

function daLinha(l: Linha): Simulacao {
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
	const perguntas: PerguntasDaSimulacao = {
		fgtsTresAnos,
		subsidioAnterior,
		relacionamentoCaixa,
		servidorPublico,
		creditoSalarioOuPrevidencia,
		maisDeUmComprador,
		loteAlienado,
	}
	return Simulacao.restore({
		...resto,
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
		try {
			await (tx ?? db).insert(tabela).values(paraLinha(s))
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
		return linhas.map(daLinha)
	}
}
