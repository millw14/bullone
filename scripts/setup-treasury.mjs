// Treasury wallet setup for bullone.
//
//   node scripts/setup-treasury.mjs               → create/show the treasury keypair
//   node scripts/setup-treasury.mjs --create-ata  → create its USDC token account
//                                                    (fund the wallet with ~0.01 SOL first)
//
// The keypair is saved to .secrets/treasury-keypair.json (gitignored).
// SECURITY: whoever holds that file holds the money. For production either
// move funds out regularly or replace TREASURY_WALLET with a wallet you
// control in a real signer (hardware/phantom) — the app only ever needs the
// PUBLIC key.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  SystemProgram,
  sendAndConfirmTransaction,
} from "@solana/web3.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const secretPath = join(root, ".secrets", "treasury-keypair.json");

const USDC_MINT = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ATA_PROGRAM_ID = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

function loadEnvRpc() {
  try {
    const env = readFileSync(join(root, ".env.local"), "utf8");
    const m = env.match(/^RPC_URL=(.+)$/m);
    if (m) return m[1].trim();
  } catch {}
  return "https://api.mainnet-beta.solana.com";
}

let keypair;
if (existsSync(secretPath)) {
  keypair = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(secretPath, "utf8"))));
  console.log("Loaded existing treasury keypair.");
} else {
  keypair = Keypair.generate();
  mkdirSync(dirname(secretPath), { recursive: true });
  writeFileSync(secretPath, JSON.stringify(Array.from(keypair.secretKey)));
  console.log("Generated NEW treasury keypair ->", secretPath);
}

const owner = keypair.publicKey;
const [ata] = PublicKey.findProgramAddressSync(
  [owner.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), USDC_MINT.toBuffer()],
  ATA_PROGRAM_ID
);

console.log("");
console.log("Treasury wallet:  ", owner.toBase58());
console.log("Treasury USDC ATA:", ata.toBase58());
console.log("");

const conn = new Connection(loadEnvRpc(), "confirmed");
const [sol, ataInfo] = await Promise.all([conn.getBalance(owner), conn.getAccountInfo(ata)]);
console.log(`SOL balance: ${sol / 1e9}`);
console.log(`USDC account: ${ataInfo ? "EXISTS — payments can settle" : "missing"}`);

if (!ataInfo && process.argv.includes("--create-ata")) {
  if (sol < 3_000_000) {
    console.error("\nNot enough SOL to create the USDC account. Send ~0.01 SOL to the treasury wallet and re-run.");
    process.exit(1);
  }
  // AssociatedTokenProgram::Create (no instruction data)
  const ix = new TransactionInstruction({
    programId: ATA_PROGRAM_ID,
    keys: [
      { pubkey: owner, isSigner: true, isWritable: true }, // payer
      { pubkey: ata, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false }, // owner
      { pubkey: USDC_MINT, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.alloc(0),
  });
  console.log("\nCreating USDC token account…");
  const sig = await sendAndConfirmTransaction(conn, new Transaction().add(ix), [keypair]);
  console.log("Done:", sig);
} else if (!ataInfo) {
  console.log("\nNext step: send ~0.01 SOL to the treasury wallet, then run:");
  console.log("  node scripts/setup-treasury.mjs --create-ata");
}

console.log(`\nMake sure .env.local has:\n  TREASURY_WALLET=${owner.toBase58()}`);
