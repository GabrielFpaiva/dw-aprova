import { Usuario } from '@equipe/entities'
import { dadosDoCorretorDaLinha, linhaDosDadosDoCorretor } from '@equipe/objects'
import { GERENTE_NO_BANCO, PAPEIS_INTERNOS_NO_BANCO, Papel, papelVigente } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { usuario as usuarioTable } from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, eq, inArray } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { UsuarioRepository } from './UsuarioRepository'

type Row = typeof usuarioTable.$inferSelect

const toEntity = (row: Row): Usuario =>
	Usuario.restore({
		id: row.id,
		nome: row.nome,
		email: row.email,
		// Task 59: a linha ainda `DONO` (antes da 0048) é o Gerente; salvar a entidade já grava GERENTE.
		papel: papelVigente(row.papel) ?? (row.papel as Papel),
		codigoCorretor: row.codigoCorretor,
		ativo: row.ativo,
		disponivel: row.disponivel,
		dadosDoCorretor: dadosDoCorretorDaLinha(row),
		whatsapp: row.whatsapp,
	})

@injectable()
export class DrizzleUsuarioRepository extends UsuarioRepository {
	async findById(id: string, tx?: Transaction): Promise<Usuario | null> {
		const [row] = await (tx ?? db).select().from(usuarioTable).where(eq(usuarioTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	/**
	 * `FOR NO KEY UPDATE`, e não `FOR UPDATE` (review da 106.5, P2): `FOR UPDATE` bloqueia o `KEY SHARE` que toda FK
	 * para `usuario` toma ao gravar (aviso `notificacao.destinatario_id`, trilha). A confirmação do documento trava a
	 * `pre_analise` e depois grava o aviso para o correspondente X; a saída de X segurava `usuario` X e depois
	 * escrevia na `pre_analise`: círculo, 40P01. Aviso e trilha não podem esperar a saída. Quem protege "atribuir a
	 * quem sai" é o `FOR SHARE` em código e os gatilhos 0038/0055, que conflitam com `NO KEY UPDATE`. Nenhum chamador
	 * apaga `usuario` nem muda coluna de chave.
	 */
	async findByIdTravado(id: string, tx: Transaction): Promise<Usuario | null> {
		const [row] = await tx
			.select()
			.from(usuarioTable)
			.where(eq(usuarioTable.id, id))
			.limit(1)
			.for('no key update')
		return row ? toEntity(row) : null
	}

	async findByIdCompartilhado(id: string, tx: Transaction): Promise<Usuario | null> {
		const [row] = await tx.select().from(usuarioTable).where(eq(usuarioTable.id, id)).limit(1).for('share')
		return row ? toEntity(row) : null
	}

	async findByEmail(email: string, tx?: Transaction): Promise<Usuario | null> {
		const [row] = await (tx ?? db).select().from(usuarioTable).where(eq(usuarioTable.email, email)).limit(1)
		return row ? toEntity(row) : null
	}

	async findByCodigoCorretor(codigo: string, tx?: Transaction): Promise<Usuario | null> {
		const [row] = await (tx ?? db)
			.select()
			.from(usuarioTable)
			.where(eq(usuarioTable.codigoCorretor, codigo))
			.limit(1)
		return row ? toEntity(row) : null
	}

	/** Ordenada por nome: é uma lista de gente, e quem procura alguém procura pelo nome. */
	async findMany(pagina: Pagina, tx?: Transaction): Promise<Usuario[]> {
		const rows = await (tx ?? db)
			.select()
			.from(usuarioTable)
			.where(inArray(usuarioTable.papel, [...PAPEIS_INTERNOS_NO_BANCO]))
			.orderBy(asc(usuarioTable.nome), asc(usuarioTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)
		return rows.map(toEntity)
	}

	async findCorretoresAtivos(tx?: Transaction): Promise<Usuario[]> {
		const rows = await (tx ?? db)
			.select()
			.from(usuarioTable)
			.where(and(eq(usuarioTable.papel, Papel.CORRETOR), eq(usuarioTable.ativo, true)))
			.orderBy(asc(usuarioTable.id))
		return rows.map(toEntity)
	}

	async findCorrespondentesDisponiveis(tx?: Transaction): Promise<Usuario[]> {
		const rows = await (tx ?? db)
			.select()
			.from(usuarioTable)
			.where(
				and(
					eq(usuarioTable.papel, Papel.CORRESPONDENTE),
					eq(usuarioTable.ativo, true),
					eq(usuarioTable.disponivel, true),
				),
			)
			.orderBy(asc(usuarioTable.id))
		return rows.map(toEntity)
	}

	/**
	 * `for no key update` nas linhas dos Gerentes ativos. A segunda transação que pedir a
	 * mesma contagem espera esta terminar (um NKU contra outro conflita), e então lê o número já com a saída
	 * aplicada — que é a diferença entre recusar a desativação do último e ficar sem nenhum.
	 *
	 * Não é `for update` (review da 106.5, mesma classe do `findByIdTravado`): quem chega aqui já segurou o alvo
	 * com `no key update`, e subir para `for update` na mesma linha esperava o `KEY SHARE` alheio das FKs para
	 * `usuario` (aviso aos Gerentes, num INSERT só, em ordem sem `ORDER BY`) já com outra linha travada: 40P01.
	 * Nenhum chamador apaga `usuario` nem muda coluna de chave.
	 */
	async travarGerentesAtivos(tx: Transaction): Promise<string[]> {
		const rows = await tx
			.select({ id: usuarioTable.id })
			.from(usuarioTable)
			.where(and(inArray(usuarioTable.papel, [...GERENTE_NO_BANCO]), eq(usuarioTable.ativo, true)))
			.orderBy(asc(usuarioTable.id))
			.for('no key update')
		return rows.map(row => row.id)
	}

	async gerentesAtivos(tx?: Transaction): Promise<string[]> {
		const rows = await (tx ?? db)
			.select({ id: usuarioTable.id })
			.from(usuarioTable)
			.where(and(inArray(usuarioTable.papel, [...GERENTE_NO_BANCO]), eq(usuarioTable.ativo, true)))
		return rows.map(row => row.id)
	}

	async nomesPorId(ids: readonly string[], tx?: Transaction): Promise<Map<string, string>> {
		if (ids.length === 0) return new Map()
		const rows = await (tx ?? db)
			.select({ id: usuarioTable.id, nome: usuarioTable.nome })
			.from(usuarioTable)
			.where(inArray(usuarioTable.id, [...new Set(ids)]))
		return new Map(rows.map(row => [row.id, row.nome]))
	}

	async insert(entity: Usuario, tx?: Transaction): Promise<void> {
		await (tx ?? db).insert(usuarioTable).values({
			id: entity.id.value,
			nome: entity.nome,
			email: entity.email,
			papel: entity.papel,
			codigoCorretor: entity.codigoCorretor?.value ?? null,
			ativo: entity.ativo,
			disponivel: entity.disponivel,
			...linhaDosDadosDoCorretor(entity.dadosDoCorretor),
			// depois dos dados: o WhatsApp é de todo papel (task 92), e no corretor é o mesmo dos dados
			whatsapp: entity.whatsapp,
		})
	}

	/**
	 * `codigo_corretor` fica de fora do `set` de propósito: o código é permanente, e um
	 * `save` que o reescrevesse quebraria todo link já enviado — inclusive por engano, se
	 * uma entidade mal restaurada chegasse aqui com ele nulo.
	 */
	async save(entity: Usuario, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(usuarioTable)
			.set({
				nome: entity.nome,
				papel: entity.papel,
				ativo: entity.ativo,
				disponivel: entity.disponivel,
				// o do perfil (task 92); CRECI e CPF não mudam depois do aceite
				whatsapp: entity.whatsapp,
				updatedAt: new Date(),
			})
			.where(eq(usuarioTable.id, entity.id.value))
	}
}
