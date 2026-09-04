import { defineConfig } from 'drizzle-kit'

export default defineConfig({
	dialect: 'postgresql',
	schema: './src/shared/db/drizzle/schema/index.ts',
	out: './src/shared/db/drizzle/migrations',
	dbCredentials: {
		url: process.env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5437/postgres',
	},
})
