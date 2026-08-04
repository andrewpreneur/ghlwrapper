import 'server-only'
import argon2 from 'argon2'

// ============================================================
// Password hashing (argon2id)
//
// An optional server-side "pepper" (ARGON2_PEPPER) is mixed in as the
// argon2 `secret`. It must be identical across hash and verify, and is
// stored only in the server environment (never in the database).
// ============================================================

function pepper(): Buffer | undefined {
  const p = process.env.ARGON2_PEPPER
  return p ? Buffer.from(p, 'utf8') : undefined
}

const OPTIONS: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 19_456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
}

export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, { ...OPTIONS, secret: pepper() })
}

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain, { secret: pepper() })
  } catch {
    return false
  }
}
