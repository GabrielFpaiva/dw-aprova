import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { TriagensDelegadas, UsuarioRepository } from '@equipe/repositories'
import { Lead } from '@lead/entities'
import { EstadoLead, TriagemDoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, sql } from 'drizzle-orm'
import { TriarLead } from './TriarLead'

const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}

/** Espera o banco relatar uma sessão bloqueada por outra. Devolve se chegou a ver. */
const alguemEsperandoTrava = async (timeoutMs = 3000): Promise<boolean> => {
	const limite = Date.now() + timeoutMs
	while (Date.now() < limite) {
		const { rows } = await db.execute<{ bloqueados: number }>(sql`
			select count(*)::int as bloqueados
			from pg_stat_activity
			where datname = current_database() and cardinality(pg_blocking_pids(pid)) > 0
		`)
		if (Number(rows[0]?.bloqueados ?? 0) > 0) return true
		await new Promise(resolve => setTimeout(resolve, 25))
	}
	return false
}

/**
 * Review da #187: gravar `triada_por` toma `FOR KEY SHARE` na linha do correspondente (é FK para
 * `usuario`). A desativação e a troca de papel travam essa linha primeiro e depois devolvem as
 * triagens (UPDATE no lead). Se a triagem travasse o lead antes e pedisse o usuário depois (pelo FK),
 * as duas se esperariam em círculo. A triagem do correspondente lê a própria linha com `FOR SHARE`
 * antes do lead, na ordem da `DelegarTriagem`: espera a saída e responde 404.
 */
describe('triagem do correspondente × saída dele · Postgres', () => {
	let bed: TestBed
	let lead: Lead

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY, EQUIPE_REGISTRY, NEGOCIACAO_REGISTRY],
			tables: TABELAS,
		})
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		const cliente = await criarCliente({ corretorId: CORRETOR_ID })
		lead = Lead.create({ clienteId: cliente.id })
		lead.registrarContato(EstadoLead.CONTATO_PENDENTE)
		lead.delegarTriagem(CORRESPONDENTE_ID)
		await bed.resolve<LeadRepository>(LeadRepository).save(lead)
		await bed.resolve<LeadRepository>(LeadRepository).salvarTriagem(lead)
	})

	afterAll(() => bed.destroy())

	it('a triagem que começa no meio da saída espera, e depois responde 404', async () => {
		const usuarios = bed.resolve<UsuarioRepository>(UsuarioRepository)
		const triagens = bed.resolve<TriagensDelegadas>(TriagensDelegadas)

		let triagem: Promise<{ error: unknown }> = Promise.resolve({ error: null })
		const saida = tryCatchAsync(() =>
			db.transaction(async tx => {
				// a ordem da `DesativarUsuario`: trava quem sai, e só depois devolve as triagens
				await usuarios.findByIdTravado(CORRESPONDENTE_ID, tx)
				triagem = tryCatchAsync(() =>
					bed
						.resolve<TriarLead>(TriarLead)
						.execute({ id: lead.id.value, triagem: TriagemDoLead.NOME_SUJO }, correspondente),
				)
				expect(await alguemEsperandoTrava()).toBe(true)
				await triagens.devolverAoGerente(CORRESPONDENTE_ID, tx)
				await tx.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRESPONDENTE_ID))
			}),
		)

		expect((await saida).error).toBeNull()
		expect(((await triagem).error as { code?: string })?.code).toBe('LEAD_NAO_ENCONTRADO')
		const lido = await bed.resolve<LeadRepository>(LeadRepository).findByIdNoEscopo(lead.id.value)
		expect(lido?.triagem).toBeNull()
		expect(lido?.triagemDelegadaA).toBeNull()
	})
})
