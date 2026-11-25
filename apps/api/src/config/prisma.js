import { PrismaClient } from '@prisma/client';

let prismaInstance = null;

/**
 * Returns the shared PrismaClient singleton.
 * @returns {PrismaClient}
 */
export function getPrisma() {
  if (!prismaInstance) {
    prismaInstance = new PrismaClient();
  }
  return prismaInstance;
}

export async function disconnectPrisma() {
  if (prismaInstance) {
    await prismaInstance.$disconnect();
    prismaInstance = null;
  }
}

export const TX_OPTIONS = {
  maxWait: 10000,
  timeout: 25000
};

export const prisma = getPrisma();
