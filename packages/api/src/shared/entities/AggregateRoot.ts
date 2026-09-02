import type { Id } from '@shared/objects/Id'

export abstract class AggregateRoot {
	protected constructor(readonly id: Id) {}

	equals(other: AggregateRoot): boolean {
		return this.id.equals(other.id)
	}
}
