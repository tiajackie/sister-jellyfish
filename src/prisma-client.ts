import "@dotenvx/dotenvx/config";
import { PrismaClient } from "../generated/prisma_client/client";
import { PrismaPg } from "@prisma/adapter-pg";

// TODO: throw error if db connection fails!
const connectionString = (function () {
    const user = process.env["POSTGRES_USER"] ?? "";
    const pw = process.env["POSTGRES_PASSWORD"] ?? "";
    const host = process.env["POSTGRES_HOST"] ?? "";
    const port = process.env["POSTGRES_PORT"] ?? "";
    const db = process.env["POSTGRES_DB"] ?? "";
    return `postgresql://${user}:${pw}@${host}:${port}/${db}?schema=public`;
})();
const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

export { prisma };
