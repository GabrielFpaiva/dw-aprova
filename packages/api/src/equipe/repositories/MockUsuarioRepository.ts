import { Usuario } from '@equipe/entities'
import { PAPEIS_INTERNOS, Papel } from '@shared/auth'
import type { Pagina } from '@shared/objects'
import { injectable } from 'tsyringe-neo'
import { UsuarioRepository } from './UsuarioRepository'

/**
 * Guarda uma cópia, e não a entidade recebida: mock que guarda por referência devolve o
 * mesmo objeto que o teste tem na mão, e uma mudança não salva aparece como se estivesse
 * gravada. Foi um dos quatro defeitos que a dívida técnica da `Jornada` pagou.
 */
const copiar = (usuario: Usuario): Usuario =>
	Usuario.restore({
		id: usuario.id.value,
		nome: usuario.nome,
		email: usuario.email,
		papel: usuario.papel,
		codigoCorretor: usuario.codigoCorretor?.value ?? null,
		ativo: usuario.ativo,
		disponivel: usuario.disponivel,
		dadosDoCorretor: usuario.dadosDoCorretor,
		whatsapp: usuario.whatsapp,
	})

@injectable()
export class MockUsuarioRepository extends UsuarioRepository {
	private readonly registros = new Map<string, Usuario>()

	async findById(id: string): Promise<Usuario | null> {
		const achado = this.registros.get(id)
		return achado ? copiar(achado) : null
	}

	/** Sem lock a que se agarrar aqui: devolve o mesmo que `findById`. */
	async findByIdTravado(id: string): Promise<Usuario | null> {
		return this.findById(id)
	}

	async findByIdCompartilhado(id: string): Promise<Usuario | null> {
		return this.findById(id)
	}

	async findByEmail(email: string): Promise<Usuario | null> {
		for (const pessoa of this.registros.values()) {
			if (pessoa.email === email) return copiar(pessoa)
		}
		return null
	}

	async findByCodigoCorretor(codigo: string): Promise<Usuario | null> {
		for (const pessoa of this.registros.values()) {
			if (pessoa.codigoCorretor?.value === codigo) return copiar(pessoa)
		}
		return null
	}

	async findMany(pagina: Pagina): Promise<Usuario[]> {
		return [...this.registros.values()]
			.filter(p => (PAPEIS_INTERNOS as readonly Papel[]).includes(p.papel))
			.slice(pagina.offset, pagina.offset + pagina.limite)
			.map(copiar)
	}

	async findCorretoresAtivos(): Promise<Usuario[]> {
		return [...this.registros.values()].filter(p => p.papel === Papel.CORRETOR && p.ativo).map(copiar)
	}

	async findCorrespondentesDisponiveis(): Promise<Usuario[]> {
		return [...this.registros.values()]
			.filter(p => p.papel === Papel.CORRESPONDENTE && p.ativo && p.disponivel)
			.map(copiar)
	}

	/** Sem lock a que se agarrar aqui: o mock só precisa devolver a mesma lista. */
	async travarGerentesAtivos(): Promise<string[]> {
		return [...this.registros.values()].filter(p => p.papel === Papel.GERENTE && p.ativo).map(p => p.id.value)
	}

	async gerentesAtivos(): Promise<string[]> {
		return this.travarGerentesAtivos()
	}

	async nomesPorId(ids: readonly string[]): Promise<Map<string, string>> {
		const nomes = new Map<string, string>()
		for (const id of ids) {
			const pessoa = this.registros.get(id)
			if (pessoa) nomes.set(id, pessoa.nome)
		}
		return nomes
	}

	async insert(usuario: Usuario): Promise<void> {
		this.registros.set(usuario.id.value, copiar(usuario))
	}

	async save(usuario: Usuario): Promise<void> {
		this.registros.set(usuario.id.value, copiar(usuario))
	}
}
