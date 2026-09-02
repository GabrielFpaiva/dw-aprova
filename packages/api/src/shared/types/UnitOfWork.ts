import type { db } from '@shared/db/drizzle'

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
