import { Connection, PublicKey } from "@solana/web3.js";
import { CONFIG } from "./config";

const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

let conn: Connection | null = null;
export function getConnection(): Connection {
  if (!conn) conn = new Connection(CONFIG.rpcUrl, "confirmed");
  return conn;
}

/** Associated token account derivation (avoids pulling in @solana/spl-token). */
export function getAssociatedTokenAddress(mint: PublicKey, owner: PublicKey): PublicKey {
  const [ata] = PublicKey.findProgramAddressSync(
    [owner.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), mint.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  );
  return ata;
}

export function treasuryUsdcAta(): PublicKey {
  return getAssociatedTokenAddress(new PublicKey(CONFIG.usdcMint), new PublicKey(CONFIG.treasuryWallet));
}

let cachedTokenDecimals: number | null = null;
export async function getPaymentTokenDecimals(): Promise<number> {
  if (cachedTokenDecimals !== null) return cachedTokenDecimals;
  const info = await getConnection().getParsedAccountInfo(new PublicKey(CONFIG.paymentTokenMint));
  const parsed: any = info.value?.data;
  const decimals = parsed?.parsed?.info?.decimals;
  if (typeof decimals !== "number") throw new Error("Could not read payment token decimals from mint");
  cachedTokenDecimals = decimals;
  return decimals;
}

export type PaymentCheck =
  | { ok: true; usdcReceived: number }
  | { ok: false; reason: string };

/**
 * Verify a single transaction via RPC: confirmed, succeeded, and delivered at
 * least `minUsdcUnits` of USDC into the treasury's USDC ATA.
 */
export async function verifyPaymentTransaction(signature: string, minUsdcUnits: bigint): Promise<PaymentCheck> {
  const tx = await getConnection().getTransaction(signature, {
    maxSupportedTransactionVersion: 0,
    commitment: "confirmed",
  });
  if (!tx) return { ok: false, reason: "Transaction not found (not confirmed yet? retry shortly)" };
  if (tx.meta?.err) return { ok: false, reason: `Transaction failed on-chain: ${JSON.stringify(tx.meta.err)}` };

  const treasury = CONFIG.treasuryWallet;
  const usdcMint = CONFIG.usdcMint;

  type TokenBalances = NonNullable<NonNullable<typeof tx.meta>["preTokenBalances"]>;
  const balanceFor = (balances: TokenBalances | null | undefined) => {
    const entry = balances?.find((b) => b.mint === usdcMint && b.owner === treasury);
    return BigInt(entry?.uiTokenAmount.amount ?? "0");
  };

  const pre = balanceFor(tx.meta?.preTokenBalances);
  const post = balanceFor(tx.meta?.postTokenBalances);
  const delta = post - pre;

  if (delta < minUsdcUnits) {
    return {
      ok: false,
      reason: `USDC received (${delta} units) is below required minimum (${minUsdcUnits} units)`,
    };
  }
  return { ok: true, usdcReceived: Number(delta) / 10 ** CONFIG.usdcDecimals };
}
